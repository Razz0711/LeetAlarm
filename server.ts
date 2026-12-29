import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import JSZip from 'jszip';
import 'dotenv/config';
import { ANDROID_FILES } from './src/data/androidProject.ts';

const PORT = Number(process.env.PORT) || 3000;
const LEETCODE_GRAPHQL = 'https://leetcode.com/graphql';
const USERNAME_RE = /^[a-zA-Z0-9_-]{1,64}$/;
const SLUG_RE = /^[a-z0-9-]{1,128}$/;
const PAIR_KEY_RE = /^[a-f0-9]{24,64}$/;
const CHROME_EXT_ORIGIN_RE = /^chrome-extension:\/\/[a-p]{32}$/;

const DAILY_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const QUESTION_CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes
const FOCUS_DEFAULT_TIMEOUT_SEC = 300; // 5 minutes
const FOCUS_MIN_TIMEOUT_SEC = 60;
const FOCUS_MAX_TIMEOUT_SEC = 1800; // 30 minutes
const FOCUS_MAX_ENTRIES = 5000;
const RATE_WINDOW_MS = 60 * 1000;
const RATE_MAX_REQUESTS = 60;

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

interface RateEntry {
  count: number;
  resetAt: number;
}

interface FocusSession {
  lastActivityAt: number; // unix ms (server time)
  expiresAt: number; // unix ms (server time)
  timeoutSec: number;
  slug: string | null;
  source: 'chrome-extension' | 'web';
}

const dailyCache: { entry: CacheEntry<Record<string, unknown>> | null } = { entry: null };
const questionCache = new Map<string, CacheEntry<Record<string, unknown>>>();
const rateLimitMap = new Map<string, RateEntry>();
const focusSessions = new Map<string, FocusSession>();

function hashPairKey(pairKey: string): string {
  return crypto.createHash('sha256').update(pairKey).digest('hex');
}

function serializeFocusSession(session: FocusSession | undefined) {
  const now = Date.now();
  if (!session || session.expiresAt <= now) {
    return {
      active: false,
      lastActivityAt: session?.lastActivityAt ?? null,
      expiresAt: null,
      secondsRemaining: 0,
      timeoutSec: session?.timeoutSec ?? FOCUS_DEFAULT_TIMEOUT_SEC,
      slug: session?.slug ?? null,
      source: session?.source ?? null,
    };
  }
  return {
    active: true,
    lastActivityAt: session.lastActivityAt,
    expiresAt: session.expiresAt,
    secondsRemaining: Math.max(1, Math.ceil((session.expiresAt - now) / 1000)),
    timeoutSec: session.timeoutSec,
    slug: session.slug,
    source: session.source,
  };
}

// Periodically prune stale cache, rate-limit, and focus entries to keep memory bounded
setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of questionCache) {
    if (entry.expiresAt <= now) questionCache.delete(key);
  }
  for (const [ip, entry] of rateLimitMap) {
    if (entry.resetAt <= now) rateLimitMap.delete(ip);
  }
  for (const [key, session] of focusSessions) {
    if (session.expiresAt + 60_000 <= now) focusSessions.delete(key);
  }
}, 5 * 60 * 1000).unref();

interface GraphQLQuestion {
  questionId: string;
  questionFrontendId?: string;
  title: string;
  titleSlug: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  isPaidOnly?: boolean;
  topicTags?: Array<{ name: string; slug: string }>;
  stats?: string;
}

interface GraphQLSubmission {
  title: string;
  titleSlug: string;
  timestamp: string;
  lang?: string;
  statusDisplay?: string;
}

function toSlug(input: string): string {
  const trimmed = input.trim();
  const afterProblems = trimmed.includes('/problems/')
    ? trimmed.split('/problems/')[1] ?? ''
    : trimmed;
  const beforeSlash = afterProblems.split('/')[0] ?? '';
  const beforeQuery = beforeSlash.split('?')[0] ?? '';
  const beforeHash = beforeQuery.split('#')[0] ?? '';
  return beforeHash
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 128);
}

function rateLimitMiddleware(req: Request, res: Response, next: NextFunction) {
  const key = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const existing = rateLimitMap.get(key);
  if (!existing || existing.resetAt <= now) {
    rateLimitMap.set(key, { count: 1, resetAt: now + RATE_WINDOW_MS });
    next();
    return;
  }
  if (existing.count >= RATE_MAX_REQUESTS) {
    const retryAfter = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
    res.setHeader('Retry-After', String(retryAfter));
    res.status(429).json({
      error: `Too many requests. Please wait ${retryAfter}s before trying again.`,
    });
    return;
  }
  existing.count += 1;
  next();
}

async function leetcodeQuery<T>(
  query: string,
  variables: Record<string, unknown>,
  timeoutMs = 10000
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(LEETCODE_GRAPHQL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Referer': 'https://leetcode.com',
        'Origin': 'https://leetcode.com',
        'User-Agent': 'Mozilla/5.0 (compatible; LeetAlarm/1.1)',
      },
      body: JSON.stringify({ query, variables }),
      signal: controller.signal,
    });

    if (!res.ok) {
      throw new Error(`LeetCode responded with HTTP ${res.status}`);
    }

    const json = (await res.json()) as {
      data?: T;
      errors?: Array<{ message?: string }>;
    };

    if (json.errors?.length && !json.data) {
      throw new Error(json.errors[0]?.message || 'LeetCode GraphQL error');
    }

    if (!json.data) {
      throw new Error('LeetCode returned an empty response');
    }

    return json.data;
  } finally {
    clearTimeout(timer);
  }
}

function parseAcRate(statsRaw?: string): string | null {
  if (!statsRaw) return null;
  try {
    const parsed = JSON.parse(statsRaw) as { acRate?: string };
    return typeof parsed.acRate === 'string' ? parsed.acRate : null;
  } catch {
    return null;
  }
}

function formatQuestion(q: GraphQLQuestion) {
  return {
    id: q.questionFrontendId || q.questionId,
    title: q.title,
    slug: q.titleSlug,
    difficulty: q.difficulty,
    isPaidOnly: Boolean(q.isPaidOnly),
    acRate: parseAcRate(q.stats),
    topics: Array.isArray(q.topicTags) ? q.topicTags.slice(0, 3).map((t) => t.name) : [],
    url: `https://leetcode.com/problems/${q.titleSlug}/`,
  };
}

async function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '16kb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.get('/api/android/download', async (_req: Request, res: Response) => {
    try {
      const zip = new JSZip();
      const root = zip.folder('LeetAlarm');
      if (!root) {
        res.status(500).json({ error: 'Could not initialize ZIP archive.' });
        return;
      }
      for (const file of ANDROID_FILES) {
        root.file(file.path, file.fixed);
      }
      root.file(
        'gradle.properties',
        'org.gradle.jvmargs=-Xmx2048m -Dfile.encoding=UTF-8\nandroid.useAndroidX=true\nandroid.nonTransitiveRClass=true\n'
      );
      const buffer = await zip.generateAsync({ type: 'nodebuffer' });
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="LeetAlarm-Android-Patched.zip"'
      );
      res.setHeader('Content-Length', String(buffer.length));
      res.send(buffer);
    } catch {
      res.status(500).json({ error: 'Failed to build Android project ZIP.' });
    }
  });

  // Scoped CORS for /api/focus/* so the Chrome extension can post typing heartbeats
  // without wildcard CORS or cookies.
  app.use('/api/focus', (req: Request, res: Response, next: NextFunction) => {
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin : '';
    const forwardedHost =
      typeof req.headers['x-forwarded-host'] === 'string'
        ? req.headers['x-forwarded-host'].split(',')[0].trim()
        : '';
    const requestHost = forwardedHost || (typeof req.headers.host === 'string' ? req.headers.host : '');

    let allowed = false;
    if (CHROME_EXT_ORIGIN_RE.test(origin)) {
      allowed = true;
    } else if (origin && requestHost) {
      try {
        allowed = new URL(origin).host === requestHost;
      } catch {
        allowed = false;
      }
    }

    if (allowed) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      res.setHeader('Access-Control-Max-Age', '600');
    }

    if (req.method === 'OPTIONS') {
      res.status(allowed ? 204 : 403).end();
      return;
    }
    next();
  });

  app.use('/api/focus', rateLimitMiddleware);

  app.post('/api/focus/heartbeat', (req: Request, res: Response) => {
    const body = req.body as {
      pairKey?: unknown;
      slug?: unknown;
      timeoutSec?: unknown;
      source?: unknown;
    };
    const pairKey = typeof body?.pairKey === 'string' ? body.pairKey.trim().toLowerCase() : '';
    if (!PAIR_KEY_RE.test(pairKey)) {
      res.status(400).json({ error: 'Invalid pairing key format.' });
      return;
    }

    const rawSlug = typeof body?.slug === 'string' ? toSlug(body.slug) : '';
    const slug = rawSlug && SLUG_RE.test(rawSlug) ? rawSlug : null;

    const rawTimeout =
      typeof body?.timeoutSec === 'number' && Number.isFinite(body.timeoutSec)
        ? Math.floor(body.timeoutSec)
        : FOCUS_DEFAULT_TIMEOUT_SEC;
    const timeoutSec = Math.max(
      FOCUS_MIN_TIMEOUT_SEC,
      Math.min(FOCUS_MAX_TIMEOUT_SEC, rawTimeout)
    );

    const origin = typeof req.headers.origin === 'string' ? req.headers.origin : '';
    const source: 'chrome-extension' | 'web' =
      body?.source === 'chrome-extension' || CHROME_EXT_ORIGIN_RE.test(origin)
        ? 'chrome-extension'
        : 'web';

    const hashed = hashPairKey(pairKey);
    if (!focusSessions.has(hashed) && focusSessions.size >= FOCUS_MAX_ENTRIES) {
      const oldestKey = focusSessions.keys().next().value;
      if (oldestKey) focusSessions.delete(oldestKey);
    }

    const now = Date.now();
    const session: FocusSession = {
      lastActivityAt: now,
      expiresAt: now + timeoutSec * 1000,
      timeoutSec,
      slug,
      source,
    };
    focusSessions.set(hashed, session);

    res.setHeader('Cache-Control', 'no-store');
    res.json(serializeFocusSession(session));
  });

  app.post('/api/focus/status', (req: Request, res: Response) => {
    const body = req.body as { pairKey?: unknown };
    const pairKey = typeof body?.pairKey === 'string' ? body.pairKey.trim().toLowerCase() : '';
    if (!PAIR_KEY_RE.test(pairKey)) {
      res.status(400).json({ error: 'Invalid pairing key format.' });
      return;
    }
    const session = focusSessions.get(hashPairKey(pairKey));
    res.setHeader('Cache-Control', 'no-store');
    res.json(serializeFocusSession(session));
  });

  app.post('/api/focus/clear', (req: Request, res: Response) => {
    const body = req.body as { pairKey?: unknown };
    const pairKey = typeof body?.pairKey === 'string' ? body.pairKey.trim().toLowerCase() : '';
    if (!PAIR_KEY_RE.test(pairKey)) {
      res.status(400).json({ error: 'Invalid pairing key format.' });
      return;
    }
    focusSessions.delete(hashPairKey(pairKey));
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, active: false });
  });

  app.use('/api/leetcode', rateLimitMiddleware);

  app.get('/api/leetcode/daily', async (_req: Request, res: Response) => {
    const now = Date.now();
    if (dailyCache.entry && dailyCache.entry.expiresAt > now) {
      res.setHeader('X-Cache', 'HIT');
      res.json(dailyCache.entry.value);
      return;
    }

    try {
      const data = await leetcodeQuery<{
        activeDailyCodingChallengeQuestion?: {
          date: string;
          link: string;
          question: GraphQLQuestion;
        };
      }>(
        `query dailyQuestion {
          activeDailyCodingChallengeQuestion {
            date
            link
            question {
              questionFrontendId
              questionId
              title
              titleSlug
              difficulty
              isPaidOnly
              stats
              topicTags { name slug }
            }
          }
        }`,
        {}
      );

      const daily = data.activeDailyCodingChallengeQuestion;
      if (!daily?.question) {
        res.status(404).json({ error: 'Daily challenge is currently unavailable.' });
        return;
      }

      const payload = {
        date: daily.date,
        question: formatQuestion(daily.question),
      };
      dailyCache.entry = { value: payload, expiresAt: now + DAILY_CACHE_TTL_MS };
      res.setHeader('X-Cache', 'MISS');
      res.json(payload);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to reach LeetCode.';
      res.status(502).json({ error: message });
    }
  });

  app.get('/api/leetcode/question/:slug', async (req: Request, res: Response) => {
    const slug = toSlug(String(req.params.slug ?? ''));
    if (!SLUG_RE.test(slug)) {
      res.status(400).json({ error: 'Invalid problem slug.' });
      return;
    }

    const now = Date.now();
    const cached = questionCache.get(slug);
    if (cached && cached.expiresAt > now) {
      res.setHeader('X-Cache', 'HIT');
      res.json(cached.value);
      return;
    }

    try {
      const data = await leetcodeQuery<{ question: GraphQLQuestion | null }>(
        `query getQuestion($slug: String!) {
          question(titleSlug: $slug) {
            questionFrontendId
            questionId
            title
            titleSlug
            difficulty
            isPaidOnly
            stats
            topicTags { name slug }
          }
        }`,
        { slug }
      );

      if (!data.question) {
        res.status(404).json({ error: `Problem "${slug}" was not found on LeetCode.` });
        return;
      }

      const payload = { question: formatQuestion(data.question) };
      if (questionCache.size > 300) {
        const oldestKey = questionCache.keys().next().value;
        if (oldestKey) questionCache.delete(oldestKey);
      }
      questionCache.set(slug, { value: payload, expiresAt: now + QUESTION_CACHE_TTL_MS });
      res.setHeader('X-Cache', 'MISS');
      res.json(payload);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to reach LeetCode.';
      res.status(502).json({ error: message });
    }
  });

  app.post('/api/leetcode/verify', async (req: Request, res: Response) => {
    const body = req.body as { username?: unknown; problem?: unknown };
    const username = typeof body?.username === 'string' ? body.username.trim() : '';
    const rawProblem = typeof body?.problem === 'string' ? body.problem.trim() : '';
    const slug = toSlug(rawProblem);

    if (!USERNAME_RE.test(username)) {
      res.status(400).json({
        error: 'Enter a valid LeetCode username (letters, numbers, hyphens, or underscores).',
        field: 'username',
      });
      return;
    }

    if (!SLUG_RE.test(slug)) {
      res.status(400).json({
        error: 'Enter a LeetCode problem link, slug, or title (for example, two-sum).',
        field: 'problem',
      });
      return;
    }

    try {
      const data = await leetcodeQuery<{
        matchedUser: {
          username: string;
          profile?: { realName?: string | null; ranking?: number | null };
          submitStatsGlobal?: {
            acSubmissionNum?: Array<{ difficulty: string; count: number }>;
          };
        } | null;
        question: GraphQLQuestion | null;
        recentAcSubmissionList?: GraphQLSubmission[];
      }>(
        `query verifySetup($username: String!, $slug: String!) {
          matchedUser(username: $username) {
            username
            profile {
              realName
              ranking
            }
            submitStatsGlobal {
              acSubmissionNum {
                difficulty
                count
              }
            }
          }
          question(titleSlug: $slug) {
            questionFrontendId
            questionId
            title
            titleSlug
            difficulty
            isPaidOnly
            stats
            topicTags { name slug }
          }
          recentAcSubmissionList(username: $username, limit: 20) {
            title
            titleSlug
            timestamp
            lang
          }
        }`,
        { username, slug }
      );

      if (!data.matchedUser) {
        res.status(404).json({
          error: `LeetCode user "${username}" was not found.`,
          field: 'username',
        });
        return;
      }

      if (!data.question) {
        res.status(404).json({
          error: `Problem "${slug}" was not found on LeetCode.`,
          field: 'problem',
        });
        return;
      }

      const acStats = data.matchedUser.submitStatsGlobal?.acSubmissionNum ?? [];
      const findCount = (diff: string) =>
        acStats.find((s) => s.difficulty === diff)?.count ?? 0;

      const recentList = data.recentAcSubmissionList ?? [];
      const recentMatch = recentList.find((s) => s.titleSlug === data.question?.titleSlug) ?? null;
      const formattedQuestion = formatQuestion(data.question);

      questionCache.set(formattedQuestion.slug, {
        value: { question: formattedQuestion },
        expiresAt: Date.now() + QUESTION_CACHE_TTL_MS,
      });

      res.json({
        user: {
          username: data.matchedUser.username,
          realName: data.matchedUser.profile?.realName || null,
          ranking: data.matchedUser.profile?.ranking || null,
          solved: {
            all: findCount('All'),
            easy: findCount('Easy'),
            medium: findCount('Medium'),
            hard: findCount('Hard'),
          },
        },
        question: formattedQuestion,
        recentlySolvedAt: recentMatch ? Number(recentMatch.timestamp) : null,
        recentSolvedSlugs: Array.from(new Set(recentList.map((s) => s.titleSlug))),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to reach LeetCode.';
      res.status(502).json({ error: message });
    }
  });

  app.post('/api/leetcode/submissions', async (req: Request, res: Response) => {
    const body = req.body as {
      username?: unknown;
      limit?: unknown;
      checkSlug?: unknown;
      since?: unknown;
    };
    const username = typeof body?.username === 'string' ? body.username.trim() : '';
    const rawLimit = typeof body?.limit === 'number' ? Math.floor(body.limit) : 20;
    const limit = Math.max(1, Math.min(20, rawLimit));
    const checkSlug =
      typeof body?.checkSlug === 'string' && body.checkSlug.trim()
        ? toSlug(body.checkSlug)
        : '';
    const since =
      typeof body?.since === 'number' && Number.isFinite(body.since) && body.since > 0
        ? Math.floor(body.since)
        : 0;

    if (!USERNAME_RE.test(username)) {
      res.status(400).json({ error: 'Enter a valid LeetCode username.' });
      return;
    }

    if (checkSlug && !SLUG_RE.test(checkSlug)) {
      res.status(400).json({ error: 'Invalid target problem slug.' });
      return;
    }

    try {
      const data = await leetcodeQuery<{
        matchedUser: {
          username: string;
          submitStatsGlobal?: {
            acSubmissionNum?: Array<{ difficulty: string; count: number }>;
          };
        } | null;
        recentAcSubmissionList?: GraphQLSubmission[];
      }>(
        `query recentAc($username: String!, $limit: Int!) {
          matchedUser(username: $username) {
            username
            submitStatsGlobal {
              acSubmissionNum {
                difficulty
                count
              }
            }
          }
          recentAcSubmissionList(username: $username, limit: $limit) {
            title
            titleSlug
            timestamp
            lang
            statusDisplay
          }
        }`,
        { username, limit }
      );

      if (!data.matchedUser) {
        res.status(404).json({ error: `LeetCode user "${username}" was not found.` });
        return;
      }

      const list = (data.recentAcSubmissionList ?? []).map((item) => ({
        title: item.title,
        slug: item.titleSlug,
        timestamp: Number(item.timestamp),
        lang: item.lang || null,
        url: `https://leetcode.com/problems/${item.titleSlug}/`,
      }));

      const matched = checkSlug
        ? list.find((item) => item.slug === checkSlug && item.timestamp >= since) ?? null
        : null;

      const latestSubmission = list[0] ?? null;

      const acStats = data.matchedUser.submitStatsGlobal?.acSubmissionNum ?? [];
      const findCount = (diff: string) =>
        acStats.find((s) => s.difficulty === diff)?.count ?? 0;

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        username: data.matchedUser.username,
        solved: {
          all: findCount('All'),
          easy: findCount('Easy'),
          medium: findCount('Medium'),
          hard: findCount('Hard'),
        },
        checkedAt: Math.floor(Date.now() / 1000),
        submissions: list,
        latestSubmission,
        solvedSince: Boolean(matched),
        matchedSubmission: matched,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to reach LeetCode.';
      res.status(502).json({ error: message });
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  } else {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`LeetAlarm server listening on http://localhost:${PORT}`);
  });
}

createApp().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
