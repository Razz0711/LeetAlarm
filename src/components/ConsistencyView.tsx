import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlarmClock,
  ArrowUpRight,
  CalendarCheck,
  CheckCircle2,
  Cloud,
  Flame,
  Keyboard,
  Share2,
  ShieldCheck,
  Snowflake,
  Timer,
  Trophy,
  User,
} from 'lucide-react';
import type {
  AlarmConfig,
  DisarmLogEntry,
  FocusConfig,
  FocusStatus,
  NavTab,
} from '../types.ts';
import {
  DAY_LABELS,
  formatCountdown,
  formatDuration,
  formatTime12h,
} from '../lib/slug.ts';
import { SOUND_PRESETS } from '../lib/sound.ts';
import {
  SOLVES_PER_FREEZE,
  computeStreakAndFreezes,
  computeWeeklyReport,
  getLocalDayKey,
} from '../lib/streakUtils.ts';
import { WeeklyStreakChart } from './WeeklyStreakChart.tsx';
import { ShareStreakModal } from './ShareStreakModal.tsx';
import { PointsScorecard } from './PointsScorecard.tsx';

interface ConsistencyViewProps {
  config: AlarmConfig;
  history: DisarmLogEntry[];
  now: Date;
  nextAlarmDate: Date | null;
  focusConfig: FocusConfig;
  focusStatus: FocusStatus | null;
  cloudUserEmail: string | null;
  frozenDates: string[];
  onUseFreeze: (dayKey: string) => void;
  onNavigate: (tab: NavTab) => void;
}

interface HeatmapDay {
  key: string;
  date: Date;
  label: string;
  fullLabel: string;
  solved: number;
  overrides: number;
  frozen: boolean;
  avgSec: number | null;
}

interface WeekdayRow {
  day: string;
  solved: number;
  overrides: number;
  total: number;
}

interface WeekdayTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: WeekdayRow }>;
}

function WeekdayTooltip({ active, payload }: WeekdayTooltipProps) {
  if (!active || !payload || !payload[0]?.payload) return null;
  const row = payload[0].payload;
  const rate = row.total > 0 ? Math.round((row.solved / row.total) * 100) : 0;

  return (
    <div className="bg-[#0B0E13]/95 border border-white/[0.12] backdrop-blur-xl rounded-xl px-3.5 py-2.5 shadow-[0_14px_34px_rgba(0,0,0,0.55)] min-w-[156px]">
      <p className="text-xs font-semibold text-white">{row.day}</p>
      <div className="mt-1.5 space-y-1 text-xs tabular-nums">
        <div className="flex items-center justify-between gap-4">
          <span className="text-white/60">Solved</span>
          <span className="font-mono font-semibold text-[#FF5232]">{row.solved}</span>
        </div>
        {row.overrides > 0 && (
          <div className="flex items-center justify-between gap-4">
            <span className="text-white/60">Overrides</span>
            <span className="font-mono text-amber-300">{row.overrides}</span>
          </div>
        )}
        <div className="flex items-center justify-between gap-4 pt-1 border-t border-white/[0.08]">
          <span className="text-white/50">On-time</span>
          <span className="font-mono text-[#34D399]">{rate}%</span>
        </div>
      </div>
    </div>
  );
}

export function ConsistencyView({
  config,
  history,
  now,
  nextAlarmDate,
  focusConfig,
  focusStatus,
  cloudUserEmail,
  frozenDates,
  onUseFreeze,
  onNavigate,
}: ConsistencyViewProps) {
  const [selectedDayKey, setSelectedDayKey] = useState<string | null>(null);
  const [shareOpen, setShareOpen] = useState(false);

  const dayAnchor = useMemo(() => {
    return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  }, [now.getFullYear(), now.getMonth(), now.getDate()]);

  const stats = useMemo(() => {
    const solvedEntries = history.filter((h) => h.outcome === 'solved');
    const overrideEntries = history.filter((h) => h.outcome !== 'solved');
    const realAlarms = history.filter((h) => !h.isTest);
    const testAlarms = history.filter((h) => h.isTest);

    const avgDurationSec =
      solvedEntries.length > 0
        ? Math.round(
            solvedEntries.reduce((sum, e) => sum + Math.max(0, e.durationSec), 0) /
              solvedEntries.length
          )
        : null;

    const fastestEntry =
      solvedEntries.length > 0
        ? solvedEntries.reduce((best, curr) =>
            curr.durationSec < best.durationSec ? curr : best
          )
        : null;

    const langCounts = new Map<string, number>();
    for (const e of solvedEntries) {
      if (e.lang) {
        langCounts.set(e.lang, (langCounts.get(e.lang) || 0) + 1);
      }
    }
    const topLanguages = Array.from(langCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4);

    // Build 30-day heatmap buckets
    const dayMap = new Map<string, { solved: number; overrides: number; totalSec: number }>();
    for (const e of history) {
      const key = getLocalDayKey(new Date(e.endedAt * 1000));
      const prev = dayMap.get(key) || { solved: 0, overrides: 0, totalSec: 0 };
      if (e.outcome === 'solved') {
        prev.solved += 1;
        prev.totalSec += Math.max(0, e.durationSec);
      } else {
        prev.overrides += 1;
      }
      dayMap.set(key, prev);
    }

    const frozenSet = new Set(frozenDates);
    const heatmap: HeatmapDay[] = [];
    for (let i = 29; i >= 0; i--) {
      const d = new Date(dayAnchor);
      d.setDate(d.getDate() - i);
      const key = getLocalDayKey(d);
      const bucket = dayMap.get(key);
      heatmap.push({
        key,
        date: d,
        label: String(d.getDate()),
        fullLabel: d.toLocaleDateString(undefined, {
          weekday: 'short',
          month: 'short',
          day: 'numeric',
        }),
        solved: bucket?.solved || 0,
        overrides: bucket?.overrides || 0,
        frozen: frozenSet.has(key),
        avgSec:
          bucket && bucket.solved > 0
            ? Math.round(bucket.totalSec / bucket.solved)
            : null,
      });
    }

    const freezeInfo = computeStreakAndFreezes(history, frozenDates, now);
    const weeklyReport = computeWeeklyReport(history, now);

    // Weekday breakdown (Sun..Sat)
    const weekdays: WeekdayRow[] = DAY_LABELS.map((day) => ({
      day,
      solved: 0,
      overrides: 0,
      total: 0,
    }));
    for (const e of history) {
      const dow = new Date(e.endedAt * 1000).getDay();
      if (e.outcome === 'solved') {
        weekdays[dow].solved += 1;
      } else {
        weekdays[dow].overrides += 1;
      }
      weekdays[dow].total += 1;
    }

    const totalEvents = history.length;
    const onTimeRate =
      totalEvents > 0 ? Math.round((solvedEntries.length / totalEvents) * 100) : 0;

    return {
      solvedCount: solvedEntries.length,
      overrideCount: overrideEntries.length,
      realAlarmCount: realAlarms.length,
      testAlarmCount: testAlarms.length,
      avgDurationSec,
      fastestEntry,
      topLanguages,
      heatmap,
      currentStreak: freezeInfo.currentStreak,
      bestStreak: freezeInfo.bestStreak30d,
      freezeInfo,
      weeklyReport,
      weekdays,
      onTimeRate,
      activeDays30: heatmap.filter((d) => d.solved > 0).length,
      queueSolved: config.queue.filter((q) => q.solved).length,
    };
  }, [history, dayAnchor, config.queue, frozenDates, now]);

  const selectedDay =
    stats.heatmap.find((d) => d.key === selectedDayKey) ||
    stats.heatmap[stats.heatmap.length - 1];

  const alarmDisplay = formatTime12h(config.hour, config.minute);
  const soundLabel =
    SOUND_PRESETS.find((s) => s.id === config.soundId)?.label || config.soundId;
  const userSolved = config.user?.solved;
  const totalUserSolved = userSolved?.all || 0;
  const easyPct = totalUserSolved > 0 ? Math.round(((userSolved?.easy || 0) / totalUserSolved) * 100) : 0;
  const medPct = totalUserSolved > 0 ? Math.round(((userSolved?.medium || 0) / totalUserSolved) * 100) : 0;
  const hardPct = totalUserSolved > 0 ? Math.round(((userSolved?.hard || 0) / totalUserSolved) * 100) : 0;

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-6 border-b border-white/[0.08]">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-white">
            My Details &amp; Consistency
          </h1>
          <p className="mt-2 text-sm sm:text-base text-white/60 max-w-2xl">
            Every wake-up streak, solve time, weekday pattern, LeetCode profile stat, and active alarm setting in one view.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShareOpen(true)}
            className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 text-xs sm:text-sm font-semibold bg-[#FF5232] hover:bg-[#FF6447] glow-accent text-white rounded-xl transition-colors cursor-pointer whitespace-nowrap"
          >
            <Share2 className="w-4 h-4" />
            Share card
          </button>
          <button
            type="button"
            onClick={() => onNavigate('alarm')}
            className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 text-xs sm:text-sm font-medium bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.1] text-white rounded-xl transition-colors cursor-pointer whitespace-nowrap"
          >
            <AlarmClock className="w-4 h-4 text-[#FF5232]" />
            Edit alarm
          </button>
          <button
            type="button"
            onClick={() => onNavigate('submissions')}
            className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 text-xs sm:text-sm font-semibold bg-white hover:bg-white/90 text-[#0B0E13] rounded-xl transition-colors cursor-pointer whitespace-nowrap"
          >
            Full submission log
            <ArrowUpRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Top KPI Ribbon */}
      <section className="glass-panel rounded-3xl p-5 sm:p-6 grid grid-cols-2 lg:grid-cols-4 gap-6">
        <div>
          <p className="text-xs text-white/45 inline-flex items-center gap-1.5">
            <Flame className={`w-3.5 h-3.5 ${stats.currentStreak > 0 ? 'text-[#FF5232]' : 'text-white/30'}`} />
            Current Streak
          </p>
          <p className="mt-1.5 font-display text-2xl sm:text-3xl font-semibold tabular-nums text-white">
            {stats.currentStreak}
            <span className="ml-1.5 text-xs font-sans font-normal text-white/45">
              {stats.currentStreak === 1 ? 'day' : 'days'}
            </span>
          </p>
          <p className="mt-1 text-xs text-white/40 tabular-nums">
            Best in 30d: {stats.bestStreak} {stats.bestStreak === 1 ? 'day' : 'days'}
          </p>
        </div>

        <div>
          <p className="text-xs text-white/45 inline-flex items-center gap-1.5">
            <CalendarCheck className="w-3.5 h-3.5 text-[#34D399]" />
            On-Time Wake Rate
          </p>
          <p className="mt-1.5 font-display text-2xl sm:text-3xl font-semibold tabular-nums text-[#34D399]">
            {history.length > 0 ? `${stats.onTimeRate}%` : '—'}
          </p>
          <p className="mt-1 text-xs text-white/40 tabular-nums">
            {stats.activeDays30} / 30 active days
          </p>
        </div>

        <div>
          <p className="text-xs text-white/45 inline-flex items-center gap-1.5">
            <Timer className="w-3.5 h-3.5 text-sky-400" />
            Avg Time to Silence
          </p>
          <p className="mt-1.5 font-display text-2xl sm:text-3xl font-semibold tabular-nums text-white">
            {stats.avgDurationSec !== null ? formatDuration(stats.avgDurationSec) : '—'}
          </p>
          <p className="mt-1 text-xs text-white/40 tabular-nums truncate">
            {stats.fastestEntry
              ? `Fastest: ${formatDuration(stats.fastestEntry.durationSec)}`
              : 'No solves recorded yet'}
          </p>
        </div>

        <div>
          <p className="text-xs text-white/45 inline-flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-[#FF5232]" />
            Total Silenced
          </p>
          <p className="mt-1.5 font-display text-2xl sm:text-3xl font-semibold tabular-nums text-white">
            {stats.solvedCount}
          </p>
          <p className="mt-1 text-xs text-white/40 tabular-nums">
            {stats.realAlarmCount} scheduled · {stats.testAlarmCount} tests
          </p>
        </div>
      </section>

      {/* Weekly Report & Streak Freeze Row */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 glass-panel rounded-3xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-semibold text-white">
                Weekly Consistency Report
              </h2>
              <p className="text-xs text-white/50 mt-0.5">
                Last 7 days compared against the previous 7 days.
              </p>
            </div>
            <span className="font-mono text-[11px] text-white/40 tabular-nums">
              {stats.weeklyReport.thisWeekActiveDays}/7 days active
            </span>
          </div>

          <div className="grid grid-cols-3 gap-4 pt-1">
            <div>
              <p className="text-xs text-white/45">Solved</p>
              <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-white">
                {stats.weeklyReport.thisWeekSolved}
              </p>
              <p
                className={`text-xs font-mono mt-0.5 tabular-nums ${
                  stats.weeklyReport.solvedDelta > 0
                    ? 'text-[#34D399]'
                    : stats.weeklyReport.solvedDelta < 0
                    ? 'text-amber-300'
                    : 'text-white/40'
                }`}
              >
                {stats.weeklyReport.solvedDelta > 0 ? '+' : ''}
                {stats.weeklyReport.solvedDelta} vs last wk
              </p>
            </div>

            <div>
              <p className="text-xs text-white/45">Consistency</p>
              <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-[#34D399]">
                {stats.weeklyReport.thisWeekConsistencyPct}%
              </p>
              <p
                className={`text-xs font-mono mt-0.5 tabular-nums ${
                  stats.weeklyReport.consistencyDeltaPct > 0
                    ? 'text-[#34D399]'
                    : stats.weeklyReport.consistencyDeltaPct < 0
                    ? 'text-amber-300'
                    : 'text-white/40'
                }`}
              >
                {stats.weeklyReport.consistencyDeltaPct > 0 ? '+' : ''}
                {stats.weeklyReport.consistencyDeltaPct}% vs last wk
              </p>
            </div>

            <div>
              <p className="text-xs text-white/45">Avg Speed</p>
              <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-white">
                {stats.weeklyReport.thisWeekAvgSec !== null
                  ? formatDuration(stats.weeklyReport.thisWeekAvgSec)
                  : '—'}
              </p>
              <p className="text-xs text-white/40 mt-0.5">to silence</p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 glass-panel rounded-3xl p-5 sm:p-6 flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-semibold text-white inline-flex items-center gap-2">
                <Snowflake className="w-4 h-4 text-sky-400" />
                Streak Freeze
              </h2>
              <p className="text-xs text-white/50 mt-0.5">
                Earn 1 freeze token for every {SOLVES_PER_FREEZE} solved wake-ups (max 3 stored).
              </p>
            </div>
            <span className="font-display text-2xl font-semibold tabular-nums text-sky-300 shrink-0">
              {stats.freezeInfo.available}
            </span>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-white/50 tabular-nums">
              <span>Next freeze progress</span>
              <span className="font-mono text-white/80">
                {stats.freezeInfo.progressToNext} / {SOLVES_PER_FREEZE}
              </span>
            </div>
            <div className="h-2 rounded-full bg-white/[0.08] overflow-hidden">
              <div
                className="h-full rounded-full bg-sky-400 transition-all duration-500"
                style={{
                  width: `${Math.round(
                    (stats.freezeInfo.progressToNext / SOLVES_PER_FREEZE) * 100
                  )}%`,
                }}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {stats.freezeInfo.canFreezeYesterday && (
              <button
                type="button"
                onClick={() => onUseFreeze(stats.freezeInfo.yesterdayKey)}
                className="flex-1 min-h-[36px] px-3 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-sky-200 text-xs font-medium cursor-pointer transition-colors"
              >
                Protect yesterday
              </button>
            )}
            {stats.freezeInfo.canFreezeToday && (
              <button
                type="button"
                onClick={() => onUseFreeze(stats.freezeInfo.todayKey)}
                className="flex-1 min-h-[36px] px-3 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-sky-200 text-xs font-medium cursor-pointer transition-colors"
              >
                Freeze today
              </button>
            )}
            {!stats.freezeInfo.canFreezeYesterday && !stats.freezeInfo.canFreezeToday && (
              <p className="text-[11px] text-white/40">
                {stats.freezeInfo.available === 0
                  ? `Solve ${SOLVES_PER_FREEZE - stats.freezeInfo.progressToNext} more alarm${
                      SOLVES_PER_FREEZE - stats.freezeInfo.progressToNext === 1 ? '' : 's'
                    } to unlock a freeze.`
                  : 'Your recent days are already protected.'}
              </p>
            )}
          </div>
        </div>
      </section>

      {/* LeetCode-style Weekly & Monthly Points Scorecard */}
      <PointsScorecard history={history} now={now.getTime()} />

      {/* Main 30-Day Interactive Weekly Streak Chart */}
      <WeeklyStreakChart
        history={history}
        now={now.getTime()}
        title="Weekly Streak & Consistency Trend"
        subtitle="Switch between weekly buckets and all 30 days to track wake-up consistency and solved problems."
      />

      {/* Two-Column Heatmap & Weekday Breakdown */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* 30-Day Calendar Heatmap */}
        <div className="lg:col-span-7 glass-panel rounded-3xl p-5 sm:p-6 flex flex-col justify-between gap-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="font-display text-lg font-semibold text-white">
                30-Day Consistency Grid
              </h2>
              <p className="text-xs text-white/50 mt-0.5">
                Tap or hover any day to inspect solved count and wake time.
              </p>
            </div>
            <div className="flex items-center gap-1.5 text-[10px] text-white/40 shrink-0">
              <span>Less</span>
              <span className="w-3 h-3 rounded-sm bg-white/[0.06]" />
              <span className="w-3 h-3 rounded-sm bg-[#FF5232]/35" />
              <span className="w-3 h-3 rounded-sm bg-[#FF5232]/65" />
              <span className="w-3 h-3 rounded-sm bg-[#FF5232]" />
              <span>More</span>
            </div>
          </div>

          <div className="grid grid-cols-6 sm:grid-cols-10 gap-2">
            {stats.heatmap.map((day) => {
              const isSelected = selectedDay.key === day.key;
              const intensity =
                day.solved >= 3
                  ? 'bg-[#FF5232] text-white shadow-[0_0_12px_rgba(255,82,50,0.45)]'
                  : day.solved === 2
                  ? 'bg-[#FF5232]/70 text-white'
                  : day.solved === 1
                  ? 'bg-[#FF5232]/38 text-white'
                  : day.frozen
                  ? 'bg-sky-500/25 text-sky-200 ring-1 ring-sky-400/45'
                  : 'bg-white/[0.05] text-white/40 hover:bg-white/[0.09]';
              const overrideRing =
                day.overrides > 0 && day.solved === 0
                  ? 'ring-1 ring-amber-400/60'
                  : '';

              return (
                <button
                  key={day.key}
                  type="button"
                  onClick={() => setSelectedDayKey(day.key)}
                  onMouseEnter={() => setSelectedDayKey(day.key)}
                  aria-label={`${day.fullLabel}: ${day.solved} solved, ${day.overrides} overrides`}
                  className={`aspect-square rounded-lg text-[11px] font-mono tabular-nums flex items-center justify-center transition-all cursor-pointer ${intensity} ${overrideRing} ${
                    isSelected ? 'ring-2 ring-white/85 scale-[1.04]' : ''
                  }`}
                >
                  {day.label}
                </button>
              );
            })}
          </div>

          {/* Selected Day Readout */}
          <div className="pt-4 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-3 text-xs">
            <div>
              <span className="font-semibold text-white">{selectedDay.fullLabel}</span>
              <span className="text-white/40 ml-2">
                {selectedDay.frozen && selectedDay.solved === 0
                  ? 'Protected by Streak Freeze'
                  : selectedDay.solved === 0 && selectedDay.overrides === 0
                  ? 'No alarm completed'
                  : `${selectedDay.solved} solved${
                      selectedDay.overrides > 0
                        ? ` · ${selectedDay.overrides} override${
                            selectedDay.overrides === 1 ? '' : 's'
                          }`
                        : ''
                    }${selectedDay.frozen ? ' · Frozen' : ''}`}
              </span>
            </div>
            {selectedDay.avgSec !== null && (
              <span className="font-mono text-[#34D399] tabular-nums">
                Avg {formatDuration(selectedDay.avgSec)}
              </span>
            )}
          </div>
        </div>

        {/* Weekday Performance Chart */}
        <div className="lg:col-span-5 glass-panel rounded-3xl p-5 sm:p-6 flex flex-col gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-white">
              Weekday Breakdown
            </h2>
            <p className="text-xs text-white/50 mt-0.5">
              Which mornings you solve consistently vs override.
            </p>
          </div>

          <div className="flex-1 min-h-[200px] w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <BarChart
                data={stats.weekdays}
                margin={{ top: 8, right: 4, left: -24, bottom: 0 }}
              >
                <CartesianGrid
                  stroke="rgba(255,255,255,0.06)"
                  strokeDasharray="3 4"
                  vertical={false}
                />
                <XAxis
                  dataKey="day"
                  axisLine={{ stroke: 'rgba(255,255,255,0.08)' }}
                  tickLine={false}
                  tick={{
                    fill: 'rgba(255,255,255,0.5)',
                    fontSize: 11,
                    fontFamily: 'var(--font-mono, monospace)',
                  }}
                />
                <YAxis
                  allowDecimals={false}
                  axisLine={false}
                  tickLine={false}
                  tick={{
                    fill: 'rgba(255,255,255,0.4)',
                    fontSize: 11,
                    fontFamily: 'var(--font-mono, monospace)',
                  }}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(255,255,255,0.04)' }}
                  content={<WeekdayTooltip />}
                />
                <Bar
                  dataKey="solved"
                  stackId="a"
                  fill="#FF5232"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={28}
                />
                <Bar
                  dataKey="overrides"
                  stackId="a"
                  fill="#FBBF24"
                  fillOpacity={0.78}
                  radius={[4, 4, 0, 0]}
                  maxBarSize={28}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="flex items-center gap-4 text-xs text-white/55">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#FF5232]" />
              Solved ({stats.solvedCount})
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-amber-400" />
              Overrides ({stats.overrideCount})
            </span>
          </div>
        </div>
      </section>

      {/* Two-Column Personal Profile & Active Alarm Configuration */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* LeetCode Profile & Solve Insights */}
        <div className="lg:col-span-6 glass-panel rounded-3xl p-5 sm:p-6 space-y-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <User className="w-4 h-4 text-[#FF5232]" />
              <h2 className="font-display text-lg font-semibold text-white">
                LeetCode Profile &amp; Habits
              </h2>
            </div>
            {config.user && (
              <span className="text-xs font-mono text-white/60">
                @{config.user.username}
              </span>
            )}
          </div>

          {config.user ? (
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-4 pb-4 border-b border-white/[0.07]">
                <div>
                  <p className="text-xs text-white/45">Total Solved</p>
                  <p className="mt-1 font-display text-xl font-semibold tabular-nums text-white">
                    {config.user.solved.all.toLocaleString()}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-white/45">Global Rank</p>
                  <p className="mt-1 font-display text-xl font-semibold tabular-nums text-white">
                    {config.user.ranking
                      ? `#${config.user.ranking.toLocaleString()}`
                      : '—'}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-white/45">Queue Done</p>
                  <p className="mt-1 font-display text-xl font-semibold tabular-nums text-white">
                    {stats.queueSolved}/{config.queue.length}
                  </p>
                </div>
              </div>

              {/* Difficulty Breakdown Bars */}
              <div className="space-y-3">
                {[
                  { label: 'Easy', count: config.user.solved.easy, pct: easyPct, color: 'bg-[#34D399]' },
                  { label: 'Medium', count: config.user.solved.medium, pct: medPct, color: 'bg-amber-400' },
                  { label: 'Hard', count: config.user.solved.hard, pct: hardPct, color: 'bg-rose-400' },
                ].map((tier) => (
                  <div key={tier.label} className="space-y-1">
                    <div className="flex items-center justify-between text-xs tabular-nums">
                      <span className="text-white/70">{tier.label}</span>
                      <span className="font-mono text-white/85">
                        {tier.count.toLocaleString()}{' '}
                        <span className="text-white/35">({tier.pct}%)</span>
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-white/[0.07] overflow-hidden">
                      <div
                        className={`h-full rounded-full ${tier.color} transition-all duration-500`}
                        style={{ width: `${tier.pct}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="py-6 text-sm text-white/55 space-y-3">
              <p>Verify your public LeetCode username on the Alarm tab to view your total solved count, global ranking, and difficulty breakdown here.</p>
              <button
                type="button"
                onClick={() => onNavigate('alarm')}
                className="text-xs font-medium text-[#FF5232] hover:underline underline-offset-4 cursor-pointer"
              >
                Verify LeetCode account →
              </button>
            </div>
          )}

          {/* Top Languages from Alarm Disarms */}
          <div className="pt-4 border-t border-white/[0.07]">
            <p className="text-xs text-white/45 mb-2.5 inline-flex items-center gap-1.5">
              <Trophy className="w-3.5 h-3.5 text-amber-300" />
              Languages Used to Silence Alarms
            </p>
            {stats.topLanguages.length > 0 ? (
              <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs font-mono">
                {stats.topLanguages.map(([lang, count]) => (
                  <span key={lang} className="text-white/85">
                    {lang}{' '}
                    <span className="text-white/40">×{count}</span>
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-xs text-white/40">
                Complete your first alarm solve to track languages.
              </p>
            )}
          </div>
        </div>

        {/* Active Alarm & Sync Details */}
        <div className="lg:col-span-6 glass-panel rounded-3xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="w-4 h-4 text-[#34D399]" />
              <h2 className="font-display text-lg font-semibold text-white">
                Active Setup Details
              </h2>
            </div>
            <span
              className={`text-xs font-medium ${
                config.armed ? 'text-[#FF5232]' : 'text-white/45'
              }`}
            >
              {config.armed ? 'Alarm armed' : 'Alarm off'}
            </span>
          </div>

          <dl className="divide-y divide-white/[0.06] text-sm">
            <div className="py-3 flex items-center justify-between gap-4">
              <dt className="text-white/50">Scheduled Time</dt>
              <dd className="font-mono text-white tabular-nums text-right">
                {alarmDisplay.main} {alarmDisplay.period}
                {config.armed && nextAlarmDate && (
                  <span className="block text-[11px] text-white/40">
                    {formatCountdown(nextAlarmDate, now)}
                  </span>
                )}
              </dd>
            </div>
            <div className="py-3 flex items-center justify-between gap-4">
              <dt className="text-white/50">Repeat Days</dt>
              <dd className="text-white/90 text-xs font-mono text-right">
                {config.days.length === 7
                  ? 'Every day'
                  : config.days.length === 0
                  ? 'None selected'
                  : config.days.map((d) => DAY_LABELS[d]).join(' · ')}
              </dd>
            </div>
            <div className="py-3 flex items-center justify-between gap-4">
              <dt className="text-white/50">Mission Mode</dt>
              <dd className="text-white/90 capitalize text-right">
                {config.problemMode} · {config.problemsPerAlarm || 1} problem
                {(config.problemsPerAlarm || 1) === 1 ? '' : 's'}
              </dd>
            </div>
            <div className="py-3 flex items-center justify-between gap-4">
              <dt className="text-white/50">Sound &amp; Volume</dt>
              <dd className="text-white/90 font-mono text-xs tabular-nums text-right">
                {soundLabel} · {Math.round(config.volume * 100)}%
              </dd>
            </div>
            <div className="py-3 flex items-center justify-between gap-4">
              <dt className="text-white/50">Strict Mode</dt>
              <dd className={config.strictMode ? 'text-[#FF5232] text-xs font-medium' : 'text-white/50 text-xs'}>
                {config.strictMode ? 'On (no emergency stop)' : 'Off'}
              </dd>
            </div>
            <div className="py-3 flex items-center justify-between gap-4">
              <dt className="text-white/50 inline-flex items-center gap-1.5">
                <Keyboard className="w-3.5 h-3.5 text-white/40" />
                Focus Extension
              </dt>
              <dd className="text-right">
                <button
                  type="button"
                  onClick={() => onNavigate('extension')}
                  className={`text-xs font-medium hover:underline underline-offset-4 cursor-pointer ${
                    focusStatus?.active
                      ? 'text-[#34D399]'
                      : focusConfig.enabled
                      ? 'text-white/85'
                      : 'text-white/45'
                  }`}
                >
                  {focusStatus?.active
                    ? 'Typing active (muted)'
                    : focusConfig.enabled
                    ? `Enabled · ${Math.round(focusConfig.timeoutSec / 60)}m timeout`
                    : 'Disabled'}
                </button>
              </dd>
            </div>
            <div className="py-3 flex items-center justify-between gap-4">
              <dt className="text-white/50 inline-flex items-center gap-1.5">
                <Cloud className="w-3.5 h-3.5 text-white/40" />
                Cloud Sync
              </dt>
              <dd className="text-xs text-right text-white/85 truncate max-w-[210px]">
                {cloudUserEmail ? cloudUserEmail : 'Local device only'}
              </dd>
            </div>
          </dl>
        </div>
      </section>

      {shareOpen && (
        <ShareStreakModal
          username={config.user?.username || config.username}
          streak={stats.currentStreak}
          bestStreak={stats.bestStreak}
          onTimeRate={stats.onTimeRate}
          totalSolved={stats.solvedCount}
          activeDays30={stats.activeDays30}
          hasData={history.length > 0}
          onClose={() => setShareOpen(false)}
        />
      )}
    </div>
  );
}
