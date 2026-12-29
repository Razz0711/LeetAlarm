import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlarmClock,
  AlertTriangle,
  BarChart3,
  BedDouble,
  Bell,
  BellOff,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  Flame,
  History,
  Keyboard,
  ListChecks,
  Moon,
  Play,
  RefreshCw,
  Smartphone,
  Sparkles,
  Target,
  Volume2,
  X,
  Zap,
} from 'lucide-react';
import type {
  AlarmConfig,
  DisarmLogEntry,
  FocusConfig,
  FocusStatus,
  NavTab,
  ProblemMode,
  RecentSubmission,
  RingState,
  SavedAlarm,
  SoundId,
  TargetProblem,
  VerifiedQuestion,
  VerifiedUser,
} from './types.ts';
import {
  DAY_FULL,
  DAY_LABELS,
  formatCountdown,
  formatRelativeTime,
  formatTime12h,
  getNextAlarmDate,
  slugToTitle,
  toSlug,
} from './lib/slug.ts';
import { SOUND_PRESETS, alarmAudio } from './lib/sound.ts';
import { startClockTicker } from './lib/clockTicker.ts';
import {
  isNotificationSupported,
  isWakeLockSupported,
  requestScreenWakeLock,
  sendAlarmNotification,
} from './lib/wakeLock.ts';
import { QUEUE_PRESETS } from './data/presets.ts';
import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import type { User } from 'firebase/auth';
import { auth, googleProvider } from './lib/firebase.ts';
import {
  appendDisarmLog,
  clearDisarmLogs,
  loadUserCloudData,
  saveAlarmSettings,
  syncQueueItems,
} from './lib/cloudSync.ts';
import {
  clearFocusStatus,
  fetchFocusStatus,
  loadFocusConfig,
  saveFocusConfig,
  sendFocusHeartbeat,
} from './lib/focusSync.ts';
import { CloudSyncBar } from './components/CloudSyncBar.tsx';
import { ClockInstrumentDial } from './components/ClockInstrumentDial.tsx';
import { NightstandOverlay } from './components/NightstandOverlay.tsx';
import { TimeStepper } from './components/TimeStepper.tsx';
import { WaveformMini } from './components/WaveformMini.tsx';
import { RingingOverlay } from './components/RingingOverlay.tsx';
import { QueuePanel } from './components/QueuePanel.tsx';
import { SubmissionsView } from './components/SubmissionsView.tsx';
import { ExtensionView } from './components/ExtensionView.tsx';
import { AndroidFixesView } from './components/AndroidFixesView.tsx';
import { GuideView } from './components/GuideView.tsx';
import { WeeklyStreakChart } from './components/WeeklyStreakChart.tsx';
import { MorningQuoteRotator } from './components/MorningQuoteRotator.tsx';
import { ConsistencyView } from './components/ConsistencyView.tsx';
import { SmartProblemPicker } from './components/SmartProblemPicker.tsx';
import { SavedAlarmsPanel } from './components/SavedAlarmsPanel.tsx';
import { computePointsSummary } from './lib/points.ts';

const STORAGE_CONFIG_KEY = 'leetalarm_config_v1';
const STORAGE_RING_KEY = 'leetalarm_ring_v1';
const STORAGE_HISTORY_KEY = 'leetalarm_history_v1';
const STORAGE_SAVED_ALARMS_KEY = 'leetalarm_saved_alarms_v1';
const STORAGE_FROZEN_DATES_KEY = 'leetalarm_frozen_dates_v1';
const POLL_INTERVAL_MS = 15_000;
const SLEEP_GOALS = [6, 7, 7.5, 8, 9];

const DEFAULT_CONFIG: AlarmConfig = {
  username: '',
  problemInput: 'two-sum',
  slug: 'two-sum',
  question: null,
  user: null,
  hour: 7,
  minute: 0,
  days: [0, 1, 2, 3, 4, 5, 6],
  armed: false,
  strictMode: false,
  keepAwake: false,
  notificationsEnabled: false,
  problemMode: 'single',
  queue: QUEUE_PRESETS[0].items.map((item) => ({ ...item })),
  recentlySolvedAt: null,
  soundId: 'pulse',
  volume: 0.85,
  problemsPerAlarm: 1,
  adaptiveEscalation: true,
  backupMathCheck: false,
  sleepGoalHours: 8,
  bedtimeReminder: false,
  lastTriggeredDate: null,
};

const QUICK_PROBLEMS = [
  { slug: 'two-sum', label: 'Two Sum' },
  { slug: 'valid-parentheses', label: 'Valid Parentheses' },
  { slug: 'merge-two-sorted-lists', label: 'Merge Lists' },
  { slug: 'lru-cache', label: 'LRU Cache' },
];

const MORNING_PROFILES: Array<{
  id: string;
  label: string;
  subtitle: string;
  hour: number;
  minute: number;
  problemsPerAlarm: number;
  problemMode: ProblemMode;
  strictMode: boolean;
  soundId: SoundId;
}> = [
  {
    id: 'quick',
    label: 'Quick Wake',
    subtitle: '7:00 AM · 1 problem · ~15m',
    hour: 7,
    minute: 0,
    problemsPerAlarm: 1,
    problemMode: 'daily',
    strictMode: false,
    soundId: 'pulse',
  },
  {
    id: 'prep',
    label: 'Interview Prep',
    subtitle: '6:30 AM · 2 problems · ~35m',
    hour: 6,
    minute: 30,
    problemsPerAlarm: 2,
    problemMode: 'queue',
    strictMode: false,
    soundId: 'escalate',
  },
  {
    id: 'sprint',
    label: 'Deep Sprint',
    subtitle: '8:00 AM · 3 problems · Strict',
    hour: 8,
    minute: 0,
    problemsPerAlarm: 3,
    problemMode: 'queue',
    strictMode: true,
    soundId: 'radar',
  },
];

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

const VALID_TABS: NavTab[] = ['alarm', 'consistency', 'submissions', 'extension', 'android', 'guide'];

function readTabFromHash(): NavTab {
  if (typeof window === 'undefined') return 'alarm';
  const raw = window.location.hash.replace(/^#/, '').toLowerCase() as NavTab;
  return VALID_TABS.includes(raw) ? raw : 'alarm';
}

export default function App() {
  const [tab, setTab] = useState<NavTab>(() => readTabFromHash());
  const [now, setNow] = useState(() => new Date());

  // Sync tab with URL hash for real browser Back/Forward multi-page navigation
  useEffect(() => {
    const onUrlChange = () => {
      const hash = window.location.hash;
      if (hash.startsWith('#pair=')) return;
      setTab(readTabFromHash());
    };
    window.addEventListener('hashchange', onUrlChange);
    window.addEventListener('popstate', onUrlChange);
    return () => {
      window.removeEventListener('hashchange', onUrlChange);
      window.removeEventListener('popstate', onUrlChange);
    };
  }, []);

  useEffect(() => {
    if (window.location.hash.startsWith('#pair=')) return;
    const targetHash = tab === 'alarm' ? '' : `#${tab}`;
    if (window.location.hash !== targetHash) {
      const nextUrl = `${window.location.pathname}${window.location.search}${targetHash}`;
      window.history.pushState(null, '', nextUrl);
    }
  }, [tab]);

  const [config, setConfig] = useState<AlarmConfig>(() => {
    const loaded = loadJson<Partial<AlarmConfig>>(STORAGE_CONFIG_KEY, {});
    return {
      ...DEFAULT_CONFIG,
      ...loaded,
      queue: Array.isArray(loaded.queue) && loaded.queue.length > 0 ? loaded.queue : DEFAULT_CONFIG.queue,
      problemsPerAlarm:
        typeof loaded.problemsPerAlarm === 'number'
          ? Math.max(1, Math.min(5, Math.floor(loaded.problemsPerAlarm)))
          : 1,
    };
  });

  const [ring, setRing] = useState<RingState | null>(() => {
    const saved = loadJson<Partial<RingState> | null>(STORAGE_RING_KEY, null);
    if (!saved?.active || !saved.slug || !saved.username || !saved.since) return null;
    return {
      active: true,
      slug: saved.slug,
      title: saved.title || slugToTitle(saved.slug),
      difficulty: saved.difficulty || null,
      url: saved.url || `https://leetcode.com/problems/${saved.slug}/`,
      username: saved.username,
      since: saved.since,
      startedAtIso: saved.startedAtIso || new Date(saved.since * 1000).toISOString(),
      isTest: Boolean(saved.isTest),
      checkCount: saved.checkCount ?? 0,
      consecutiveErrors: saved.consecutiveErrors ?? 0,
      lastCheckedAt: saved.lastCheckedAt ?? null,
      nextCheckAt: Date.now() + POLL_INTERVAL_MS,
      lastCheckError: saved.lastCheckError ?? null,
      lastCheckMessage: saved.lastCheckMessage ?? null,
      latestAc: saved.latestAc ?? null,
      targets: Array.isArray(saved.targets) && saved.targets.length > 0 ? saved.targets : undefined,
    };
  });

  const [history, setHistory] = useState<DisarmLogEntry[]>(() =>
    loadJson<DisarmLogEntry[]>(STORAGE_HISTORY_KEY, [])
  );
  const [savedAlarms, setSavedAlarms] = useState<SavedAlarm[]>(() =>
    loadJson<SavedAlarm[]>(STORAGE_SAVED_ALARMS_KEY, [])
  );
  const [frozenDates, setFrozenDates] = useState<string[]>(() =>
    loadJson<string[]>(STORAGE_FROZEN_DATES_KEY, [])
  );
  const lastBedtimeNotifRef = useRef<string | null>(null);

  // Draft form state
  const [usernameInput, setUsernameInput] = useState(config.username);
  const [problemInput, setProblemInput] = useState(config.problemInput || config.slug);
  const [verifying, setVerifying] = useState(false);
  const [loadingDaily, setLoadingDaily] = useState(false);
  const [showExtraPicker, setShowExtraPicker] = useState(false);
  const [showSmartPicker, setShowSmartPicker] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formNotice, setFormNotice] = useState<string | null>(null);

  // Test countdown (10 seconds)
  const [testTargetMs, setTestTargetMs] = useState<number | null>(null);

  // Wake Lock & UI modal state
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [nightstandOpen, setNightstandOpen] = useState(false);
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [previewingSound, setPreviewingSound] = useState(false);
  const previewTimerRef = useRef<number | null>(null);
  const wakeLockRef = useRef<{ released: boolean; release: () => Promise<void> } | null>(null);

  // Focus extension & cross-device typing auto-mute state
  const [focusConfig, setFocusConfig] = useState<FocusConfig>(() => loadFocusConfig());
  const [focusStatus, setFocusStatus] = useState<FocusStatus | null>(null);

  // Ring polling state
  const [isCheckingSubmission, setIsCheckingSubmission] = useState(false);
  const [solvedBanner, setSolvedBanner] = useState<{
    title: string;
    durationSec: number;
    lang: string | null;
    advancedTo?: string | null;
  } | null>(null);

  // Firebase Auth & Firestore cloud sync state
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [syncState, setSyncState] = useState<'idle' | 'syncing' | 'synced' | 'error'>('idle');
  const [syncError, setSyncError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const cloudHydratedUidRef = useRef<string | null>(null);
  const skipNextCloudPushRef = useRef(false);
  const configRef = useRef(config);
  const historyRef = useRef(history);
  configRef.current = config;
  historyRef.current = history;

  const hydrateFromCloud = useCallback(async (uid: string) => {
    setSyncState('syncing');
    setSyncError(null);
    try {
      const snap = await loadUserCloudData(uid);
      if (snap.settings) {
        skipNextCloudPushRef.current = true;
        setConfig((prev) => ({
          ...prev,
          ...snap.settings,
          queue: snap.queue && snap.queue.length > 0 ? snap.queue : prev.queue,
        }));
        if (typeof snap.settings.username === 'string') {
          setUsernameInput(snap.settings.username);
        }
        if (typeof snap.settings.slug === 'string') {
          setProblemInput(snap.settings.slug);
        }
      } else {
        // First time signing in: seed cloud with existing local settings & queue
        await saveAlarmSettings(uid, configRef.current);
        await syncQueueItems(uid, configRef.current.queue);
      }

      if (snap.history.length > 0) {
        setHistory(snap.history);
      } else if (historyRef.current.length > 0) {
        await Promise.all(
          historyRef.current.slice(0, 20).map((entry) => appendDisarmLog(uid, entry))
        );
      }

      cloudHydratedUidRef.current = uid;
      setSyncState('synced');
      setLastSyncedAt(Date.now());
    } catch (err) {
      setSyncState('error');
      setSyncError(err instanceof Error ? err.message : 'Unable to sync with Firestore.');
    }
  }, []);

  useEffect(() => {
    return onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (user) {
        if (cloudHydratedUidRef.current !== user.uid) {
          void hydrateFromCloud(user.uid);
        }
      } else {
        cloudHydratedUidRef.current = null;
        setSyncState('idle');
        setSyncError(null);
      }
    });
  }, [hydrateFromCloud]);

  // Debounced sync of alarmSettings & queueItems after initial hydration
  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    if (cloudHydratedUidRef.current !== firebaseUser.uid) return;
    if (skipNextCloudPushRef.current) {
      skipNextCloudPushRef.current = false;
      return;
    }

    const uid = firebaseUser.uid;
    const timer = window.setTimeout(() => {
      setSyncState('syncing');
      void Promise.all([
        saveAlarmSettings(uid, config),
        syncQueueItems(uid, config.queue),
      ])
        .then(() => {
          setSyncState('synced');
          setSyncError(null);
          setLastSyncedAt(Date.now());
        })
        .catch((err: unknown) => {
          setSyncState('error');
          setSyncError(err instanceof Error ? err.message : 'Cloud save failed.');
        });
    }, 1200);

    return () => clearTimeout(timer);
  }, [
    authReady,
    firebaseUser,
    config.username,
    config.slug,
    config.problemMode,
    config.hour,
    config.minute,
    config.days,
    config.armed,
    config.strictMode,
    config.keepAwake,
    config.soundId,
    config.volume,
    config.queue,
  ]);

  const handleSignIn = useCallback(async () => {
    setSyncError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setSyncState('error');
      setSyncError(err instanceof Error ? err.message : 'Google sign-in failed.');
    }
  }, []);

  const handleSignOut = useCallback(async () => {
    try {
      await signOut(auth);
      cloudHydratedUidRef.current = null;
      setSyncState('idle');
      setSyncError(null);
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Sign-out failed.');
    }
  }, []);

  const handleSyncNow = useCallback(() => {
    if (!firebaseUser) return;
    void hydrateFromCloud(firebaseUser.uid);
  }, [firebaseUser, hydrateFromCloud]);

  // Persist config, ring, and history
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_CONFIG_KEY, JSON.stringify(config));
    } catch {
      // ignore storage quota errors
    }
  }, [config]);

  useEffect(() => {
    try {
      if (ring?.active) {
        window.localStorage.setItem(STORAGE_RING_KEY, JSON.stringify(ring));
      } else {
        window.localStorage.removeItem(STORAGE_RING_KEY);
      }
    } catch {
      // ignore storage quota errors
    }
  }, [ring]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_HISTORY_KEY, JSON.stringify(history));
    } catch {
      // ignore storage quota errors
    }
  }, [history]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_SAVED_ALARMS_KEY, JSON.stringify(savedAlarms));
    } catch {
      // ignore storage quota errors
    }
  }, [savedAlarms]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_FROZEN_DATES_KEY, JSON.stringify(frozenDates));
    } catch {
      // ignore storage quota errors
    }
  }, [frozenDates]);

  // Web Worker-backed 500ms clock ticker (resistant to background tab throttling)
  useEffect(() => startClockTicker((ms) => setNow(new Date(ms))), []);

  // Screen Wake Lock management (active while ringing, nightstand, OR armed with keepAwake)
  const shouldHoldWakeLock = Boolean(
    ring?.active || nightstandOpen || (config.armed && config.keepAwake)
  );
  useEffect(() => {
    let cancelled = false;

    const acquire = async () => {
      if (!shouldHoldWakeLock) {
        if (wakeLockRef.current && !wakeLockRef.current.released) {
          await wakeLockRef.current.release().catch(() => {});
        }
        wakeLockRef.current = null;
        if (!cancelled) setWakeLockActive(false);
        return;
      }
      if (wakeLockRef.current && !wakeLockRef.current.released) return;
      const sentinel = await requestScreenWakeLock();
      if (cancelled) {
        await sentinel?.release().catch(() => {});
        return;
      }
      wakeLockRef.current = sentinel;
      setWakeLockActive(Boolean(sentinel && !sentinel.released));
    };

    void acquire();

    const onVisChange = () => {
      if (document.visibilityState === 'visible' && shouldHoldWakeLock) {
        void acquire();
      }
    };
    document.addEventListener('visibilitychange', onVisChange);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisChange);
    };
  }, [shouldHoldWakeLock]);

  // Release Wake Lock on unmount
  useEffect(() => {
    return () => {
      if (wakeLockRef.current && !wakeLockRef.current.released) {
        void wakeLockRef.current.release().catch(() => {});
      }
    };
  }, []);

  // Load initial problem metadata for default preview if missing
  useEffect(() => {
    if (config.question || !config.slug) return;
    let cancelled = false;
    fetch(`/api/leetcode/question/${encodeURIComponent(config.slug)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { question?: VerifiedQuestion } | null) => {
        if (!cancelled && data?.question) {
          setConfig((prev) =>
            prev.slug === data.question?.slug ? { ...prev, question: data.question } : prev
          );
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [config.question, config.slug]);

  const parsedSlug = useMemo(() => toSlug(problemInput), [problemInput]);

  const hasUnsavedChanges = useMemo(() => {
    if (usernameInput.trim() !== config.username) return true;
    if (config.problemMode === 'single' && parsedSlug !== config.slug) return true;
    return false;
  }, [usernameInput, parsedSlug, config.username, config.slug, config.problemMode]);

  const nextQueueItem = useMemo(() => {
    const unsolved = config.queue.find((item) => !item.solved);
    return unsolved || config.queue[0] || null;
  }, [config.queue]);

  const resolveAlarmTargets = useCallback(async (cfg: AlarmConfig): Promise<TargetProblem[]> => {
    const count = Math.max(1, Math.min(5, cfg.problemsPerAlarm || 1));
    const list: TargetProblem[] = [];
    const seen = new Set<string>();

    const pushTarget = (
      slug: string,
      title: string,
      difficulty: 'Easy' | 'Medium' | 'Hard' | null
    ) => {
      const clean = toSlug(slug);
      if (!clean || seen.has(clean) || list.length >= count) return;
      seen.add(clean);
      list.push({
        slug: clean,
        title: title || slugToTitle(clean),
        difficulty,
        url: `https://leetcode.com/problems/${clean}/`,
        solved: false,
      });
    };

    if (cfg.problemMode === 'daily') {
      try {
        const res = await fetch('/api/leetcode/daily');
        if (res.ok) {
          const data = (await res.json()) as { question?: VerifiedQuestion };
          if (data.question) {
            pushTarget(data.question.slug, data.question.title, data.question.difficulty);
          }
        }
      } catch {
        // fallback below
      }
      if (list.length === 0) {
        const fallbackSlug = cfg.slug || 'two-sum';
        pushTarget(fallbackSlug, cfg.question?.title || slugToTitle(fallbackSlug), cfg.question?.difficulty || null);
      }
    } else if (cfg.problemMode === 'single') {
      const slug = cfg.slug || 'two-sum';
      pushTarget(slug, cfg.question?.title || slugToTitle(slug), cfg.question?.difficulty || null);
    }

    // Fill remaining slots (or all slots in Queue mode) from unsolved queue items
    for (const item of cfg.queue) {
      if (list.length >= count) break;
      if (!item.solved) {
        pushTarget(item.slug, item.title, null);
      }
    }
    // Wrap if queue had fewer unsolved items than requested
    if (list.length < count) {
      for (const item of cfg.queue) {
        if (list.length >= count) break;
        pushTarget(item.slug, item.title, null);
      }
    }

    if (list.length === 0) {
      pushTarget('two-sum', 'Two Sum', 'Easy');
    }
    return list;
  }, []);

  const startRinging = useCallback(
    async (isTest: boolean, overrideConfig?: AlarmConfig) => {
      const activeCfg = overrideConfig ?? config;
      const targets = await resolveAlarmTargets(activeCfg);
      const primary = targets[0];
      const since = Math.floor(Date.now() / 1000);
      const newRing: RingState = {
        active: true,
        slug: primary.slug,
        title: primary.title,
        difficulty: primary.difficulty,
        url: primary.url,
        username: activeCfg.username,
        since,
        startedAtIso: new Date().toISOString(),
        isTest,
        checkCount: 0,
        consecutiveErrors: 0,
        lastCheckedAt: null,
        nextCheckAt: Date.now() + POLL_INTERVAL_MS,
        lastCheckError: null,
        lastCheckMessage: null,
        latestAc: null,
        targets,
      };
      setTestTargetMs(null);
      setSolvedBanner(null);
      setRing(newRing);
      alarmAudio.start(activeCfg.soundId, activeCfg.volume);
      if (activeCfg.notificationsEnabled) {
        sendAlarmNotification(
          targets.length > 1
            ? `LeetAlarm: Solve ${targets.length} problems`
            : `LeetAlarm: ${primary.title}`,
          `Submit Accepted solutions for @${activeCfg.username} to silence.`
        );
      }
    },
    [config, resolveAlarmTargets]
  );

  // Persist focus config
  useEffect(() => {
    saveFocusConfig(focusConfig);
  }, [focusConfig]);

  const refreshFocusStatus = useCallback(async () => {
    const status = await fetchFocusStatus(focusConfig.pairKey);
    if (status) {
      setFocusStatus(status);
    }
  }, [focusConfig.pairKey]);

  // Poll focus heartbeat status every 4s while ringing OR while viewing Extension tab
  useEffect(() => {
    const shouldPoll = Boolean((ring?.active && focusConfig.enabled) || tab === 'extension');
    if (!shouldPoll) return;
    void refreshFocusStatus();
    const id = window.setInterval(() => {
      void refreshFocusStatus();
    }, 4000);
    return () => clearInterval(id);
  }, [ring?.active, focusConfig.enabled, tab, refreshFocusStatus]);

  const focusPaused = Boolean(
    ring?.active &&
      focusConfig.enabled &&
      focusStatus?.active &&
      focusStatus.expiresAt !== null &&
      focusStatus.expiresAt > now.getTime()
  );

  const handlePauseFocus = useCallback(() => {
    void (async () => {
      const updated = await sendFocusHeartbeat(
        focusConfig.pairKey,
        focusConfig.timeoutSec,
        ring?.slug
      );
      if (updated) {
        setFocusStatus(updated);
      } else {
        // Offline local fallback so manual pause still works even without network
        const nowMs = Date.now();
        setFocusStatus({
          active: true,
          lastActivityAt: nowMs,
          expiresAt: nowMs + focusConfig.timeoutSec * 1000,
          secondsRemaining: focusConfig.timeoutSec,
          timeoutSec: focusConfig.timeoutSec,
          slug: ring?.slug || null,
          source: 'web',
        });
      }
    })();
  }, [focusConfig.pairKey, focusConfig.timeoutSec, ring?.slug]);

  const handleResumeAlarm = useCallback(() => {
    setFocusStatus(null);
    void clearFocusStatus(focusConfig.pairKey);
  }, [focusConfig.pairKey]);

  // Sync audio playback with ringing + focus auto-mute state
  useEffect(() => {
    if (ring?.active && !focusPaused) {
      alarmAudio.start(config.soundId, config.volume);
    } else {
      alarmAudio.stop();
    }
    return () => {
      if (!ring?.active) {
        alarmAudio.stop();
      }
    };
  }, [ring?.active, focusPaused, config.soundId, config.volume]);

  // Adaptive alarm escalation: ramp volume smoothly every 30s & switch to sharper radar tone after 2 min idle
  const escalatedVolume = useMemo(() => {
    if (!ring?.active || !config.adaptiveEscalation || focusPaused) {
      return config.volume;
    }
    const elapsedSec = Math.max(0, Math.floor(now.getTime() / 1000) - ring.since);
    const steps = Math.floor(elapsedSec / 30);
    return Math.min(1, config.volume + steps * 0.08);
  }, [ring?.active, ring?.since, config.adaptiveEscalation, config.volume, focusPaused, now]);

  useEffect(() => {
    alarmAudio.setVolume(escalatedVolume);
    if (ring?.active && config.adaptiveEscalation && !focusPaused) {
      const elapsedSec = Math.max(0, Math.floor(now.getTime() / 1000) - ring.since);
      alarmAudio.setSound(elapsedSec >= 120 ? 'radar' : config.soundId);
    } else {
      alarmAudio.setSound(config.soundId);
    }
  }, [escalatedVolume, ring?.active, ring?.since, config.adaptiveEscalation, config.soundId, focusPaused, now]);

  // Scheduled daily alarm trigger check (active alarm + all saved schedules)
  useEffect(() => {
    if (ring?.active || !config.username) return;
    const stampBase = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
      now.getDate()
    ).padStart(2, '0')}`;

    if (
      config.armed &&
      config.days.includes(now.getDay()) &&
      now.getHours() === config.hour &&
      now.getMinutes() === config.minute
    ) {
      const stamp = `${stampBase} ${String(config.hour).padStart(2, '0')}:${String(config.minute).padStart(2, '0')}`;
      if (config.lastTriggeredDate !== stamp) {
        setConfig((prev) => ({ ...prev, lastTriggeredDate: stamp }));
        void startRinging(false);
        return;
      }
    }

    // Check additional saved schedules
    const matchingSaved = savedAlarms.find((alarm) => {
      if (!alarm.enabled) return false;
      if (!alarm.days.includes(now.getDay())) return false;
      if (now.getHours() !== alarm.hour || now.getMinutes() !== alarm.minute) return false;
      const stamp = `${stampBase} ${String(alarm.hour).padStart(2, '0')}:${String(alarm.minute).padStart(2, '0')}`;
      return alarm.lastTriggeredDate !== stamp;
    });

    if (matchingSaved) {
      const stamp = `${stampBase} ${String(matchingSaved.hour).padStart(2, '0')}:${String(
        matchingSaved.minute
      ).padStart(2, '0')}`;
      setSavedAlarms((prev) =>
        prev.map((a) => (a.id === matchingSaved.id ? { ...a, lastTriggeredDate: stamp } : a))
      );
      const overrideCfg: AlarmConfig = {
        ...config,
        hour: matchingSaved.hour,
        minute: matchingSaved.minute,
        days: matchingSaved.days,
        problemMode: matchingSaved.problemMode,
        slug: matchingSaved.slug,
        problemsPerAlarm: matchingSaved.problemsPerAlarm,
        soundId: matchingSaved.soundId,
        volume: matchingSaved.volume,
        adaptiveEscalation: matchingSaved.adaptiveEscalation,
        backupMathCheck: matchingSaved.backupMathCheck,
      };
      void startRinging(false, overrideCfg);
    }
  }, [now, ring?.active, config, savedAlarms, startRinging]);

  // Bedtime wind-down notification
  const sleepGoalHours = config.sleepGoalHours || 8;
  const bedtimeMinutes = ((config.hour * 60 + config.minute - Math.round(sleepGoalHours * 60)) % 1440 + 1440) % 1440;
  const bedtimeHour = Math.floor(bedtimeMinutes / 60);
  const bedtimeMinute = bedtimeMinutes % 60;
  const bedtimeDisplay = formatTime12h(bedtimeHour, bedtimeMinute);

  useEffect(() => {
    if (!config.armed || !config.bedtimeReminder || !config.notificationsEnabled) return;
    if (now.getHours() !== bedtimeHour || now.getMinutes() !== bedtimeMinute) return;
    const stamp = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()} ${bedtimeHour}:${bedtimeMinute}`;
    if (lastBedtimeNotifRef.current === stamp) return;
    lastBedtimeNotifRef.current = stamp;
    sendAlarmNotification(
      `Bedtime for ${sleepGoalHours}h sleep`,
      `Wind down now to hit your ${formatTime12h(config.hour, config.minute).main} ${
        formatTime12h(config.hour, config.minute).period
      } LeetAlarm fresh.`
    );
  }, [now, config.armed, config.bedtimeReminder, config.notificationsEnabled, bedtimeHour, bedtimeMinute, sleepGoalHours, config.hour, config.minute]);

  // 10-second test countdown trigger
  useEffect(() => {
    if (testTargetMs === null) return;
    if (now.getTime() >= testTargetMs) {
      setTestTargetMs(null);
      void startRinging(true);
    }
  }, [now, testTargetMs, startRinging]);

  // Live accepted submission checker (mirrors AlarmService.watch)
  const checkSubmissionRef = useRef<() => Promise<void>>(async () => {});

  const checkSubmission = useCallback(async () => {
    if (!ring?.active || !ring.username || !ring.slug) return;
    setIsCheckingSubmission(true);
    try {
      const res = await fetch('/api/leetcode/submissions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: ring.username,
          limit: 20,
          checkSlug: ring.slug,
          since: ring.since,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        checkedAt?: number;
        solvedSince?: boolean;
        submissions?: RecentSubmission[];
        matchedSubmission?: RecentSubmission | null;
        latestSubmission?: RecentSubmission | null;
      };
      if (!res.ok) {
        throw new Error(data.error || 'Could not reach LeetCode.');
      }

      // Evaluate ALL required targets for this alarm session in one request
      const activeTargets: TargetProblem[] =
        ring.targets && ring.targets.length > 0
          ? ring.targets
          : [
              {
                slug: ring.slug,
                title: ring.title,
                difficulty: ring.difficulty,
                url: ring.url,
                solved: false,
              },
            ];

      const submissions = data.submissions ?? [];
      const updatedTargets = activeTargets.map((target) => {
        if (target.solved) return target;
        const match = submissions.find(
          (sub) => sub.slug === target.slug && sub.timestamp >= ring.since
        );
        if (match) {
          return {
            ...target,
            solved: true,
            solvedLang: match.lang || null,
            solvedAt: match.timestamp,
          };
        }
        return target;
      });

      const allSolved = updatedTargets.every((t) => t.solved);
      const solvedTargetCount = updatedTargets.filter((t) => t.solved).length;
      const nextUnsolved = updatedTargets.find((t) => !t.solved) || null;

      if (allSolved || (updatedTargets.length === 1 && data.solvedSince)) {
        const endedAt = Math.floor(Date.now() / 1000);
        const durationSec = Math.max(0, endedAt - ring.since);
        const solvedSlugs = new Set(updatedTargets.map((t) => t.slug));
        const lang =
          updatedTargets.find((t) => t.solvedLang)?.solvedLang ||
          data.matchedSubmission?.lang ||
          null;
        alarmAudio.stop();
        setRing(null);

        let advancedTo: string | null = null;
        if (config.problemMode === 'queue' || updatedTargets.length > 1) {
          const updatedQueue = config.queue.map((item) =>
            solvedSlugs.has(item.slug) ? { ...item, solved: true } : item
          );
          const next = updatedQueue.find((item) => !item.solved) || null;
          advancedTo = config.problemMode === 'queue' ? (next ? next.title : null) : null;
          setConfig((prev) => ({
            ...prev,
            queue: updatedQueue,
            slug: config.problemMode === 'queue' ? next?.slug || prev.slug : prev.slug,
            problemInput:
              config.problemMode === 'queue' ? next?.slug || prev.problemInput : prev.problemInput,
            question:
              config.problemMode === 'queue' && next
                ? {
                    id: '',
                    title: next.title,
                    slug: next.slug,
                    difficulty: 'Medium',
                    isPaidOnly: false,
                    acRate: null,
                    topics: [],
                    url: `https://leetcode.com/problems/${next.slug}/`,
                  }
                : prev.question,
            recentlySolvedAt: null,
          }));
          if (config.problemMode === 'queue' && next) setProblemInput(next.slug);
        }

        const summaryTitle =
          updatedTargets.length > 1
            ? `${updatedTargets.length} problems`
            : ring.title;

        const newEntry: DisarmLogEntry = {
          id: `${ring.slug}-${endedAt}`,
          slug: ring.slug,
          title: summaryTitle,
          username: ring.username,
          startedAt: ring.since,
          endedAt,
          durationSec,
          outcome: 'solved',
          isTest: ring.isTest,
          lang,
          difficulty: ring.difficulty,
          solvedDifficulties: updatedTargets.map((t) => t.difficulty),
        };
        setHistory((prev) => [newEntry, ...prev]);
        if (firebaseUser) {
          void appendDisarmLog(firebaseUser.uid, newEntry).catch(() => {});
        }
        setSolvedBanner({
          title: summaryTitle,
          durationSec,
          lang,
          advancedTo,
        });
        return;
      }

      setRing((prev) =>
        prev
          ? {
              ...prev,
              slug: nextUnsolved ? nextUnsolved.slug : prev.slug,
              title: nextUnsolved ? nextUnsolved.title : prev.title,
              difficulty: nextUnsolved ? nextUnsolved.difficulty : prev.difficulty,
              url: nextUnsolved ? nextUnsolved.url : prev.url,
              targets: updatedTargets,
              checkCount: prev.checkCount + 1,
              consecutiveErrors: 0,
              lastCheckedAt: data.checkedAt || Math.floor(Date.now() / 1000),
              nextCheckAt: Date.now() + POLL_INTERVAL_MS,
              lastCheckError: null,
              lastCheckMessage:
                updatedTargets.length > 1 && solvedTargetCount > 0
                  ? `${solvedTargetCount} of ${updatedTargets.length} accepted — keep going to silence!`
                  : 'No accepted submission for the remaining problem(s) yet.',
              latestAc: data.latestSubmission ?? prev.latestAc,
            }
          : null
      );
    } catch (err) {
      setRing((prev) =>
        prev
          ? {
              ...prev,
              checkCount: prev.checkCount + 1,
              consecutiveErrors: prev.consecutiveErrors + 1,
              lastCheckedAt: Math.floor(Date.now() / 1000),
              nextCheckAt: Date.now() + POLL_INTERVAL_MS,
              lastCheckError: err instanceof Error ? err.message : 'Network error checking LeetCode.',
            }
          : null
      );
    } finally {
      setIsCheckingSubmission(false);
    }
  }, [ring, config.problemMode, config.queue, firebaseUser]);

  useEffect(() => {
    checkSubmissionRef.current = checkSubmission;
  }, [checkSubmission]);

  useEffect(() => {
    if (!ring?.active) return;
    const id = window.setInterval(() => {
      void checkSubmissionRef.current();
    }, POLL_INTERVAL_MS);
    return () => clearInterval(id);
  }, [ring?.active]);

  const handleOverrideStop = useCallback(
    (outcome: 'override' | 'offline-unlock') => {
      if (!ring?.active) return;
      const endedAt = Math.floor(Date.now() / 1000);
      alarmAudio.stop();
      setRing(null);
      const newEntry: DisarmLogEntry = {
        id: `${ring.slug}-${endedAt}-${outcome}`,
        slug: ring.slug,
        title: ring.title,
        username: ring.username,
        startedAt: ring.since,
        endedAt,
        durationSec: Math.max(0, endedAt - ring.since),
        outcome,
        isTest: ring.isTest,
        lang: null,
      };
      setHistory((prev) => [newEntry, ...prev]);
      if (firebaseUser) {
        void appendDisarmLog(firebaseUser.uid, newEntry).catch(() => {});
      }
      setFormNotice(
        outcome === 'offline-unlock'
          ? 'Alarm silenced via offline emergency unlock.'
          : 'Alarm stopped via emergency hold override.'
      );
    },
    [ring, firebaseUser]
  );

  const verifySetup = async (
    userVal: string,
    probVal: string,
    modeOverride?: ProblemMode
  ): Promise<AlarmConfig | null> => {
    setFormError(null);
    setFormNotice(null);
    const mode = modeOverride ?? config.problemMode;
    const cleanUser = userVal.trim();
    if (!cleanUser) {
      setFormError('Enter your public LeetCode username first.');
      return null;
    }

    let targetInput = probVal;
    if (mode === 'queue') {
      const next = config.queue.find((q) => !q.solved) || config.queue[0];
      if (!next) {
        setFormError('Add at least one problem to your queue first.');
        return null;
      }
      targetInput = next.slug;
    } else if (mode === 'daily') {
      try {
        const dailyRes = await fetch('/api/leetcode/daily');
        const dailyData = (await dailyRes.json()) as { question?: VerifiedQuestion; error?: string };
        if (dailyRes.ok && dailyData.question) {
          targetInput = dailyData.question.slug;
        }
      } catch {
        // fallback below
      }
    }

    const slug = toSlug(targetInput);
    if (!slug) {
      setFormError('Enter a LeetCode problem URL, slug, or title (for example, two-sum).');
      return null;
    }

    setVerifying(true);
    try {
      const res = await fetch('/api/leetcode/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: cleanUser, problem: targetInput }),
      });
      const data = (await res.json()) as {
        error?: string;
        user?: VerifiedUser;
        question?: VerifiedQuestion;
        recentlySolvedAt?: number | null;
        recentSolvedSlugs?: string[];
      };
      if (!res.ok || !data.user || !data.question) {
        throw new Error(data.error || 'Verification failed. Check username and problem slug.');
      }

      const recentSet = new Set(data.recentSolvedSlugs ?? []);
      const syncedQueue =
        mode === 'queue'
          ? config.queue.map((item) =>
              recentSet.has(item.slug) ? { ...item, solved: true } : item
            )
          : config.queue;

      const updated: AlarmConfig = {
        ...config,
        problemMode: mode,
        username: data.user.username,
        problemInput: mode === 'single' ? targetInput.trim() : data.question.slug,
        slug: data.question.slug,
        user: data.user,
        question: data.question,
        queue: syncedQueue,
        recentlySolvedAt: data.recentlySolvedAt ?? null,
      };
      setConfig(updated);
      setUsernameInput(data.user.username);
      setProblemInput(data.question.slug);
      return updated;
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to reach LeetCode.');
      return null;
    } finally {
      setVerifying(false);
    }
  };

  const handleSaveAndArm = async (e: React.FormEvent) => {
    e.preventDefault();
    alarmAudio.unlock();
    const updated = await verifySetup(usernameInput, problemInput);
    if (!updated) return;
    if (updated.days.length === 0) {
      setFormError('Select at least one day of the week to repeat the alarm.');
      return;
    }
    const armedCfg: AlarmConfig = {
      ...updated,
      armed: true,
      lastTriggeredDate: null,
    };
    setConfig(armedCfg);
    const formatted = formatTime12h(armedCfg.hour, armedCfg.minute);
    const modeNote =
      armedCfg.problemMode === 'daily'
        ? ' (Daily challenge mode)'
        : armedCfg.problemMode === 'queue'
        ? ' (Rotating queue mode)'
        : '';
    setFormNotice(
      `Verified @${armedCfg.user?.username}. Alarm armed for ${formatted.main} ${formatted.period}${modeNote}.`
    );
  };

  const handleStartTest10s = async () => {
    alarmAudio.unlock();
    if (testTargetMs !== null) {
      setTestTargetMs(null);
      setFormNotice('Test countdown cancelled.');
      return;
    }
    setTab('alarm');
    const updated = await verifySetup(usernameInput, problemInput);
    if (!updated) return;
    setTestTargetMs(Date.now() + 10_000);
    setFormNotice(
      `Test alarm armed for @${updated.username}. Keep this tab open — rings in 10 seconds.`
    );
  };

  const handleLoadDaily = async () => {
    setFormError(null);
    setFormNotice(null);
    setLoadingDaily(true);
    try {
      const res = await fetch('/api/leetcode/daily');
      const data = (await res.json()) as {
        error?: string;
        question?: VerifiedQuestion;
      };
      if (!res.ok || !data.question) {
        throw new Error(data.error || 'Could not fetch today’s daily problem.');
      }
      setProblemInput(data.question.slug);
      setConfig((prev) => ({
        ...prev,
        problemMode: prev.problemMode === 'daily' ? 'daily' : 'single',
        problemInput: data.question!.slug,
        slug: data.question!.slug,
        question: data.question!,
        recentlySolvedAt: null,
      }));
      setFormNotice(
        `Loaded today’s LeetCode Daily: ${data.question.title} (${data.question.difficulty}).`
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to reach LeetCode.');
    } finally {
      setLoadingDaily(false);
    }
  };

  const handleToggleNotifications = async () => {
    if (!isNotificationSupported()) {
      setFormError('Desktop notifications are not supported in this browser.');
      return;
    }
    if (config.notificationsEnabled) {
      setConfig((prev) => ({ ...prev, notificationsEnabled: false }));
      return;
    }
    const perm = await Notification.requestPermission();
    if (perm === 'granted') {
      setConfig((prev) => ({ ...prev, notificationsEnabled: true }));
      setFormNotice('Backup browser notifications enabled.');
    } else {
      setFormError('Notification permission was denied in browser settings.');
    }
  };

  const toggleDay = (dayIdx: number) => {
    setConfig((prev) => {
      const exists = prev.days.includes(dayIdx);
      const nextDays = exists
        ? prev.days.filter((d) => d !== dayIdx)
        : [...prev.days, dayIdx].sort((a, b) => a - b);
      return { ...prev, days: nextDays };
    });
  };

  const triggerSoundPreview = (soundId: SoundId) => {
    alarmAudio.unlock();
    alarmAudio.preview(soundId, config.volume);
    setPreviewingSound(true);
    if (previewTimerRef.current !== null) clearTimeout(previewTimerRef.current);
    previewTimerRef.current = window.setTimeout(() => {
      setPreviewingSound(false);
      previewTimerRef.current = null;
    }, 1150);
  };

  const handleSelectSound = (soundId: SoundId) => {
    setConfig((prev) => ({ ...prev, soundId }));
    triggerSoundPreview(soundId);
  };

  const handleUseProblemFromHistory = (slug: string, title: string, username: string) => {
    setUsernameInput(username);
    setProblemInput(slug);
    setConfig((prev) => ({
      ...prev,
      problemMode: 'single',
      username,
      problemInput: slug,
      slug,
      recentlySolvedAt: null,
      question: {
        id: '',
        title,
        slug,
        difficulty: prev.question?.slug === slug ? prev.question.difficulty : 'Medium',
        isPaidOnly: false,
        acRate: null,
        topics: [],
        url: `https://leetcode.com/problems/${slug}/`,
      },
    }));
    setTab('alarm');
    setFormNotice(`Selected "${title}" as your alarm problem. Click Verify & Arm to confirm.`);
  };

  const nextAlarmDate = useMemo(
    () => (config.armed ? getNextAlarmDate(config.hour, config.minute, config.days, now) : null),
    [config.armed, config.hour, config.minute, config.days, now]
  );

  const testRemainingSec =
    testTargetMs !== null ? Math.max(0, Math.ceil((testTargetMs - now.getTime()) / 1000)) : null;

  const currentClock = now.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const currentDateLabel = now.toLocaleDateString([], {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });

  const alarmDisplay = formatTime12h(config.hour, config.minute);
  const solvedCount = history.filter((h) => h.outcome === 'solved').length;
  const weeklyPoints = useMemo(
    () => computePointsSummary({ history, now }),
    [history, now.getFullYear(), now.getMonth(), now.getDate()]
  );

  const navItems: Array<{ id: NavTab; label: string; shortLabel: string; icon: typeof AlarmClock }> = [
    { id: 'alarm', label: 'Alarm', shortLabel: 'Alarm', icon: AlarmClock },
    { id: 'consistency', label: 'Consistency', shortLabel: 'Stats', icon: BarChart3 },
    { id: 'submissions', label: 'Submissions', shortLabel: 'Logs', icon: History },
    { id: 'extension', label: 'Extension', shortLabel: 'Focus', icon: Keyboard },
    { id: 'android', label: 'Android Fixes', shortLabel: 'Android', icon: Smartphone },
    { id: 'guide', label: 'How It Works', shortLabel: 'Guide', icon: BookOpen },
  ];

  const displaySlug =
    config.problemMode === 'queue' && nextQueueItem
      ? nextQueueItem.slug
      : config.question?.slug || config.slug || 'two-sum';
  const displayTitle =
    config.problemMode === 'queue' && nextQueueItem
      ? nextQueueItem.title
      : config.question
      ? `${config.question.id ? `${config.question.id}. ` : ''}${config.question.title}`
      : slugToTitle(displaySlug);

  return (
    <div className="min-h-screen flex flex-col text-[#F4F5F7]">
      {/* Ringing Full-Viewport Takeover */}
      {ring?.active && (
        <RingingOverlay
          ring={ring}
          strictMode={config.strictMode}
          isChecking={isCheckingSubmission}
          focusEnabled={focusConfig.enabled}
          focusTimeoutSec={focusConfig.timeoutSec}
          focusStatus={focusStatus}
          focusPaused={focusPaused}
          adaptiveEscalation={Boolean(config.adaptiveEscalation)}
          escalatedVolumePct={Math.round(escalatedVolume * 100)}
          backupMathCheck={Boolean(config.backupMathCheck)}
          onPauseFocus={handlePauseFocus}
          onResumeAlarm={handleResumeAlarm}
          onCheckNow={() => void checkSubmission()}
          onOverrideStop={handleOverrideStop}
        />
      )}

      {/* OLED Nightstand Mode */}
      {nightstandOpen && !ring?.active && (
        <NightstandOverlay
          now={now}
          armed={config.armed}
          hour={config.hour}
          minute={config.minute}
          nextAlarmDate={nextAlarmDate}
          targetTitle={displayTitle}
          targetSlug={displaySlug}
          onExit={() => setNightstandOpen(false)}
        />
      )}

      {/* Top Bar Contract: Obsidian Frosted Header */}
      <header className="sticky top-0 z-30 bg-[#080A0D]/80 backdrop-blur-xl border-b border-white/[0.08] pt-[env(safe-area-inset-top)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 h-14 sm:h-16 flex items-center justify-between gap-4 sm:gap-8">
          {/* Zone 1: Brand wordmark only */}
          <h1 className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0">
            <button
              type="button"
              onClick={() => setTab('alarm')}
              className="cursor-pointer flex items-center gap-2"
            >
              <span
                aria-hidden="true"
                className="w-2.5 h-2.5 rounded-full bg-[#FF5232] shadow-[0_0_12px_rgba(255,82,50,0.85)]"
              />
              LeetAlarm
            </button>
          </h1>

          {/* Zone 2: Clean single-line nav links (desktop) */}
          <nav
            aria-label="Primary"
            className="hidden md:flex items-center gap-7 text-sm font-medium"
          >
            {navItems.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                    active
                      ? 'text-white border-[#FF5232]'
                      : 'text-white/50 border-transparent hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single primary action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => void handleStartTest10s()}
              disabled={verifying}
              className={`min-h-[38px] sm:min-h-[40px] px-3.5 sm:px-4 py-2 text-xs font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                testRemainingSec !== null
                  ? 'bg-[#FF5232] hover:bg-[#E84426] text-white glow-accent'
                  : 'bg-white text-[#080A0D] hover:bg-white/90'
              } disabled:opacity-60`}
            >
              {testRemainingSec !== null ? `Cancel (${testRemainingSec}s)` : 'Test 10s'}
            </button>
          </div>
        </div>
        <MorningQuoteRotator />
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-8 py-5 sm:py-8 pb-10">
        {solvedBanner && (
          <div className="mb-6 bg-[#0E1C16]/90 border border-[#34D399]/35 rounded-2xl px-5 py-4 flex items-center justify-between gap-4 backdrop-blur-xl">
            <div className="flex items-center gap-3 text-sm">
              <CheckCircle2 className="w-5 h-5 text-[#34D399] shrink-0" />
              <p className="text-white">
                <span className="font-semibold">
                  Alarm silenced — {solvedBanner.title} accepted
                </span>
                <span className="text-white/65 ml-1.5">
                  in {Math.floor(solvedBanner.durationSec / 60)}m {solvedBanner.durationSec % 60}s
                  {solvedBanner.lang ? ` (${solvedBanner.lang})` : ''}
                  {solvedBanner.advancedTo ? ` · Queue advanced to ${solvedBanner.advancedTo}.` : '.'}
                </span>
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSolvedBanner(null)}
              aria-label="Dismiss message"
              className="p-1 text-white/45 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {tab === 'alarm' && (
          <div className="space-y-6 sm:space-y-8">
            {/* One-Tap Alarmy-Style Morning Profiles */}
            <section className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {MORNING_PROFILES.map((profile) => {
                const isActive =
                  config.hour === profile.hour &&
                  config.minute === profile.minute &&
                  (config.problemsPerAlarm || 1) === profile.problemsPerAlarm &&
                  config.problemMode === profile.problemMode &&
                  config.strictMode === profile.strictMode;
                return (
                  <button
                    key={profile.id}
                    type="button"
                    onClick={() => {
                      setConfig((prev) => ({
                        ...prev,
                        hour: profile.hour,
                        minute: profile.minute,
                        problemsPerAlarm: profile.problemsPerAlarm,
                        problemMode: profile.problemMode,
                        strictMode: profile.strictMode,
                        soundId: profile.soundId,
                        lastTriggeredDate: null,
                      }));
                      if (profile.problemMode === 'daily') {
                        void handleLoadDaily();
                      }
                      setFormNotice(`Applied ${profile.label} profile (${profile.subtitle}).`);
                    }}
                    className={`text-left px-4 py-3.5 rounded-2xl transition-all cursor-pointer flex items-center justify-between gap-3 border ${
                      isActive
                        ? 'bg-[#FF5232]/12 border-[#FF5232]/45 shadow-[0_0_24px_-10px_rgba(255,82,50,0.45)]'
                        : 'glass-panel hover:border-white/[0.16]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <Zap
                          className={`w-3.5 h-3.5 shrink-0 ${
                            isActive ? 'text-[#FF5232]' : 'text-white/40'
                          }`}
                        />
                        <span className="font-display text-sm font-semibold text-white truncate">
                          {profile.label}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-white/50 truncate">{profile.subtitle}</p>
                    </div>
                    <span
                      className={`text-[11px] font-medium shrink-0 ${
                        isActive ? 'text-[#FF5232]' : 'text-white/35'
                      }`}
                    >
                      {isActive ? 'Active' : 'Use'}
                    </span>
                  </button>
                );
              })}
            </section>

            {/* 2-Column Balanced Split */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 items-stretch">
              {/* Left Column: Ambient Bedside Clock Instrument Anchor */}
              <section
                className={`lg:col-span-7 text-white rounded-3xl p-5 sm:p-8 flex flex-col justify-between transition-all ${
                  config.armed || testRemainingSec !== null
                    ? 'hardware-chassis-armed'
                    : 'hardware-chassis'
                }`}
              >
                {/* Clock Top Meta */}
                <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-4 text-xs text-white/55">
                  <span className="truncate">{currentDateLabel}</span>
                  <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
                    <span className="tabular-nums">
                      {testRemainingSec !== null ? (
                        <span className="text-[#E54826] font-semibold">
                          Test in {testRemainingSec}s
                        </span>
                      ) : config.armed ? (
                        <span className="text-white/90 font-medium">
                          Armed · {alarmDisplay.main} {alarmDisplay.period}
                        </span>
                      ) : (
                        <span>Disarmed</span>
                      )}
                    </span>
                    <button
                      type="button"
                      onClick={() => setNightstandOpen(true)}
                      className="inline-flex items-center gap-1.5 min-h-[32px] px-2.5 py-1 rounded-md bg-white/[0.08] hover:bg-white/[0.14] text-white/85 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Moon className="w-3.5 h-3.5" />
                      Nightstand
                    </button>
                  </div>
                </div>

                {/* Precision SVG Instrument Dial */}
                <div className="my-4 sm:my-6">
                  <ClockInstrumentDial
                    seconds={now.getSeconds()}
                    armed={config.armed}
                    remainingMs={
                      testTargetMs !== null
                        ? Math.max(0, testTargetMs - now.getTime())
                        : nextAlarmDate
                        ? Math.max(0, nextAlarmDate.getTime() - now.getTime())
                        : null
                    }
                    isTestCountdown={testTargetMs !== null}
                  >
                    <span className="font-display text-[clamp(2.5rem,5vw,3.5rem)] leading-none font-semibold tracking-tight tabular-nums text-white">
                      {currentClock.slice(0, 5)}
                    </span>
                    <span className="mt-1.5 font-mono text-sm tabular-nums text-white/45">
                      {currentClock.slice(6, 8)}
                    </span>
                    <p className="mt-3 text-xs text-white/65 tabular-nums max-w-[190px]">
                      {testRemainingSec !== null ? (
                        <span className="text-[#E54826] font-medium">
                          Ringing in {testRemainingSec}s
                        </span>
                      ) : config.armed && nextAlarmDate ? (
                        <>
                          {alarmDisplay.main} {alarmDisplay.period} ·{' '}
                          {formatCountdown(nextAlarmDate, now)}
                        </>
                      ) : (
                        <>Not armed</>
                      )}
                    </p>
                    {wakeLockActive && config.armed && (
                      <span className="mt-1 text-[11px] text-white/40">
                        Screen kept awake
                      </span>
                    )}
                  </ClockInstrumentDial>
                </div>

                {/* Target Problem Hairline Band */}
                <div className="py-4 border-t border-b border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-xs text-white/45">
                      {(config.problemsPerAlarm || 1) > 1
                        ? `Target (${config.problemsPerAlarm} problems to silence)`
                        : config.problemMode === 'daily'
                        ? 'Auto Daily Challenge target'
                        : config.problemMode === 'queue'
                        ? 'Next problem in rotating queue'
                        : 'Target problem to silence alarm'}
                    </p>
                    <h2 className="mt-0.5 font-display text-lg sm:text-xl font-semibold text-white truncate">
                      {displayTitle}
                      {(config.problemsPerAlarm || 1) > 1 && (
                        <span className="ml-2 text-xs font-sans font-normal text-[#E54826]">
                          + {(config.problemsPerAlarm || 1) - 1} more
                        </span>
                      )}
                    </h2>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-white/55 font-mono">
                      <span>{displaySlug}</span>
                      {config.problemMode !== 'queue' && config.question?.difficulty && (
                        <>
                          <span aria-hidden="true" className="text-white/25">·</span>
                          <span className="font-sans">{config.question.difficulty}</span>
                        </>
                      )}
                      {config.problemMode !== 'queue' && config.question?.acRate && (
                        <>
                          <span aria-hidden="true" className="text-white/25">·</span>
                          <span className="tabular-nums font-sans">
                            {config.question.acRate} AC
                          </span>
                        </>
                      )}
                      {config.user && (
                        <>
                          <span aria-hidden="true" className="text-white/25">·</span>
                          <span>@{config.user.username}</span>
                        </>
                      )}
                    </div>
                  </div>
                  <a
                    href={`https://leetcode.com/problems/${displaySlug}/`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-2 text-xs font-medium text-white bg-white/[0.08] hover:bg-white/[0.14] rounded-lg transition-colors whitespace-nowrap shrink-0 self-start sm:self-center"
                  >
                    Open problem
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>

                {/* Tone & Controls Row */}
                <div className="pt-5 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 sm:gap-3">
                    <div className="grid grid-cols-4 sm:flex sm:flex-wrap items-center gap-1.5">
                      {SOUND_PRESETS.map((preset) => {
                        const active = config.soundId === preset.id;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => handleSelectSound(preset.id)}
                            className={`min-h-[38px] sm:min-h-[34px] px-2 sm:px-3 py-1 text-xs font-medium rounded-lg sm:rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer text-center ${
                              active
                                ? 'bg-white text-[#111317]'
                                : 'bg-white/[0.07] text-white/65 hover:bg-white/[0.13] hover:text-white'
                            }`}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center gap-2.5 sm:gap-2 w-full sm:w-auto sm:shrink-0">
                      <WaveformMini active={previewingSound} />
                      <Volume2 className="w-4 h-4 text-white/45 shrink-0" />
                      <input
                        type="range"
                        min={0.1}
                        max={1}
                        step={0.05}
                        value={config.volume}
                        aria-label="Alarm volume"
                        onChange={(e) =>
                          setConfig((prev) => ({ ...prev, volume: Number(e.target.value) }))
                        }
                        className="flex-1 sm:w-20 accent-[#E54826] cursor-pointer"
                      />
                      <button
                        type="button"
                        onClick={() => triggerSoundPreview(config.soundId)}
                        aria-label="Preview selected alarm tone"
                        className="min-h-[38px] min-w-[38px] sm:min-h-[34px] sm:min-w-[34px] inline-flex items-center justify-center rounded-lg sm:rounded-md bg-white/[0.09] hover:bg-white/[0.16] text-white transition-colors cursor-pointer shrink-0"
                      >
                        <Play className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Tactile Alarmy-Style Master Alarm Switch Bar */}
                  <div className="rounded-2xl bg-black/35 border border-white/[0.08] px-4 py-3.5 flex items-center justify-between gap-4">
                    <div>
                      <p className="text-[11px] text-white/45">Next wake-up</p>
                      <div className="flex items-baseline gap-2">
                        <span className="font-display text-2xl font-semibold tabular-nums text-white">
                          {alarmDisplay.main} {alarmDisplay.period}
                        </span>
                        <span className="text-xs text-[#FF5232] tabular-nums">
                          {config.armed && nextAlarmDate
                            ? formatCountdown(nextAlarmDate, now)
                            : 'Off'}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={config.armed}
                      aria-label={config.armed ? 'Turn off daily alarm' : 'Turn on daily alarm'}
                      onClick={() => {
                        if (config.armed) {
                          setConfig((prev) => ({ ...prev, armed: false }));
                          setFormNotice('Daily alarm disarmed.');
                        } else {
                          void (async () => {
                            alarmAudio.unlock();
                            const verified = await verifySetup(usernameInput, problemInput);
                            if (verified && verified.days.length > 0) {
                              setConfig({ ...verified, armed: true, lastTriggeredDate: null });
                              setFormNotice('Daily alarm armed.');
                            }
                          })();
                        }
                      }}
                      className={`relative w-16 h-9 rounded-full transition-all shrink-0 cursor-pointer border ${
                        config.armed
                          ? 'bg-[#FF5232] border-[#FF785C]/60 shadow-[0_0_20px_-4px_rgba(255,82,50,0.8)]'
                          : 'bg-white/[0.1] border-white/[0.12]'
                      }`}
                    >
                      <span
                        className={`block w-7 h-7 rounded-full bg-white shadow-sm transition-transform ${
                          config.armed ? 'translate-x-[31px]' : 'translate-x-[3px]'
                        }`}
                      />
                    </button>
                  </div>

                  {/* Bedtime & Sleep Window Indicator */}
                  <div className="rounded-2xl bg-black/25 border border-white/[0.07] px-4 py-3 flex flex-col gap-2.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="inline-flex items-center gap-1.5 text-white/65">
                        <BedDouble className="w-3.5 h-3.5 text-indigo-300" />
                        Sleep by{' '}
                        <span className="font-mono font-semibold text-white tabular-nums">
                          {bedtimeDisplay.main} {bedtimeDisplay.period}
                        </span>
                      </span>
                      {nextAlarmDate && (
                        <span
                          className={`font-mono text-[11px] tabular-nums ${
                            (nextAlarmDate.getTime() - now.getTime()) / 3_600_000 < 6
                              ? 'text-amber-300'
                              : 'text-[#34D399]'
                          }`}
                        >
                          {Math.max(
                            0,
                            (nextAlarmDate.getTime() - now.getTime()) / 3_600_000
                          ).toFixed(1)}
                          h if sleeping now
                        </span>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-1">
                        {SLEEP_GOALS.map((hrs) => {
                          const active = sleepGoalHours === hrs;
                          return (
                            <button
                              key={hrs}
                              type="button"
                              onClick={() =>
                                setConfig((prev) => ({ ...prev, sleepGoalHours: hrs }))
                              }
                              className={`px-2 py-0.5 text-[10px] font-mono rounded-md transition-colors cursor-pointer ${
                                active
                                  ? 'bg-white text-[#0B0E13] font-semibold'
                                  : 'bg-white/[0.05] text-white/50 hover:text-white'
                              }`}
                            >
                              {hrs}h
                            </button>
                          );
                        })}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const enabling = !config.bedtimeReminder;
                          setConfig((prev) => ({
                            ...prev,
                            bedtimeReminder: enabling,
                          }));
                          if (enabling && !config.notificationsEnabled && isNotificationSupported()) {
                            void handleToggleNotifications();
                          }
                        }}
                        className={`text-[11px] font-medium transition-colors cursor-pointer ${
                          config.bedtimeReminder ? 'text-[#34D399]' : 'text-white/40 hover:text-white/75'
                        }`}
                      >
                        {config.bedtimeReminder ? 'Bedtime alert on' : 'Enable bedtime alert'}
                      </button>
                    </div>
                  </div>

                  {/* Primary Hardware Actions */}
                  <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 sm:gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        if (config.armed) {
                          setConfig((prev) => ({ ...prev, armed: false }));
                          setFormNotice('Daily alarm disarmed.');
                        } else {
                          void (async () => {
                            alarmAudio.unlock();
                            const verified = await verifySetup(usernameInput, problemInput);
                            if (verified && verified.days.length > 0) {
                              setConfig({ ...verified, armed: true, lastTriggeredDate: null });
                              setFormNotice('Daily alarm armed.');
                            }
                          })();
                        }
                      }}
                      className={`flex-1 inline-flex items-center justify-center gap-2 min-h-[48px] px-5 py-2.5 text-sm font-semibold rounded-xl transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                        config.armed
                          ? 'bg-white/[0.1] hover:bg-white/[0.16] text-white border border-white/[0.1]'
                          : 'bg-[#FF5232] hover:bg-[#E84426] text-white glow-accent'
                      }`}
                    >
                      {config.armed ? (
                        <>
                          <BellOff className="w-4 h-4" />
                          Disarm alarm
                        </>
                      ) : (
                        <>
                          <Bell className="w-4 h-4" />
                          Arm daily alarm
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleStartTest10s()}
                      disabled={verifying}
                      className="inline-flex items-center justify-center gap-2 min-h-[48px] px-5 py-2.5 text-sm font-medium rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-white border border-white/[0.1] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                    >
                      {testRemainingSec !== null
                        ? `Cancel test (${testRemainingSec}s)`
                        : 'Test in 10 seconds'}
                    </button>
                  </div>
                </div>
              </section>

              {/* Right Column: Frosted Obsidian Mission Setup Panel */}
              <section className="lg:col-span-5 glass-panel rounded-3xl p-5 sm:p-7 flex flex-col justify-between">
                <form onSubmit={(e) => void handleSaveAndArm(e)} className="space-y-5">
                  <div>
                    <h1 className="font-display text-2xl font-semibold tracking-tight text-white">
                      Configure Mission
                    </h1>
                    <p className="mt-1 text-sm text-white/55">
                      Stops only when LeetCode shows newly accepted submission(s) for your account.
                    </p>
                  </div>

                  {/* Username */}
                  <div>
                    <label
                      htmlFor="lc-username"
                      className="block text-xs font-medium text-white/75 mb-1.5"
                    >
                      LeetCode username
                    </label>
                    <input
                      id="lc-username"
                      type="text"
                      value={usernameInput}
                      onChange={(e) => setUsernameInput(e.target.value)}
                      placeholder="e.g. tourist or your handle"
                      autoComplete="off"
                      className="w-full min-h-[44px] px-3.5 text-sm bg-black/35 border border-white/[0.11] rounded-xl text-white placeholder:text-white/30 focus:outline-none focus:bg-black/50 focus:ring-2 focus:ring-[#FF5232]/25 focus:border-[#FF5232]"
                    />
                  </div>

                  {/* Tactile Visual Mission Mode Cards */}
                  <div>
                    <span className="block text-xs font-medium text-white/75 mb-1.5">
                      Choose wake-up mission
                    </span>
                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          { id: 'single', label: 'Single', desc: 'Pick link', icon: Target },
                          { id: 'daily', label: 'Daily', desc: 'Auto challenge', icon: CalendarDays },
                          { id: 'queue', label: 'Queue', desc: 'Rotating list', icon: ListChecks },
                        ] as const
                      ).map((modeOpt) => {
                        const active = config.problemMode === modeOpt.id;
                        const Icon = modeOpt.icon;
                        return (
                          <button
                            key={modeOpt.id}
                            type="button"
                            onClick={() => {
                              setConfig((prev) => ({
                                ...prev,
                                problemMode: modeOpt.id,
                                recentlySolvedAt: null,
                              }));
                              if (modeOpt.id === 'daily') {
                                void handleLoadDaily();
                              }
                            }}
                            className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                              active
                                ? 'bg-[#FF5232]/14 border-[#FF5232]/60 text-white shadow-[0_0_18px_-8px_rgba(255,82,50,0.65)]'
                                : 'bg-white/[0.03] border-white/[0.08] text-white/60 hover:text-white hover:bg-white/[0.06]'
                            }`}
                          >
                            <Icon
                              className={`w-4 h-4 mb-1.5 ${
                                active ? 'text-[#FF5232]' : 'text-white/45'
                              }`}
                            />
                            <div className="text-xs font-semibold leading-tight">
                              {modeOpt.label}
                            </div>
                            <div className="text-[10px] text-white/45 mt-0.5 truncate">
                              {modeOpt.desc}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Mode-Specific Problem Controls */}
                  {config.problemMode === 'single' && (
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label
                          htmlFor="lc-problem"
                          className="text-xs font-medium text-white/75"
                        >
                          Problem link, slug, or title
                        </label>
                        <button
                          type="button"
                          onClick={() => void handleLoadDaily()}
                          disabled={loadingDaily}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#FF5232] hover:text-[#FF785C] cursor-pointer disabled:opacity-60"
                        >
                          <RefreshCw className={`w-3 h-3 ${loadingDaily ? 'animate-spin' : ''}`} />
                          Load daily
                        </button>
                      </div>
                      <input
                        id="lc-problem"
                        type="text"
                        value={problemInput}
                        onChange={(e) => setProblemInput(e.target.value)}
                        placeholder="https://leetcode.com/problems/two-sum/"
                        autoComplete="off"
                        className="w-full min-h-[44px] px-3.5 text-sm bg-black/35 border border-white/[0.11] rounded-xl text-white placeholder:text-white/30 focus:outline-none focus:bg-black/50 focus:ring-2 focus:ring-[#FF5232]/25 focus:border-[#FF5232]"
                      />
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-white/45">
                        <span>
                          Slug:{' '}
                          <span className="font-mono text-white/85">
                            {parsedSlug || '—'}
                          </span>
                        </span>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setShowSmartPicker((v) => !v)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-[#FF5232] hover:text-[#FF785C] cursor-pointer transition-colors"
                          >
                            <Sparkles className="w-3 h-3" />
                            {showSmartPicker ? 'Hide picker' : 'Pick by topic'}
                          </button>
                          <span className="text-white/20">·</span>
                          {QUICK_PROBLEMS.map((qp) => (
                            <button
                              key={qp.slug}
                              type="button"
                              onClick={() => setProblemInput(qp.slug)}
                              className="text-xs text-white/60 hover:text-[#FF5232] underline underline-offset-2 cursor-pointer transition-colors"
                            >
                              {qp.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {showSmartPicker && (
                        <div className="mt-3">
                          <SmartProblemPicker
                            onSelectProblem={(prob) => {
                              setProblemInput(prob.slug);
                              setFormNotice(`Selected ${prob.title} (${prob.difficulty} · ${prob.topic}).`);
                            }}
                            onAddToQueue={(prob) => {
                              setConfig((prev) => {
                                if (prev.queue.some((q) => q.slug === prob.slug)) return prev;
                                return {
                                  ...prev,
                                  queue: [
                                    ...prev.queue,
                                    { slug: prob.slug, title: prob.title, solved: false },
                                  ],
                                };
                              });
                              setFormNotice(`Added ${prob.title} to your queue.`);
                            }}
                            onClose={() => setShowSmartPicker(false)}
                          />
                        </div>
                      )}
                    </div>
                  )}

                  {config.problemMode === 'daily' && (
                    <div className="bg-black/30 border border-white/[0.08] rounded-xl px-4 py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0 text-xs">
                        <p className="font-medium text-white truncate">
                          {config.question?.title || 'Today’s LeetCode Daily'}
                        </p>
                        <p className="text-white/50 mt-0.5">
                          Automatically fetches the active daily challenge each morning.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleLoadDaily()}
                        disabled={loadingDaily}
                        className="text-xs font-medium text-[#FF5232] hover:text-[#FF785C] whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {loadingDaily ? 'Loading…' : 'Refresh'}
                      </button>
                    </div>
                  )}

                  {/* How many problems to solve at alarm time */}
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <span className="text-xs font-medium text-white/75">
                        Problems required to stop alarm
                      </span>
                      <span className="text-[11px] text-white/45 text-right">
                        {(config.problemsPerAlarm || 1) === 1
                          ? 'Best for weekday mornings'
                          : (config.problemsPerAlarm || 1) === 2
                          ? 'Solid warm-up (25–45m)'
                          : (config.problemsPerAlarm || 1) === 3
                          ? 'Deep prep (45–75m)'
                          : 'Weekend sprint'}
                      </span>
                    </div>
                    <div className="grid grid-cols-5 gap-1.5 p-1 bg-black/35 border border-white/[0.08] rounded-xl">
                      {[1, 2, 3, 4, 5].map((n) => {
                        const active = (config.problemsPerAlarm || 1) === n;
                        return (
                          <button
                            key={n}
                            type="button"
                            onClick={() =>
                              setConfig((prev) => ({
                                ...prev,
                                problemsPerAlarm: n,
                              }))
                            }
                            className={`min-h-[36px] text-xs font-semibold tabular-nums rounded-lg transition-all cursor-pointer ${
                              active
                                ? 'bg-[#FF5232] text-white shadow-[0_0_16px_-6px_rgba(255,82,50,0.8)]'
                                : 'text-white/55 hover:text-white'
                            }`}
                          >
                            {n}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {config.problemMode === 'queue' && (
                    <QueuePanel
                      queue={config.queue}
                      requiredCount={config.problemsPerAlarm || 1}
                      onChange={(nextQueue) =>
                        setConfig((prev) => ({
                          ...prev,
                          queue: nextQueue,
                          recentlySolvedAt: null,
                        }))
                      }
                    />
                  )}

                  {/* Extra problem preview & picker when count > 1 in Single/Daily mode */}
                  {config.problemMode !== 'queue' && (config.problemsPerAlarm || 1) > 1 && (
                    <div className="bg-black/30 border border-white/[0.08] rounded-xl p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-white">
                          Session lineup ({config.problemsPerAlarm} problems)
                        </span>
                        <button
                          type="button"
                          onClick={() => setShowExtraPicker((v) => !v)}
                          className="text-xs font-medium text-[#FF5232] hover:text-[#FF785C] cursor-pointer"
                        >
                          {showExtraPicker ? 'Done editing' : 'Choose extra problems'}
                        </button>
                      </div>
                      <ol className="text-xs text-white/75 space-y-1">
                        {(() => {
                          const targetCount = config.problemsPerAlarm || 1;
                          const preview: Array<{ slug: string; title: string; tag?: string }> = [];
                          const seen = new Set<string>();
                          const firstSlug = parsedSlug || config.slug || 'two-sum';
                          seen.add(firstSlug);
                          preview.push({
                            slug: firstSlug,
                            title:
                              config.question?.slug === firstSlug
                                ? config.question.title
                                : slugToTitle(firstSlug),
                            tag: config.problemMode === 'daily' ? 'Daily' : 'Primary',
                          });
                          for (const item of config.queue) {
                            if (preview.length >= targetCount) break;
                            if (!item.solved && !seen.has(item.slug)) {
                              seen.add(item.slug);
                              preview.push({ slug: item.slug, title: item.title, tag: 'Queue' });
                            }
                          }
                          if (preview.length < targetCount) {
                            for (const item of config.queue) {
                              if (preview.length >= targetCount) break;
                              if (!seen.has(item.slug)) {
                                seen.add(item.slug);
                                preview.push({ slug: item.slug, title: item.title, tag: 'Queue' });
                              }
                            }
                          }
                          return preview.map((p, idx) => (
                            <li key={p.slug} className="flex items-center justify-between gap-2">
                              <span className="truncate">
                                <span className="font-mono text-white/40 mr-1.5">{idx + 1}.</span>
                                {p.title}
                              </span>
                              <span className="text-[11px] text-white/45 shrink-0">{p.tag}</span>
                            </li>
                          ));
                        })()}
                      </ol>

                      {showExtraPicker && (
                        <div className="pt-2 border-t border-white/[0.08]">
                          <QueuePanel
                            queue={config.queue}
                            requiredCount={(config.problemsPerAlarm || 1) - 1}
                            onChange={(nextQueue) =>
                              setConfig((prev) => ({
                                ...prev,
                                queue: nextQueue,
                                recentlySolvedAt: null,
                              }))
                            }
                          />
                        </div>
                      )}
                    </div>
                  )}

                  {/* Already-solved anti-cheat warning */}
                  {config.recentlySolvedAt && !hasUnsavedChanges && config.problemMode === 'single' && (
                    <div className="flex items-start gap-2.5 text-xs bg-amber-500/10 border border-amber-400/25 text-amber-200 rounded-xl px-3.5 py-2.5">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
                      <p>
                        You already solved <span className="font-medium text-white">{config.slug}</span>{' '}
                        {formatRelativeTime(config.recentlySolvedAt)}. The alarm still requires a new submission, or switch to Daily / Queue.
                      </p>
                    </div>
                  )}

                  {/* Unsaved changes reminder */}
                  {hasUnsavedChanges && (config.username || config.armed) && (
                    <p className="text-xs text-amber-200 bg-amber-500/10 border border-amber-400/25 rounded-xl px-3.5 py-2">
                      Unsaved edits — click <span className="font-semibold text-white">Verify &amp; Arm</span> to update the active alarm.
                    </p>
                  )}

                  {/* Bespoke Digital Time Stepper */}
                  <div>
                    <span className="block text-xs font-medium text-white/75 mb-1.5">
                      Wake-up time
                    </span>
                    <TimeStepper
                      hour24={config.hour}
                      minute={config.minute}
                      onChange={(hour, minute) =>
                        setConfig((prev) => ({
                          ...prev,
                          hour,
                          minute,
                          lastTriggeredDate: null,
                        }))
                      }
                    />
                  </div>

                  {/* Repeat Days */}
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-xs font-medium text-white/75">Repeat</span>
                      <span className="text-xs text-white/45">
                        {config.days.length === 7
                          ? 'Every day'
                          : config.days.length === 0
                          ? 'No days selected'
                          : config.days.map((d) => DAY_FULL[d]).join(', ')}
                      </span>
                    </div>
                    <div className="grid grid-cols-7 gap-1.5">
                      {DAY_LABELS.map((lbl, idx) => {
                        const active = config.days.includes(idx);
                        return (
                          <button
                            key={idx}
                            type="button"
                            aria-label={DAY_FULL[idx]}
                            aria-pressed={active}
                            onClick={() => toggleDay(idx)}
                            className={`min-h-[40px] rounded-xl text-xs font-semibold transition-all cursor-pointer border ${
                              active
                                ? 'bg-white text-[#080A0D] border-white'
                                : 'bg-white/[0.04] border-white/[0.08] text-white/55 hover:text-white hover:bg-white/[0.09]'
                            }`}
                          >
                            {lbl}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Collapsible Preferences Disclosure */}
                  <div className="border-t border-white/[0.08] pt-3">
                    <button
                      type="button"
                      onClick={() => setPrefsOpen((o) => !o)}
                      aria-expanded={prefsOpen}
                      className="w-full flex items-center justify-between text-xs font-medium text-white/80 hover:text-white py-1 cursor-pointer"
                    >
                      <span>Preferences</span>
                      <span className="inline-flex items-center gap-1.5 text-white/45 font-normal">
                        {[
                          config.strictMode ? 'Strict' : null,
                          config.keepAwake ? 'Wake Lock' : null,
                          config.notificationsEnabled ? 'Alerts' : null,
                        ]
                          .filter(Boolean)
                          .join(' · ') || 'Standard'}
                        <ChevronDown
                          className={`w-4 h-4 transition-transform duration-200 ${
                            prefsOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </span>
                    </button>

                    {prefsOpen && (
                      <div className="mt-3 space-y-3 pt-1">
                        <div className="flex items-center justify-between gap-4">
                          <div>
                            <p className="text-xs font-medium text-white">Strict mode</p>
                            <p className="text-xs text-white/45">
                              Hide the 3-second manual stop control while ringing.
                            </p>
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={config.strictMode}
                            onClick={() =>
                              setConfig((prev) => ({ ...prev, strictMode: !prev.strictMode }))
                            }
                            className={`relative w-11 h-6 rounded-full transition-colors shrink-0 cursor-pointer ${
                              config.strictMode ? 'bg-[#FF5232]' : 'bg-white/[0.15]'
                            }`}
                          >
                            <span
                              className={`block w-[18px] h-[18px] rounded-full bg-white transition-transform ${
                                config.strictMode ? 'translate-x-[22px]' : 'translate-x-[3px]'
                              }`}
                            />
                          </button>
                        </div>

                        <div className="flex items-center justify-between gap-4">
                          <div>
                            <p className="text-xs font-medium text-white">
                              Adaptive alarm escalation
                            </p>
                            <p className="text-xs text-white/45">
                              Ramp volume every 30s and switch to radar siren if idle for 2 min.
                            </p>
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={Boolean(config.adaptiveEscalation)}
                            onClick={() =>
                              setConfig((prev) => ({
                                ...prev,
                                adaptiveEscalation: !prev.adaptiveEscalation,
                              }))
                            }
                            className={`relative w-11 h-6 rounded-full transition-colors shrink-0 cursor-pointer ${
                              config.adaptiveEscalation ? 'bg-[#FF5232]' : 'bg-white/[0.15]'
                            }`}
                          >
                            <span
                              className={`block w-[18px] h-[18px] rounded-full bg-white transition-transform ${
                                config.adaptiveEscalation ? 'translate-x-[22px]' : 'translate-x-[3px]'
                              }`}
                            />
                          </button>
                        </div>

                        <div className="flex items-center justify-between gap-4">
                          <div>
                            <p className="text-xs font-medium text-white">
                              Backup math wake-up check
                            </p>
                            <p className="text-xs text-white/45">
                              Require a quick mental sum before pausing the alarm to code.
                            </p>
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={Boolean(config.backupMathCheck)}
                            onClick={() =>
                              setConfig((prev) => ({
                                ...prev,
                                backupMathCheck: !prev.backupMathCheck,
                              }))
                            }
                            className={`relative w-11 h-6 rounded-full transition-colors shrink-0 cursor-pointer ${
                              config.backupMathCheck ? 'bg-[#FF5232]' : 'bg-white/[0.15]'
                            }`}
                          >
                            <span
                              className={`block w-[18px] h-[18px] rounded-full bg-white transition-transform ${
                                config.backupMathCheck ? 'translate-x-[22px]' : 'translate-x-[3px]'
                              }`}
                            />
                          </button>
                        </div>

                        {isWakeLockSupported() && (
                          <div className="flex items-center justify-between gap-4">
                            <div>
                              <p className="text-xs font-medium text-white">
                                Keep screen awake while armed
                              </p>
                              <p className="text-xs text-white/45">
                                Uses Screen Wake Lock overnight for reliable playback.
                              </p>
                            </div>
                            <button
                              type="button"
                              role="switch"
                              aria-checked={config.keepAwake}
                              onClick={() =>
                                setConfig((prev) => ({ ...prev, keepAwake: !prev.keepAwake }))
                              }
                              className={`relative w-11 h-6 rounded-full transition-colors shrink-0 cursor-pointer ${
                                config.keepAwake ? 'bg-[#34D399]' : 'bg-white/[0.15]'
                              }`}
                            >
                              <span
                                className={`block w-[18px] h-[18px] rounded-full bg-white transition-transform ${
                                  config.keepAwake ? 'translate-x-[22px]' : 'translate-x-[3px]'
                                }`}
                              />
                            </button>
                          </div>
                        )}

                        {isNotificationSupported() && (
                          <div className="flex items-center justify-between gap-4">
                            <div>
                              <p className="text-xs font-medium text-white">
                                Backup desktop notification
                              </p>
                              <p className="text-xs text-white/45">
                                Alert you when working in another browser tab.
                              </p>
                            </div>
                            <button
                              type="button"
                              role="switch"
                              aria-checked={config.notificationsEnabled}
                              onClick={() => void handleToggleNotifications()}
                              className={`relative w-11 h-6 rounded-full transition-colors shrink-0 cursor-pointer ${
                                config.notificationsEnabled ? 'bg-[#34D399]' : 'bg-white/[0.15]'
                              }`}
                            >
                              <span
                                className={`block w-[18px] h-[18px] rounded-full bg-white transition-transform ${
                                  config.notificationsEnabled
                                    ? 'translate-x-[22px]'
                                    : 'translate-x-[3px]'
                                }`}
                              />
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Feedback */}
                  {formError && (
                    <p className="text-xs text-red-200 bg-red-500/12 border border-red-400/25 rounded-xl px-3.5 py-2.5">
                      {formError}
                    </p>
                  )}
                  {formNotice && !formError && (
                    <p className="text-xs text-emerald-200 bg-emerald-500/10 border border-emerald-400/25 rounded-xl px-3.5 py-2.5">
                      {formNotice}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={verifying}
                    className="w-full min-h-[48px] px-5 py-2.5 bg-[#FF5232] hover:bg-[#E84426] disabled:opacity-60 text-white text-sm font-semibold rounded-xl transition-all cursor-pointer glow-accent"
                  >
                    {verifying ? 'Verifying with LeetCode…' : 'Verify & Arm Daily Alarm'}
                  </button>
                </form>
              </section>
            </div>

            {/* Full-Width Frosted Summary Strip with REAL 7-Day Solve Rhythm */}
            <section className="glass-panel rounded-3xl p-5 sm:p-6 grid grid-cols-2 lg:grid-cols-4 gap-6 items-center">
              <div>
                <p className="text-xs text-white/45">Next Alarm</p>
                <p className="mt-1 font-display text-xl font-semibold tabular-nums text-white">
                  {config.armed ? `${alarmDisplay.main} ${alarmDisplay.period}` : 'Off'}
                </p>
                <p className="text-xs text-white/40 mt-0.5 tabular-nums">
                  {config.armed && nextAlarmDate
                    ? formatCountdown(nextAlarmDate, now)
                    : 'Not scheduled'}
                </p>
              </div>
              <div>
                <p className="text-xs text-white/45">Verified Account</p>
                <p className="mt-1 font-display text-xl font-semibold text-white truncate">
                  {config.user ? `@${config.user.username}` : 'Not verified'}
                </p>
                {config.user && (
                  <p className="text-xs text-white/40 tabular-nums mt-0.5">
                    {config.user.solved.all.toLocaleString()} solved on LeetCode
                  </p>
                )}
              </div>
              <div>
                <p className="text-xs text-white/45">Alarms Silenced</p>
                <p className="mt-1 font-display text-xl font-semibold tabular-nums text-white inline-flex items-center gap-1.5">
                  <Flame className={`w-4 h-4 ${solvedCount > 0 ? 'text-[#FF5232]' : 'text-white/30'}`} />
                  {solvedCount}
                  <span className="ml-1 font-mono text-xs font-medium text-[#FF5232]">
                    · {weeklyPoints.week.points} pts/wk
                  </span>
                </p>
                <p className="text-xs text-white/40 mt-0.5 tabular-nums">
                  {weeklyPoints.week.count} solved this week · {weeklyPoints.month.count} this month
                </p>
              </div>
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <p className="text-xs text-white/45">7-Day Wake Rhythm</p>
                  <button
                    type="button"
                    onClick={() => {
                      setTab('consistency');
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className="text-[11px] font-medium text-[#FF5232] hover:underline underline-offset-4 cursor-pointer whitespace-nowrap"
                  >
                    All details →
                  </button>
                </div>
                <div className="flex items-end gap-1.5">
                  {Array.from({ length: 7 }, (_, offset) => {
                    const dayDate = new Date(now);
                    dayDate.setDate(now.getDate() - (6 - offset));
                    const start = new Date(dayDate.getFullYear(), dayDate.getMonth(), dayDate.getDate()).getTime() / 1000;
                    const end = start + 86400;
                    const count = history.filter(
                      (h) => h.outcome === 'solved' && h.endedAt >= start && h.endedAt < end
                    ).length;
                    const lbl = ['S', 'M', 'T', 'W', 'T', 'F', 'S'][dayDate.getDay()];
                    return (
                      <div key={offset} className="flex-1 flex flex-col items-center gap-1">
                        <span
                          className={`w-full rounded-sm transition-all ${
                            count > 0
                              ? 'h-5 bg-[#FF5232] shadow-[0_0_10px_rgba(255,82,50,0.45)]'
                              : 'h-2 bg-white/[0.09]'
                          }`}
                          title={`${lbl}: ${count} solved`}
                        />
                        <span className="text-[10px] font-mono text-white/35">{lbl}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* Multiple Saved Alarm Schedules (Weekday / Weekend) */}
            <SavedAlarmsPanel
              alarms={savedAlarms}
              onSaveCurrent={(label) => {
                const nextAlarm: SavedAlarm = {
                  id: `alarm-${Date.now()}`,
                  label,
                  hour: config.hour,
                  minute: config.minute,
                  days: [...config.days],
                  enabled: true,
                  problemMode: config.problemMode,
                  slug: parsedSlug || config.slug || 'two-sum',
                  problemTitle: config.question?.title || slugToTitle(parsedSlug || config.slug || 'two-sum'),
                  problemsPerAlarm: config.problemsPerAlarm || 1,
                  soundId: config.soundId,
                  volume: config.volume,
                  adaptiveEscalation: Boolean(config.adaptiveEscalation),
                  backupMathCheck: Boolean(config.backupMathCheck),
                  lastTriggeredDate: null,
                };
                setSavedAlarms((prev) => [nextAlarm, ...prev]);
                setFormNotice(`Saved "${label}" schedule and enabled it.`);
              }}
              onToggleAlarm={(id) => {
                setSavedAlarms((prev) =>
                  prev.map((a) => (a.id === id ? { ...a, enabled: !a.enabled } : a))
                );
              }}
              onLoadAlarm={(alarm) => {
                setProblemInput(alarm.slug);
                setConfig((prev) => ({
                  ...prev,
                  hour: alarm.hour,
                  minute: alarm.minute,
                  days: [...alarm.days],
                  problemMode: alarm.problemMode,
                  slug: alarm.slug,
                  problemInput: alarm.slug,
                  problemsPerAlarm: alarm.problemsPerAlarm,
                  soundId: alarm.soundId,
                  volume: alarm.volume,
                  adaptiveEscalation: alarm.adaptiveEscalation,
                  backupMathCheck: alarm.backupMathCheck,
                }));
                setFormNotice(`Loaded "${alarm.label}" into the editor.`);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onDeleteAlarm={(id) => {
                setSavedAlarms((prev) => prev.filter((a) => a.id !== id));
              }}
            />

            {/* Interactive 30-Day Weekly Streak & Consistency Chart */}
            <WeeklyStreakChart history={history} now={now.getTime()} />

            {/* Quiet Cloud Sync Strip below hero & metrics */}
            <CloudSyncBar
              user={firebaseUser}
              authReady={authReady}
              syncState={syncState}
              syncError={syncError}
              lastSyncedAt={lastSyncedAt}
              onSignIn={() => void handleSignIn()}
              onSignOut={() => void handleSignOut()}
              onSyncNow={handleSyncNow}
            />
          </div>
        )}

        {tab === 'consistency' && (
          <ConsistencyView
            config={config}
            history={history}
            now={now}
            nextAlarmDate={nextAlarmDate}
            focusConfig={focusConfig}
            focusStatus={focusStatus}
            cloudUserEmail={firebaseUser?.email || null}
            frozenDates={frozenDates}
            onUseFreeze={(dayKey) => {
              setFrozenDates((prev) => (prev.includes(dayKey) ? prev : [...prev, dayKey]));
            }}
            onNavigate={(nextTab) => {
              setTab(nextTab);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        )}

        {tab === 'submissions' && (
          <SubmissionsView
            defaultUsername={config.username}
            history={history}
            onUseProblem={handleUseProblemFromHistory}
            onClearHistory={() => {
              setHistory([]);
              if (firebaseUser) {
                void clearDisarmLogs(firebaseUser.uid).catch(() => {});
              }
            }}
          />
        )}

        {tab === 'extension' && (
          <ExtensionView
            focusConfig={focusConfig}
            focusStatus={focusStatus}
            onChangeConfig={setFocusConfig}
            onStatusUpdate={setFocusStatus}
            onRefreshStatus={refreshFocusStatus}
          />
        )}

        {tab === 'android' && <AndroidFixesView />}

        {tab === 'guide' && <GuideView />}
      </main>

      <footer className="border-t border-white/[0.08] py-6 pb-24 md:pb-6 mt-auto">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-white/40 text-center sm:text-left">
          <span>
            LeetAlarm · Uses LeetCode’s public GraphQL endpoint with cached metadata and live submission polling.
          </span>
          <button
            type="button"
            onClick={() => setTab('android')}
            className="text-white/75 hover:text-[#FF5232] underline underline-offset-4 cursor-pointer transition-colors"
          >
            Download patched Android project (.zip)
          </button>
        </div>
      </footer>

      {/* Mobile Native-Style Frosted Obsidian Bottom Tab Bar */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-[#0B0E13]/92 backdrop-blur-2xl border-t border-white/[0.08] pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-6 h-16 px-1">
          {navItems.map((item) => {
            const active = tab === item.id;
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTab(item.id);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                aria-current={active ? 'page' : undefined}
                className={`flex flex-col items-center justify-center gap-1 rounded-lg transition-colors cursor-pointer ${
                  active ? 'text-[#FF5232]' : 'text-white/45 hover:text-white'
                }`}
              >
                <Icon className="w-[19px] h-[19px]" strokeWidth={active ? 2.2 : 1.75} />
                <span className={`text-[10px] leading-none ${active ? 'font-semibold' : 'font-medium'}`}>
                  {item.shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
