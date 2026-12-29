import { memo, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Award, Target } from 'lucide-react';
import type { DisarmLogEntry, RecentSubmission } from '../types.ts';
import {
  POINTS_BY_DIFFICULTY,
  computePointsSummary,
  type PointsChartBucket,
} from '../lib/points.ts';

interface PointsScorecardProps {
  history: DisarmLogEntry[];
  now: number;
  submissions?: RecentSubmission[];
  compact?: boolean;
}

type WindowMode = 'week' | 'month';

const WEEK_GOALS = [50, 100, 200, 350];
const MONTH_GOALS = [200, 400, 800, 1400];

const GOAL_STORAGE_KEY = 'leetalarm_points_goal_v1';

function loadGoals(): { week: number; month: number } {
  try {
    const raw = window.localStorage.getItem(GOAL_STORAGE_KEY);
    if (!raw) return { week: 100, month: 400 };
    const parsed = JSON.parse(raw) as { week?: number; month?: number };
    return {
      week: typeof parsed.week === 'number' && parsed.week > 0 ? parsed.week : 100,
      month: typeof parsed.month === 'number' && parsed.month > 0 ? parsed.month : 400,
    };
  } catch {
    return { week: 100, month: 400 };
  }
}

interface PointsTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: PointsChartBucket }>;
}

function PointsTooltip({ active, payload }: PointsTooltipProps) {
  if (!active || !payload || !payload[0]?.payload) return null;
  const row = payload[0].payload;

  return (
    <div className="bg-[#0B0E13]/95 border border-white/[0.12] backdrop-blur-xl rounded-xl px-3.5 py-2.5 shadow-[0_14px_34px_rgba(0,0,0,0.55)] min-w-[175px]">
      <p className="text-xs font-semibold text-white">{row.fullLabel}</p>
      <div className="mt-1.5 space-y-1 text-xs tabular-nums">
        <div className="flex items-center justify-between gap-4">
          <span className="text-white/60">Points earned</span>
          <span className="font-mono font-semibold text-[#FF5232]">{row.points} pts</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-white/60">Solved</span>
          <span className="font-mono text-white/90">
            {row.count} {row.count === 1 ? 'question' : 'questions'}
          </span>
        </div>
        {row.count > 0 && (
          <div className="pt-1 border-t border-white/[0.08] font-mono text-[11px] flex items-center justify-between gap-2">
            <span className="text-[#34D399]">{row.easy}E</span>
            <span className="text-amber-300">{row.medium}M</span>
            <span className="text-rose-400">{row.hard}H</span>
          </div>
        )}
      </div>
    </div>
  );
}

export const PointsScorecard = memo(function PointsScorecard({
  history,
  now,
  submissions,
  compact = false,
}: PointsScorecardProps) {
  const [windowMode, setWindowMode] = useState<WindowMode>('week');
  const [includeLeetCode, setIncludeLeetCode] = useState(true);
  const [goals, setGoals] = useState(loadGoals);

  const hasSubmissions = Boolean(submissions && submissions.length > 0);
  const dayAnchor = useMemo(() => {
    const d = new Date(now);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  }, [now]);

  const summary = useMemo(
    () =>
      computePointsSummary({
        history,
        now: new Date(dayAnchor),
        submissions,
        includeLeetCode: hasSubmissions && includeLeetCode,
      }),
    [history, dayAnchor, submissions, hasSubmissions, includeLeetCode]
  );

  const activeTotals = windowMode === 'week' ? summary.week : summary.month;
  const activeDelta =
    windowMode === 'week' ? summary.weekDeltaPoints : summary.monthDeltaPoints;
  const activeGoal = windowMode === 'week' ? goals.week : goals.month;
  const goalOptions = windowMode === 'week' ? WEEK_GOALS : MONTH_GOALS;
  const goalPct = Math.min(100, Math.round((activeTotals.points / activeGoal) * 100));
  const chartData = windowMode === 'week' ? summary.weekBuckets : summary.monthBuckets;

  const setGoalValue = (val: number) => {
    const next = { ...goals, [windowMode]: val };
    setGoals(next);
    try {
      window.localStorage.setItem(GOAL_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  };

  return (
    <section className="glass-panel rounded-3xl p-5 sm:p-6 space-y-5">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Award className="w-4 h-4 text-amber-300 shrink-0" />
            <h2 className="font-display text-lg sm:text-xl font-semibold tracking-tight text-white">
              Weekly &amp; Monthly Points
            </h2>
          </div>
          <p className="mt-1 text-xs sm:text-sm text-white/55">
            LeetCode-style scoring across your solved questions — Easy {POINTS_BY_DIFFICULTY.Easy} pts · Medium {POINTS_BY_DIFFICULTY.Medium} pts · Hard {POINTS_BY_DIFFICULTY.Hard} pts.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start shrink-0">
          <div className="inline-flex items-center p-1 bg-black/35 border border-white/[0.08] rounded-xl">
            <button
              type="button"
              onClick={() => setWindowMode('week')}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                windowMode === 'week'
                  ? 'bg-white text-[#0B0E13]'
                  : 'text-white/60 hover:text-white'
              }`}
            >
              This Week
            </button>
            <button
              type="button"
              onClick={() => setWindowMode('month')}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                windowMode === 'month'
                  ? 'bg-white text-[#0B0E13]'
                  : 'text-white/60 hover:text-white'
              }`}
            >
              30 Days
            </button>
          </div>
        </div>
      </div>

      {/* Hero Points & Goal Progress */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pb-5 border-b border-white/[0.07] items-end">
        <div className="lg:col-span-5">
          <p className="text-xs text-white/45">
            {windowMode === 'week' ? 'Points (Last 7 days)' : 'Points (Last 30 days)'}
          </p>
          <div className="mt-1 flex items-baseline gap-2.5 flex-wrap">
            <span className="font-display text-4xl sm:text-5xl font-semibold tabular-nums tracking-tight text-white">
              {activeTotals.points.toLocaleString()}
            </span>
            <span className="font-mono text-sm font-semibold text-[#FF5232]">pts</span>
            <span className={`text-xs font-medium ${summary.tier.color}`}>
              · {summary.tier.name} tier
            </span>
          </div>
          <p className="mt-1.5 text-xs text-white/55 tabular-nums">
            <span className="font-semibold text-white/90">{activeTotals.count}</span>{' '}
            {activeTotals.count === 1 ? 'question' : 'questions'} solved
            <span className="mx-1.5 text-white/25">·</span>
            <span
              className={
                activeDelta > 0
                  ? 'text-[#34D399]'
                  : activeDelta < 0
                  ? 'text-amber-300'
                  : 'text-white/40'
              }
            >
              {activeDelta > 0 ? '+' : ''}
              {activeDelta} pts vs prev {windowMode === 'week' ? 'week' : '30d'}
            </span>
          </p>
        </div>

        {/* Target Goal Bar */}
        <div className="lg:col-span-7 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 text-white/65">
              <Target className="w-3.5 h-3.5 text-[#34D399]" />
              {windowMode === 'week' ? 'Weekly' : 'Monthly'} target:{' '}
              <span className="font-mono font-semibold text-white tabular-nums">
                {activeTotals.points} / {activeGoal} pts
              </span>
              <span className="text-white/40 font-mono tabular-nums">({goalPct}%)</span>
            </span>

            <div className="flex items-center gap-1">
              {goalOptions.map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setGoalValue(g)}
                  className={`px-2 py-0.5 text-[10px] font-mono rounded-md transition-colors cursor-pointer ${
                    activeGoal === g
                      ? 'bg-white text-[#0B0E13] font-semibold'
                      : 'bg-white/[0.05] text-white/50 hover:text-white'
                  }`}
                >
                  {g}
                </button>
              ))}
            </div>
          </div>

          <div className="h-2.5 rounded-full bg-white/[0.08] overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#FF5232] via-[#FF7A4D] to-[#34D399] transition-all duration-500"
              style={{ width: `${goalPct}%` }}
            />
          </div>

          {/* Difficulty Breakdown Row */}
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs tabular-nums pt-0.5">
            <div className="flex flex-wrap items-center gap-4">
              <span>
                <span className="text-[#34D399] font-medium">Easy</span>{' '}
                <span className="font-mono text-white/85">
                  {activeTotals.easyCount} ({activeTotals.easyPoints} pts)
                </span>
              </span>
              <span>
                <span className="text-amber-300 font-medium">Medium</span>{' '}
                <span className="font-mono text-white/85">
                  {activeTotals.mediumCount} ({activeTotals.mediumPoints} pts)
                </span>
              </span>
              <span>
                <span className="text-rose-400 font-medium">Hard</span>{' '}
                <span className="font-mono text-white/85">
                  {activeTotals.hardCount} ({activeTotals.hardPoints} pts)
                </span>
              </span>
            </div>

            {hasSubmissions && (
              <button
                type="button"
                onClick={() => setIncludeLeetCode((v) => !v)}
                className={`text-[11px] font-medium transition-colors cursor-pointer ${
                  includeLeetCode ? 'text-sky-300' : 'text-white/40 hover:text-white/75'
                }`}
              >
                {includeLeetCode ? 'Includes LeetCode AC' : 'Include LeetCode AC'}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Points Bar Chart */}
      <div className={`w-full min-w-0 ${compact ? 'h-[190px]' : 'h-[215px]'}`}>
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <BarChart
            data={chartData}
            margin={{ top: 8, right: 6, left: -18, bottom: 0 }}
          >
            <defs>
              <linearGradient id="pointsBarGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#FF7A4D" stopOpacity={0.95} />
                <stop offset="100%" stopColor="#FF5232" stopOpacity={0.65} />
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
                fill: 'rgba(255,255,255,0.48)',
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
              content={<PointsTooltip />}
            />
            <Bar
              dataKey="points"
              fill="url(#pointsBarGrad)"
              radius={[6, 6, 0, 0]}
              maxBarSize={windowMode === 'week' ? 38 : 48}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* Tier Progress Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-white/40 pt-1 border-t border-white/[0.06]">
        <span>
          {summary.tier.nextMonthly !== null
            ? `${Math.max(0, summary.tier.nextMonthly - summary.month.points)} pts to next tier (${
                summary.month.points
              }/${summary.tier.nextMonthly} monthly)`
            : 'Top tier reached — Guardian status'}
        </span>
        <span className="font-mono tabular-nums">
          Week: {summary.week.count} Q · Month: {summary.month.count} Q
        </span>
      </div>
    </section>
  );
});
