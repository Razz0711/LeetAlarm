import type { DisarmLogEntry } from '../types.ts';

export const SOLVES_PER_FREEZE = 7;
export const MAX_STORED_FREEZES = 3;

export function getLocalDayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export interface StreakFreezeState {
  earnedTotal: number;
  usedCount: number;
  available: number;
  progressToNext: number; // 0..6
  frozenDates: string[];
  currentStreak: number;
  bestStreak30d: number;
  yesterdayKey: string;
  todayKey: string;
  canFreezeToday: boolean;
  canFreezeYesterday: boolean;
}

export function computeStreakAndFreezes(
  history: DisarmLogEntry[],
  frozenDates: string[],
  now: Date
): StreakFreezeState {
  const frozenSet = new Set(frozenDates);
  const solvedDays = new Set<string>();
  let totalSolved = 0;

  for (const entry of history) {
    if (entry.outcome === 'solved') {
      totalSolved += 1;
      solvedDays.add(getLocalDayKey(new Date(entry.endedAt * 1000)));
    }
  }

  const earnedTotal = Math.floor(totalSolved / SOLVES_PER_FREEZE);
  const usedCount = frozenSet.size;
  const available = Math.max(0, Math.min(MAX_STORED_FREEZES, earnedTotal - usedCount));
  const progressToNext = totalSolved % SOLVES_PER_FREEZE;

  const anchor = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const todayKey = getLocalDayKey(anchor);
  const yestDate = new Date(anchor);
  yestDate.setDate(yestDate.getDate() - 1);
  const yesterdayKey = getLocalDayKey(yestDate);

  const isDayProtected = (key: string) => solvedDays.has(key) || frozenSet.has(key);

  // Current streak (counts solved or frozen days ending today, or yesterday if today pending)
  let currentStreak = 0;
  const cursor = new Date(anchor);
  if (!isDayProtected(todayKey)) {
    cursor.setDate(cursor.getDate() - 1);
  }
  while (isDayProtected(getLocalDayKey(cursor))) {
    currentStreak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }

  // Best streak over the last 30 days
  let bestStreak30d = 0;
  let run = 0;
  for (let i = 29; i >= 0; i--) {
    const d = new Date(anchor);
    d.setDate(d.getDate() - i);
    if (isDayProtected(getLocalDayKey(d))) {
      run += 1;
      if (run > bestStreak30d) bestStreak30d = run;
    } else {
      run = 0;
    }
  }

  return {
    earnedTotal,
    usedCount,
    available,
    progressToNext,
    frozenDates,
    currentStreak,
    bestStreak30d,
    yesterdayKey,
    todayKey,
    canFreezeToday: available > 0 && !solvedDays.has(todayKey) && !frozenSet.has(todayKey),
    canFreezeYesterday:
      available > 0 && !solvedDays.has(yesterdayKey) && !frozenSet.has(yesterdayKey),
  };
}

export interface WeeklyReportSummary {
  thisWeekSolved: number;
  lastWeekSolved: number;
  solvedDelta: number;
  thisWeekActiveDays: number;
  lastWeekActiveDays: number;
  thisWeekConsistencyPct: number;
  lastWeekConsistencyPct: number;
  consistencyDeltaPct: number;
  thisWeekAvgSec: number | null;
}

export function computeWeeklyReport(history: DisarmLogEntry[], now: Date): WeeklyReportSummary {
  const anchor = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const DAY_MS = 86_400_000;
  const thisWeekStart = (anchor - 6 * DAY_MS) / 1000;
  const thisWeekEnd = (anchor + DAY_MS) / 1000;
  const lastWeekStart = (anchor - 13 * DAY_MS) / 1000;
  const lastWeekEnd = thisWeekStart;

  let thisWeekSolved = 0;
  let lastWeekSolved = 0;
  let thisWeekDurationSum = 0;
  const thisWeekDays = new Set<string>();
  const lastWeekDays = new Set<string>();

  for (const e of history) {
    if (e.outcome !== 'solved') continue;
    const key = getLocalDayKey(new Date(e.endedAt * 1000));
    if (e.endedAt >= thisWeekStart && e.endedAt < thisWeekEnd) {
      thisWeekSolved += 1;
      thisWeekDurationSum += Math.max(0, e.durationSec);
      thisWeekDays.add(key);
    } else if (e.endedAt >= lastWeekStart && e.endedAt < lastWeekEnd) {
      lastWeekSolved += 1;
      lastWeekDays.add(key);
    }
  }

  const thisWeekActiveDays = thisWeekDays.size;
  const lastWeekActiveDays = lastWeekDays.size;
  const thisWeekConsistencyPct = Math.round((thisWeekActiveDays / 7) * 100);
  const lastWeekConsistencyPct = Math.round((lastWeekActiveDays / 7) * 100);

  return {
    thisWeekSolved,
    lastWeekSolved,
    solvedDelta: thisWeekSolved - lastWeekSolved,
    thisWeekActiveDays,
    lastWeekActiveDays,
    thisWeekConsistencyPct,
    lastWeekConsistencyPct,
    consistencyDeltaPct: thisWeekConsistencyPct - lastWeekConsistencyPct,
    thisWeekAvgSec:
      thisWeekSolved > 0 ? Math.round(thisWeekDurationSum / thisWeekSolved) : null,
  };
}

export function renderShareCardPng(params: {
  username: string;
  streak: number;
  bestStreak: number;
  onTimeRate: number;
  totalSolved: number;
  activeDays30: number;
  hasData: boolean;
}): string {
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 600;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // Obsidian Midnight background
  ctx.fillStyle = '#080A0D';
  ctx.fillRect(0, 0, 1080, 600);

  // Subtle sunrise vermilion radial glow
  const glow = ctx.createRadialGradient(210, 120, 40, 210, 120, 560);
  glow.addColorStop(0, 'rgba(255, 82, 50, 0.28)');
  glow.addColorStop(1, 'rgba(255, 82, 50, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 1080, 600);

  const blueGlow = ctx.createRadialGradient(920, 480, 40, 920, 480, 420);
  blueGlow.addColorStop(0, 'rgba(52, 211, 153, 0.14)');
  blueGlow.addColorStop(1, 'rgba(52, 211, 153, 0)');
  ctx.fillStyle = blueGlow;
  ctx.fillRect(0, 0, 1080, 600);

  // Inner frosted border card
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(42, 42, 996, 516, 32);
  ctx.stroke();

  // Brand dot + wordmark
  ctx.fillStyle = '#FF5232';
  ctx.beginPath();
  ctx.arc(98, 106, 10, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 32px Inter, system-ui, sans-serif';
  ctx.fillText('LeetAlarm', 124, 117);

  ctx.fillStyle = 'rgba(255,255,255,0.48)';
  ctx.font = '500 22px ui-monospace, SFMono-Regular, monospace';
  const handle = params.username ? `@${params.username}` : 'Morning Consistency';
  ctx.fillText(handle, 124, 152);

  // Main Streak Hero
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.font = '600 20px Inter, system-ui, sans-serif';
  ctx.fillText('CURRENT WAKE STREAK', 90, 250);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 120px Inter, system-ui, sans-serif';
  ctx.fillText(String(params.streak), 88, 372);

  const numWidth = ctx.measureText(String(params.streak)).width;
  ctx.fillStyle = '#FF5232';
  ctx.font = '600 40px Inter, system-ui, sans-serif';
  ctx.fillText(params.streak === 1 ? 'DAY' : 'DAYS', 106 + numWidth, 358);

  // Bottom KPI divider
  ctx.strokeStyle = 'rgba(255,255,255,0.1)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(88, 424);
  ctx.lineTo(992, 424);
  ctx.stroke();

  const metrics = [
    { label: 'BEST 30D', value: `${params.bestStreak}d` },
    { label: 'ON-TIME RATE', value: params.hasData ? `${params.onTimeRate}%` : '—' },
    { label: 'ACTIVE DAYS', value: `${params.activeDays30}/30` },
    { label: 'ALARMS SOLVED', value: String(params.totalSolved) },
  ];

  metrics.forEach((m, i) => {
    const x = 90 + i * 226;
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.font = '600 16px Inter, system-ui, sans-serif';
    ctx.fillText(m.label, x, 468);

    ctx.fillStyle = i === 1 ? '#34D399' : '#FFFFFF';
    ctx.font = '700 38px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(m.value, x, 516);
  });

  return canvas.toDataURL('image/png');
}
