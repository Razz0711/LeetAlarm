import { CURATED_PROBLEMS } from '../data/problemBank.ts';
import type { DisarmLogEntry, RecentSubmission } from '../types.ts';
import { getLocalDayKey } from './streakUtils.ts';

export type DifficultyKey = 'Easy' | 'Medium' | 'Hard';

export const POINTS_BY_DIFFICULTY: Record<DifficultyKey, number> = {
  Easy: 10,
  Medium: 20,
  Hard: 30,
};

export interface PointsTier {
  name: string;
  minMonthly: number;
  nextMonthly: number | null;
  color: string;
}

export const POINTS_TIERS: PointsTier[] = [
  { name: 'Warmup', minMonthly: 0, nextMonthly: 100, color: 'text-white/75' },
  { name: 'Consistent', minMonthly: 100, nextMonthly: 250, color: 'text-[#34D399]' },
  { name: 'Knight', minMonthly: 250, nextMonthly: 500, color: 'text-amber-300' },
  { name: 'Guardian', minMonthly: 500, nextMonthly: null, color: 'text-[#FF5232]' },
];

export function getPointsTier(monthlyPoints: number): PointsTier {
  let current = POINTS_TIERS[0];
  for (const tier of POINTS_TIERS) {
    if (monthlyPoints >= tier.minMonthly) current = tier;
  }
  return current;
}

const SLUG_DIFFICULTY_MAP = new Map<string, DifficultyKey>();
for (const p of CURATED_PROBLEMS) {
  SLUG_DIFFICULTY_MAP.set(p.slug, p.difficulty);
}

export function resolveDifficulty(
  slug: string,
  explicit?: 'Easy' | 'Medium' | 'Hard' | null
): DifficultyKey {
  if (explicit === 'Easy' || explicit === 'Medium' || explicit === 'Hard') {
    return explicit;
  }
  return SLUG_DIFFICULTY_MAP.get(slug.trim().toLowerCase()) || 'Easy';
}

export function pointsForDifficulty(diff: DifficultyKey): number {
  return POINTS_BY_DIFFICULTY[diff];
}

export interface PeriodPointsTotals {
  points: number;
  count: number;
  easyCount: number;
  mediumCount: number;
  hardCount: number;
  easyPoints: number;
  mediumPoints: number;
  hardPoints: number;
}

export interface PointsChartBucket {
  key: string;
  label: string;
  fullLabel: string;
  points: number;
  count: number;
  easy: number;
  medium: number;
  hard: number;
}

export interface PointsSummary {
  week: PeriodPointsTotals;
  prevWeekPoints: number;
  weekDeltaPoints: number;
  month: PeriodPointsTotals;
  prevMonthPoints: number;
  monthDeltaPoints: number;
  weekBuckets: PointsChartBucket[];
  monthBuckets: PointsChartBucket[];
  tier: PointsTier;
}

function emptyTotals(): PeriodPointsTotals {
  return {
    points: 0,
    count: 0,
    easyCount: 0,
    mediumCount: 0,
    hardCount: 0,
    easyPoints: 0,
    mediumPoints: 0,
    hardPoints: 0,
  };
}

function addEventToTotals(totals: PeriodPointsTotals, diff: DifficultyKey): void {
  const pts = POINTS_BY_DIFFICULTY[diff];
  totals.points += pts;
  totals.count += 1;
  if (diff === 'Easy') {
    totals.easyCount += 1;
    totals.easyPoints += pts;
  } else if (diff === 'Medium') {
    totals.mediumCount += 1;
    totals.mediumPoints += pts;
  } else {
    totals.hardCount += 1;
    totals.hardPoints += pts;
  }
}

function addEventToBucket(bucket: PointsChartBucket, diff: DifficultyKey): void {
  bucket.points += POINTS_BY_DIFFICULTY[diff];
  bucket.count += 1;
  if (diff === 'Easy') bucket.easy += 1;
  else if (diff === 'Medium') bucket.medium += 1;
  else bucket.hard += 1;
}

export function computePointsSummary(params: {
  history: DisarmLogEntry[];
  now: Date;
  submissions?: RecentSubmission[];
  includeLeetCode?: boolean;
}): PointsSummary {
  const { history, now, submissions, includeLeetCode = false } = params;

  const anchor = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const DAY_MS = 86_400_000;
  const weekStart = (anchor - 6 * DAY_MS) / 1000;
  const prevWeekStart = (anchor - 13 * DAY_MS) / 1000;
  const monthStart = (anchor - 29 * DAY_MS) / 1000;
  const prevMonthStart = (anchor - 59 * DAY_MS) / 1000;
  const todayEnd = (anchor + DAY_MS) / 1000;

  // Normalize all solved problem events into flat { timestampSec, difficulty } records
  const events: Array<{ ts: number; diff: DifficultyKey }> = [];
  const seenKeys = new Set<string>();

  for (const entry of history) {
    if (entry.outcome !== 'solved') continue;
    const dayKey = getLocalDayKey(new Date(entry.endedAt * 1000));
    if (entry.solvedDifficulties && entry.solvedDifficulties.length > 0) {
      entry.solvedDifficulties.forEach((d, idx) => {
        events.push({ ts: entry.endedAt, diff: resolveDifficulty(entry.slug, d) });
        if (idx === 0) seenKeys.add(`${entry.slug}:${dayKey}`);
      });
    } else {
      events.push({
        ts: entry.endedAt,
        diff: resolveDifficulty(entry.slug, entry.difficulty),
      });
      seenKeys.add(`${entry.slug}:${dayKey}`);
    }
  }

  if (includeLeetCode && submissions && submissions.length > 0) {
    for (const sub of submissions) {
      const dayKey = getLocalDayKey(new Date(sub.timestamp * 1000));
      const dedupeKey = `${sub.slug}:${dayKey}`;
      if (seenKeys.has(dedupeKey)) continue;
      seenKeys.add(dedupeKey);
      events.push({
        ts: sub.timestamp,
        diff: resolveDifficulty(sub.slug, null),
      });
    }
  }

  const week = emptyTotals();
  const month = emptyTotals();
  let prevWeekPoints = 0;
  let prevMonthPoints = 0;

  // 7-day buckets for Week view
  const weekBuckets: PointsChartBucket[] = [];
  const weekBucketMap = new Map<string, PointsChartBucket>();
  for (let i = 6; i >= 0; i--) {
    const d = new Date(anchor);
    d.setDate(d.getDate() - i);
    const key = getLocalDayKey(d);
    const bucket: PointsChartBucket = {
      key,
      label: d.toLocaleDateString(undefined, { weekday: 'short' }),
      fullLabel: d.toLocaleDateString(undefined, {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
      }),
      points: 0,
      count: 0,
      easy: 0,
      medium: 0,
      hard: 0,
    };
    weekBuckets.push(bucket);
    weekBucketMap.set(key, bucket);
  }

  // 5 trailing weekly buckets covering the last 30 days for Month view
  const monthBuckets: PointsChartBucket[] = [];
  const rawDayRanges: Array<{ start: number; end: number; bucket: PointsChartBucket }> = [];
  let cursorEnd = 30;
  while (cursorEnd > 0) {
    const cursorStart = Math.max(0, cursorEnd - 7);
    const startDate = new Date(anchor - (30 - cursorStart) * DAY_MS);
    const endDate = new Date(anchor - (30 - cursorEnd) * DAY_MS);
    const startSec = (anchor - (30 - cursorStart) * DAY_MS) / 1000;
    const endSec = (anchor - (30 - cursorEnd) * DAY_MS) / 1000;
    const isLatest = cursorEnd === 30;
    const weeksBack = Math.floor((30 - cursorEnd) / 7);
    const startLabel = startDate.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    const endLabel = new Date(endDate.getTime() - DAY_MS).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
    });
    const bucket: PointsChartBucket = {
      key: `mw-${cursorStart}`,
      label: isLatest ? 'This wk' : `${weeksBack}w ago`,
      fullLabel: `${startLabel} – ${endLabel}`,
      points: 0,
      count: 0,
      easy: 0,
      medium: 0,
      hard: 0,
    };
    monthBuckets.unshift(bucket);
    rawDayRanges.unshift({ start: startSec, end: endSec, bucket });
    cursorEnd = cursorStart;
  }

  for (const ev of events) {
    const pts = POINTS_BY_DIFFICULTY[ev.diff];
    const dayKey = getLocalDayKey(new Date(ev.ts * 1000));

    if (ev.ts >= weekStart && ev.ts < todayEnd) {
      addEventToTotals(week, ev.diff);
      const b = weekBucketMap.get(dayKey);
      if (b) addEventToBucket(b, ev.diff);
    } else if (ev.ts >= prevWeekStart && ev.ts < weekStart) {
      prevWeekPoints += pts;
    }

    if (ev.ts >= monthStart && ev.ts < todayEnd) {
      addEventToTotals(month, ev.diff);
      const match = rawDayRanges.find((r) => ev.ts >= r.start && ev.ts < r.end);
      if (match) addEventToBucket(match.bucket, ev.diff);
    } else if (ev.ts >= prevMonthStart && ev.ts < monthStart) {
      prevMonthPoints += pts;
    }
  }

  return {
    week,
    prevWeekPoints,
    weekDeltaPoints: week.points - prevWeekPoints,
    month,
    prevMonthPoints,
    monthDeltaPoints: month.points - prevMonthPoints,
    weekBuckets,
    monthBuckets,
    tier: getPointsTier(month.points),
  };
}
