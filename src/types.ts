export interface VerifiedQuestion {
  id: string;
  title: string;
  slug: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  isPaidOnly: boolean;
  acRate: string | null;
  topics: string[];
  url: string;
}

export interface VerifiedUser {
  username: string;
  realName: string | null;
  ranking: number | null;
  solved: {
    all: number;
    easy: number;
    medium: number;
    hard: number;
  };
}

export interface RecentSubmission {
  title: string;
  slug: string;
  timestamp: number;
  lang: string | null;
  url: string;
}

export type SoundId = 'pulse' | 'escalate' | 'square' | 'radar';

export type ProblemMode = 'single' | 'daily' | 'queue';

export type NavTab = 'alarm' | 'consistency' | 'submissions' | 'extension' | 'android' | 'guide';

export interface QueueItem {
  slug: string;
  title: string;
  solved: boolean;
}

export interface AlarmConfig {
  username: string;
  problemInput: string;
  slug: string;
  question: VerifiedQuestion | null;
  user: VerifiedUser | null;
  hour: number;
  minute: number;
  days: number[]; // 0=Sun..6=Sat
  armed: boolean;
  strictMode: boolean;
  keepAwake: boolean;
  notificationsEnabled: boolean;
  problemMode: ProblemMode;
  queue: QueueItem[];
  recentlySolvedAt: number | null;
  soundId: SoundId;
  volume: number; // 0..1
  problemsPerAlarm?: number; // 1..5 problems required to silence
  adaptiveEscalation?: boolean; // ramp volume + harsher tone when idle
  backupMathCheck?: boolean; // quick math warm-up before pausing
  sleepGoalHours?: number; // e.g. 7, 7.5, 8
  bedtimeReminder?: boolean; // notify at bedtime
  lastTriggeredDate: string | null; // YYYY-MM-DD HH:mm
}

export interface SavedAlarm {
  id: string;
  label: string;
  hour: number;
  minute: number;
  days: number[]; // 0=Sun..6=Sat
  enabled: boolean;
  problemMode: ProblemMode;
  slug: string;
  problemTitle: string;
  problemsPerAlarm: number;
  soundId: SoundId;
  volume: number;
  adaptiveEscalation: boolean;
  backupMathCheck: boolean;
  lastTriggeredDate: string | null;
}

export interface TargetProblem {
  slug: string;
  title: string;
  difficulty: 'Easy' | 'Medium' | 'Hard' | null;
  url: string;
  solved: boolean;
  solvedLang?: string | null;
  solvedAt?: number | null;
}

export interface RingState {
  active: boolean;
  slug: string;
  title: string;
  difficulty: 'Easy' | 'Medium' | 'Hard' | null;
  url: string;
  username: string;
  since: number; // unix seconds
  startedAtIso: string;
  isTest: boolean;
  checkCount: number;
  consecutiveErrors: number;
  lastCheckedAt: number | null;
  nextCheckAt: number | null; // unix ms
  lastCheckError: string | null;
  lastCheckMessage: string | null;
  latestAc: RecentSubmission | null;
  targets?: TargetProblem[];
}

export interface DisarmLogEntry {
  id: string;
  slug: string;
  title: string;
  username: string;
  startedAt: number;
  endedAt: number;
  durationSec: number;
  outcome: 'solved' | 'override' | 'offline-unlock';
  isTest: boolean;
  lang: string | null;
  difficulty?: 'Easy' | 'Medium' | 'Hard' | null;
  solvedDifficulties?: Array<'Easy' | 'Medium' | 'Hard' | null>;
}

export interface FocusConfig {
  pairKey: string;
  enabled: boolean;
  timeoutSec: number; // default 300 (5 min)
}

export interface FocusStatus {
  active: boolean;
  lastActivityAt: number | null;
  expiresAt: number | null;
  secondsRemaining: number;
  timeoutSec: number;
  slug: string | null;
  source: 'chrome-extension' | 'web' | null;
}
