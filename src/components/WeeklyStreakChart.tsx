import { memo, useMemo, useState } from 'react';
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Flame, TrendingUp } from 'lucide-react';
import type { DisarmLogEntry, RecentSubmission } from '../types.ts';

interface WeeklyStreakChartProps {
  history: DisarmLogEntry[];
  now: number;
  submissions?: RecentSubmission[];
  compact?: boolean;
  title?: string;
  subtitle?: string;
}

type Granularity = 'weekly' | 'daily';

interface ChartRow {
  key: string;
  label: string;
  solved: number;
  overrides: number;
  leetcode: number;
  consistencyPct: number;
  // Daily fields
  fullDate?: string;
  // Weekly fields
  rangeLabel?: string;
  activeDays?: number;
  totalDays?: number;
}

function getLocalDayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatShortDate(date: Date): string {
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function formatFullDate(date: Date): string {
  return date.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

interface CustomTooltipPayloadItem {
  dataKey?: string;
  name?: string;
  value?: number;
  color?: string;
  payload?: ChartRow;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: CustomTooltipPayloadItem[];
  granularity: Granularity;
  showLeetCode: boolean;
}

function StreakTooltip({
  active,
  payload,
  granularity,
  showLeetCode,
}: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0 || !payload[0]?.payload) {
    return null;
  }

  const row = payload[0].payload;
  const isWeekly = granularity === 'weekly';

  return (
    <div className="bg-[#0B0E13]/95 border border-white/[0.12] backdrop-blur-xl rounded-xl px-3.5 py-2.5 shadow-[0_14px_34px_rgba(0,0,0,0.55)] min-w-[180px]">
      <p className="text-xs font-semibold text-white">
        {isWeekly ? `${row.label} · ${row.rangeLabel}` : row.fullDate}
      </p>
      <div className="mt-2 space-y-1 text-xs tabular-nums">
        <div className="flex items-center justify-between gap-4">
          <span className="inline-flex items-center gap-1.5 text-white/65">
            <span className="w-2 h-2 rounded-full bg-[#FF5232]" />
            Alarms solved
          </span>
          <span className="font-mono font-semibold text-white">{row.solved}</span>
        </div>

        <div className="flex items-center justify-between gap-4">
          <span className="inline-flex items-center gap-1.5 text-white/65">
            <span className="w-2 h-2 rounded-full bg-[#34D399]" />
            {isWeekly ? 'Wake consistency' : '7d consistency'}
          </span>
          <span className="font-mono font-semibold text-[#34D399]">
            {row.consistencyPct}%
          </span>
        </div>

        {isWeekly && (
          <div className="flex items-center justify-between gap-4">
            <span className="text-white/50">Active wake days</span>
            <span className="font-mono text-white/85">
              {row.activeDays}/{row.totalDays}
            </span>
          </div>
        )}

        {row.overrides > 0 && (
          <div className="flex items-center justify-between gap-4">
            <span className="inline-flex items-center gap-1.5 text-white/65">
              <span className="w-2 h-2 rounded-full bg-amber-400" />
              Overrides
            </span>
            <span className="font-mono text-amber-300">{row.overrides}</span>
          </div>
        )}

        {showLeetCode && (
          <div className="flex items-center justify-between gap-4 pt-1 border-t border-white/[0.08]">
            <span className="inline-flex items-center gap-1.5 text-white/65">
              <span className="w-2 h-2 rounded-full bg-sky-400" />
              LeetCode AC
            </span>
            <span className="font-mono text-sky-300">{row.leetcode}</span>
          </div>
        )}
      </div>
    </div>
  );
}

export const WeeklyStreakChart = memo(function WeeklyStreakChart({
  history,
  now,
  submissions,
  compact = false,
  title = '30-Day Streak & Wake Consistency',
  subtitle = 'Weekly wake-up rhythm and alarm-verified LeetCode solves over the last 30 days.',
}: WeeklyStreakChartProps) {
  const [granularity, setGranularity] = useState<Granularity>('weekly');
  const [showConsistency, setShowConsistency] = useState(true);
  const [showOverrides, setShowOverrides] = useState(true);
  const hasLeetCodeProp = Boolean(submissions && submissions.length > 0);
  const [showLeetCode, setShowLeetCode] = useState(true);

  const dayAnchor = useMemo(() => {
    const d = new Date(now);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  }, [now]);

  const {
    dailyData,
    weeklyData,
    currentStreak,
    bestStreak,
    activeDaysCount,
    totalSolved30d,
    totalOverrides30d,
    totalLeetCode30d,
    consistencyRate,
    hasAnyAlarmData,
  } = useMemo(() => {
    const byDaySolved = new Map<string, number>();
    const byDayOverride = new Map<string, number>();
    const byDayLeetCode = new Map<string, number>();

    for (const entry of history) {
      const key = getLocalDayKey(new Date(entry.endedAt * 1000));
      if (entry.outcome === 'solved') {
        byDaySolved.set(key, (byDaySolved.get(key) || 0) + 1);
      } else {
        byDayOverride.set(key, (byDayOverride.get(key) || 0) + 1);
      }
    }

    if (submissions) {
      for (const sub of submissions) {
        const key = getLocalDayKey(new Date(sub.timestamp * 1000));
        byDayLeetCode.set(key, (byDayLeetCode.get(key) || 0) + 1);
      }
    }

    const rawDays: {
      date: Date;
      key: string;
      solved: number;
      overrides: number;
      leetcode: number;
    }[] = [];

    for (let i = 29; i >= 0; i--) {
      const d = new Date(dayAnchor);
      d.setDate(d.getDate() - i);
      const key = getLocalDayKey(d);
      rawDays.push({
        date: d,
        key,
        solved: byDaySolved.get(key) || 0,
        overrides: byDayOverride.get(key) || 0,
        leetcode: byDayLeetCode.get(key) || 0,
      });
    }

    // Build daily buckets with rolling 7-day wake-up consistency %
    const daily: ChartRow[] = rawDays.map((day, idx) => {
      const startIdx = Math.max(0, idx - 6);
      const windowSlice = rawDays.slice(startIdx, idx + 1);
      const activeInWindow = windowSlice.filter((w) => w.solved > 0).length;
      const consistencyPct = Math.round((activeInWindow / windowSlice.length) * 100);

      return {
        key: day.key,
        label: formatShortDate(day.date),
        fullDate: formatFullDate(day.date),
        solved: day.solved,
        overrides: day.overrides,
        leetcode: day.leetcode,
        consistencyPct,
      };
    });

    // Trailing 7-day chunks from today backwards so "This wk" always covers the last 7 days
    const weekly: ChartRow[] = [];
    let end = rawDays.length;
    const chunks: typeof rawDays[] = [];
    while (end > 0) {
      const start = Math.max(0, end - 7);
      chunks.unshift(rawDays.slice(start, end));
      end = start;
    }

    chunks.forEach((chunk, idx) => {
      const isLatest = idx === chunks.length - 1;
      const solved = chunk.reduce((acc, d) => acc + d.solved, 0);
      const overrides = chunk.reduce((acc, d) => acc + d.overrides, 0);
      const leetcode = chunk.reduce((acc, d) => acc + d.leetcode, 0);
      const activeDays = chunk.filter((d) => d.solved > 0).length;
      const totalDays = chunk.length;
      const firstDate = chunk[0].date;
      const lastDate = chunk[chunk.length - 1].date;
      const rangeLabel =
        totalDays === 1
          ? formatShortDate(firstDate)
          : `${formatShortDate(firstDate)} – ${formatShortDate(lastDate)}`;

      weekly.push({
        key: `wk-${idx}`,
        label: isLatest ? 'This wk' : `${chunks.length - 1 - idx}w ago`,
        rangeLabel,
        solved,
        overrides,
        leetcode,
        activeDays,
        totalDays,
        consistencyPct: Math.round((activeDays / totalDays) * 100),
      });
    });

    // Current streak (consecutive days ending today, or yesterday if today not yet solved)
    let streak = 0;
    const todaySolved = byDaySolved.get(rawDays[rawDays.length - 1].key) || 0;
    const cursor = new Date(dayAnchor);
    if (todaySolved === 0) {
      cursor.setDate(cursor.getDate() - 1);
    }
    while (true) {
      const key = getLocalDayKey(cursor);
      if ((byDaySolved.get(key) || 0) > 0) {
        streak += 1;
        cursor.setDate(cursor.getDate() - 1);
      } else {
        break;
      }
    }

    // Best streak within last 30 days
    let best = 0;
    let run = 0;
    for (const day of rawDays) {
      if (day.solved > 0) {
        run += 1;
        if (run > best) best = run;
      } else {
        run = 0;
      }
    }

    const activeCount = rawDays.filter((d) => d.solved > 0).length;
    const solved30 = rawDays.reduce((acc, d) => acc + d.solved, 0);
    const overrides30 = rawDays.reduce((acc, d) => acc + d.overrides, 0);
    const leetcode30 = rawDays.reduce((acc, d) => acc + d.leetcode, 0);
    const totalEvents = solved30 + overrides30;
    const rate =
      totalEvents > 0
        ? Math.round((solved30 / totalEvents) * 100)
        : Math.round((activeCount / 30) * 100);

    return {
      dailyData: daily,
      weeklyData: weekly,
      currentStreak: streak,
      bestStreak: best,
      activeDaysCount: activeCount,
      totalSolved30d: solved30,
      totalOverrides30d: overrides30,
      totalLeetCode30d: leetcode30,
      consistencyRate: rate,
      hasAnyAlarmData: totalEvents > 0,
    };
  }, [history, submissions, dayAnchor]);

  const effectiveShowLeetCode = showLeetCode && hasLeetCodeProp;
  const chartData = granularity === 'weekly' ? weeklyData : dailyData;
  const showEmptyNotice = !hasAnyAlarmData && !(effectiveShowLeetCode && totalLeetCode30d > 0);

  return (
    <section className="glass-panel rounded-3xl p-5 sm:p-6 space-y-5">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-[#FF5232] shrink-0" />
            <h2 className="font-display text-lg sm:text-xl font-semibold tracking-tight text-white">
              {title}
            </h2>
          </div>
          <p className="mt-1 text-xs sm:text-sm text-white/55">{subtitle}</p>
        </div>

        {/* Granularity Switch */}
        <div className="inline-flex items-center p-1 bg-black/35 border border-white/[0.08] rounded-xl self-start shrink-0">
          <button
            type="button"
            onClick={() => setGranularity('weekly')}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              granularity === 'weekly'
                ? 'bg-white text-[#0B0E13]'
                : 'text-white/60 hover:text-white'
            }`}
          >
            Weekly
          </button>
          <button
            type="button"
            onClick={() => setGranularity('daily')}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              granularity === 'daily'
                ? 'bg-white text-[#0B0E13]'
                : 'text-white/60 hover:text-white'
            }`}
          >
            30 Days
          </button>
        </div>
      </div>

      {/* KPI Metrics Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pb-5 border-b border-white/[0.07]">
        <div>
          <p className="text-xs text-white/45">Current Streak</p>
          <p className="mt-1 font-display text-xl sm:text-2xl font-semibold tabular-nums text-white inline-flex items-center gap-1.5">
            <Flame
              className={`w-4 h-4 ${
                currentStreak > 0 ? 'text-[#FF5232]' : 'text-white/25'
              }`}
            />
            {currentStreak}
            <span className="text-xs font-sans font-normal text-white/45">
              {currentStreak === 1 ? 'day' : 'days'}
            </span>
          </p>
        </div>

        <div>
          <p className="text-xs text-white/45">Best (30d)</p>
          <p className="mt-1 font-display text-xl sm:text-2xl font-semibold tabular-nums text-white">
            {bestStreak}
            <span className="ml-1 text-xs font-sans font-normal text-white/45">
              {bestStreak === 1 ? 'day' : 'days'}
            </span>
          </p>
        </div>

        <div>
          <p className="text-xs text-white/45">
            {hasAnyAlarmData ? 'On-Time Rate' : 'Active Days'}
          </p>
          <p className="mt-1 font-display text-xl sm:text-2xl font-semibold tabular-nums text-[#34D399]">
            {hasAnyAlarmData ? `${consistencyRate}%` : `${activeDaysCount}/30`}
          </p>
        </div>

        <div>
          <p className="text-xs text-white/45">Solved (30d)</p>
          <p className="mt-1 font-display text-xl sm:text-2xl font-semibold tabular-nums text-white">
            {totalSolved30d}
            {effectiveShowLeetCode && totalLeetCode30d > 0 && (
              <span className="ml-2 text-xs font-mono font-normal text-sky-400">
                · {totalLeetCode30d} LC
              </span>
            )}
          </p>
        </div>
      </div>

      {/* Interactive Recharts Canvas */}
      <div className="relative">
        <div className={`w-full min-w-0 ${compact ? 'h-[220px]' : 'h-[245px] sm:h-[265px]'}`}>
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <ComposedChart
              data={chartData}
              margin={{ top: 10, right: 4, left: -18, bottom: 0 }}
            >
              <defs>
                <linearGradient id="consistencyAreaGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#34D399" stopOpacity={0.28} />
                  <stop offset="100%" stopColor="#34D399" stopOpacity={0.01} />
                </linearGradient>
                <linearGradient id="solvedBarGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#FF6B4A" stopOpacity={0.95} />
                  <stop offset="100%" stopColor="#FF5232" stopOpacity={0.7} />
                </linearGradient>
              </defs>

              <CartesianGrid
                stroke="rgba(255,255,255,0.06)"
                strokeDasharray="3 4"
                vertical={false}
              />

              <XAxis
                dataKey="label"
                axisLine={{ stroke: 'rgba(255,255,255,0.08)' }}
                tickLine={false}
                tick={{
                  fill: 'rgba(255,255,255,0.45)',
                  fontSize: 11,
                  fontFamily: 'var(--font-mono, monospace)',
                }}
                interval={granularity === 'daily' ? 4 : 0}
                dy={6}
              />

              <YAxis
                yAxisId="left"
                allowDecimals={false}
                axisLine={false}
                tickLine={false}
                tick={{
                  fill: 'rgba(255,255,255,0.4)',
                  fontSize: 11,
                  fontFamily: 'var(--font-mono, monospace)',
                }}
              />

              {showConsistency && (
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  domain={[0, 100]}
                  ticks={[0, 50, 100]}
                  tickFormatter={(v: number) => `${v}%`}
                  axisLine={false}
                  tickLine={false}
                  tick={{
                    fill: 'rgba(52,211,153,0.65)',
                    fontSize: 10,
                    fontFamily: 'var(--font-mono, monospace)',
                  }}
                  width={36}
                />
              )}

              <Tooltip
                cursor={{ fill: 'rgba(255,255,255,0.04)' }}
                content={
                  <StreakTooltip
                    granularity={granularity}
                    showLeetCode={effectiveShowLeetCode}
                  />
                }
              />

              <Bar
                yAxisId="left"
                dataKey="solved"
                name="Alarms solved"
                fill="url(#solvedBarGrad)"
                radius={[6, 6, 0, 0]}
                maxBarSize={granularity === 'weekly' ? 44 : 16}
                isAnimationActive={true}
              />

              {showOverrides && totalOverrides30d > 0 && (
                <Bar
                  yAxisId="left"
                  dataKey="overrides"
                  name="Overrides"
                  fill="#FBBF24"
                  fillOpacity={0.78}
                  radius={[6, 6, 0, 0]}
                  maxBarSize={granularity === 'weekly' ? 32 : 12}
                  isAnimationActive={true}
                />
              )}

              {effectiveShowLeetCode && (
                <Bar
                  yAxisId="left"
                  dataKey="leetcode"
                  name="LeetCode AC"
                  fill="#38BDF8"
                  fillOpacity={0.62}
                  radius={[6, 6, 0, 0]}
                  maxBarSize={granularity === 'weekly' ? 32 : 12}
                  isAnimationActive={true}
                />
              )}

              {showConsistency && (
                <Area
                  yAxisId="right"
                  type="monotone"
                  dataKey="consistencyPct"
                  name="Consistency %"
                  stroke="#34D399"
                  strokeWidth={2}
                  fill="url(#consistencyAreaGrad)"
                  dot={
                    granularity === 'weekly'
                      ? { r: 3.5, fill: '#0B0E13', stroke: '#34D399', strokeWidth: 2 }
                      : false
                  }
                  activeDot={{ r: 5, fill: '#34D399', stroke: '#0B0E13', strokeWidth: 2 }}
                  isAnimationActive={true}
                />
              )}
            </ComposedChart>
          </ResponsiveContainer>
        </div>

        {showEmptyNotice && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center px-4">
            <p className="text-center text-xs sm:text-sm text-white/55 bg-[#0B0E13]/85 border border-white/[0.08] backdrop-blur-md rounded-xl px-4 py-2.5 max-w-sm">
              No wake-ups logged yet in the last 30 days. Trigger a 10-second test alarm to chart your first solve.
            </p>
          </div>
        )}
      </div>

      {/* Interactive Series Toggles */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5 text-white/75">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#FF5232]" />
            Alarms solved
          </span>

          <button
            type="button"
            onClick={() => setShowConsistency((v) => !v)}
            className={`inline-flex items-center gap-1.5 transition-opacity cursor-pointer ${
              showConsistency ? 'text-white/75 opacity-100' : 'text-white/40 opacity-50 line-through'
            }`}
          >
            <span className="w-2.5 h-0.5 rounded-full bg-[#34D399]" />
            {granularity === 'weekly' ? 'Consistency %' : '7d consistency %'}
          </button>

          {totalOverrides30d > 0 && (
            <button
              type="button"
              onClick={() => setShowOverrides((v) => !v)}
              className={`inline-flex items-center gap-1.5 transition-opacity cursor-pointer ${
                showOverrides ? 'text-white/75 opacity-100' : 'text-white/40 opacity-50 line-through'
              }`}
            >
              <span className="w-2.5 h-2.5 rounded-sm bg-amber-400" />
              Overrides ({totalOverrides30d})
            </button>
          )}

          {hasLeetCodeProp && (
            <button
              type="button"
              onClick={() => setShowLeetCode((v) => !v)}
              className={`inline-flex items-center gap-1.5 transition-opacity cursor-pointer ${
                showLeetCode ? 'text-white/75 opacity-100' : 'text-white/40 opacity-50 line-through'
              }`}
            >
              <span className="w-2.5 h-2.5 rounded-sm bg-sky-400" />
              LeetCode AC ({totalLeetCode30d})
            </button>
          )}
        </div>

        <span className="font-mono text-[11px] text-white/35 tabular-nums">
          {activeDaysCount} / 30 active days
        </span>
      </div>
    </section>
  );
});
