import { useEffect, useMemo, useState } from 'react';
import { ExternalLink, RefreshCw, Search } from 'lucide-react';
import type { DisarmLogEntry, RecentSubmission, VerifiedUser } from '../types.ts';
import { formatDuration, formatRelativeTime } from '../lib/slug.ts';
import { WeeklyStreakChart } from './WeeklyStreakChart.tsx';
import { PointsScorecard } from './PointsScorecard.tsx';

interface SubmissionsViewProps {
  defaultUsername: string;
  history: DisarmLogEntry[];
  onUseProblem: (slug: string, title: string, username: string) => void;
  onClearHistory: () => void;
}

export function SubmissionsView({
  defaultUsername,
  history,
  onUseProblem,
  onClearHistory,
}: SubmissionsViewProps) {
  const [queryUser, setQueryUser] = useState(defaultUsername);
  const [activeUser, setActiveUser] = useState(defaultUsername);
  const [submissions, setSubmissions] = useState<RecentSubmission[]>([]);
  const [solved, setSolved] = useState<VerifiedUser['solved'] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checkedAt, setCheckedAt] = useState<number | null>(null);
  const chartNow = useMemo(
    () => (checkedAt ? checkedAt * 1000 : Date.now()),
    [checkedAt, history.length]
  );

  const fetchSubmissions = async (username: string) => {
    const clean = username.trim();
    if (!clean) {
      setError('Enter a LeetCode username to inspect recent accepted submissions.');
      setSubmissions([]);
      setSolved(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/leetcode/submissions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: clean, limit: 20 }),
      });
      const data = (await res.json()) as {
        error?: string;
        username?: string;
        solved?: VerifiedUser['solved'];
        checkedAt?: number;
        submissions?: RecentSubmission[];
      };
      if (!res.ok) {
        throw new Error(data.error || 'Could not load submissions.');
      }
      setActiveUser(data.username || clean);
      setSolved(data.solved || null);
      setSubmissions(data.submissions || []);
      setCheckedAt(data.checkedAt || Math.floor(Date.now() / 1000));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach LeetCode.');
      setSubmissions([]);
      setSolved(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (defaultUsername.trim()) {
      setQueryUser(defaultUsername);
      void fetchSubmissions(defaultUsername);
    }
  }, [defaultUsername]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void fetchSubmissions(queryUser);
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-6 border-b border-white/[0.08]">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-white">
            Submissions &amp; Alarm Log
          </h1>
          <p className="mt-2 text-sm sm:text-base text-white/60 max-w-2xl">
            Live feed from LeetCode’s <span className="font-mono text-[13px] text-white/85">recentAcSubmissionList</span> query — the exact same endpoint your alarm polls to verify acceptance.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="flex items-center gap-2 w-full md:w-auto">
          <div className="relative flex-1 md:w-64">
            <Search className="w-4 h-4 text-white/40 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={queryUser}
              onChange={(e) => setQueryUser(e.target.value)}
              placeholder="LeetCode username"
              aria-label="LeetCode username"
              className="w-full min-h-[42px] pl-9 pr-3 text-sm bg-black/35 border border-white/[0.1] rounded-xl text-white placeholder:text-white/35 focus:outline-none focus:ring-2 focus:ring-[#FF5232]/35 focus:border-[#FF5232]"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 text-sm font-semibold bg-white hover:bg-white/90 disabled:opacity-60 text-[#0B0E13] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Load
          </button>
        </form>
      </div>

      {solved && (
        <div className="glass-panel rounded-2xl p-5 sm:p-6 grid grid-cols-2 sm:grid-cols-4 gap-6">
          <div>
            <p className="text-xs text-white/50">Account</p>
            <p className="mt-1 font-display text-xl font-semibold text-white truncate">
              @{activeUser}
            </p>
          </div>
          <div>
            <p className="text-xs text-white/50">Total Solved</p>
            <p className="mt-1 font-display text-xl font-semibold tabular-nums text-white">
              {solved.all.toLocaleString()}
            </p>
          </div>
          <div>
            <p className="text-xs text-white/50">Breakdown</p>
            <p className="mt-1.5 text-sm font-mono tabular-nums text-white/80">
              <span className="text-[#34D399]">{solved.easy}E</span>
              <span className="text-white/30 mx-1.5">·</span>
              <span className="text-amber-300">{solved.medium}M</span>
              <span className="text-white/30 mx-1.5">·</span>
              <span className="text-rose-400">{solved.hard}H</span>
            </p>
          </div>
          <div>
            <p className="text-xs text-white/50">Last Checked</p>
            <p className="mt-1.5 text-sm font-mono tabular-nums text-white/85">
              {checkedAt ? new Date(checkedAt * 1000).toLocaleTimeString() : '—'}
            </p>
          </div>
        </div>
      )}

      {/* LeetCode-style Weekly & Monthly Points Scorecard */}
      <PointsScorecard
        history={history}
        now={chartNow}
        submissions={submissions}
        compact
      />

      {/* Interactive 30-Day Streak & Solve Chart with live LeetCode overlay */}
      <WeeklyStreakChart
        history={history}
        now={chartNow}
        submissions={submissions}
        compact
        title="30-Day Wake & Solve Consistency"
        subtitle="Compare alarm-verified wake-ups against your recent accepted LeetCode submissions."
      />

      {/* Recent Accepted Submissions Table */}
      <section>
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-display text-lg font-semibold text-white">
            Recent Accepted on LeetCode
          </h2>
          {activeUser && !error && (
            <span className="text-xs text-white/50 tabular-nums">
              Showing {submissions.length} latest
            </span>
          )}
        </div>

        {error ? (
          <div className="bg-[#FF5232]/10 border border-[#FF5232]/30 rounded-2xl p-6 text-sm text-rose-200">
            {error}
          </div>
        ) : !activeUser ? (
          <div className="glass-panel rounded-2xl p-8 text-center">
            <p className="text-sm text-white/60">
              Enter a public LeetCode username above to inspect recent accepted submissions.
            </p>
          </div>
        ) : loading && submissions.length === 0 ? (
          <div className="glass-panel rounded-2xl divide-y divide-white/[0.06]">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="px-5 py-4 flex items-center justify-between animate-pulse">
                <div className="h-4 w-56 bg-white/10 rounded" />
                <div className="h-4 w-24 bg-white/10 rounded" />
              </div>
            ))}
          </div>
        ) : submissions.length === 0 ? (
          <div className="glass-panel rounded-2xl p-8 text-center text-sm text-white/60">
            No recent public accepted submissions found for @{activeUser}.
          </div>
        ) : (
          <div className="glass-panel rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-white/[0.08] text-xs font-medium text-white/45">
                    <th className="py-3.5 px-5">Problem</th>
                    <th className="py-3.5 px-4">Language</th>
                    <th className="py-3.5 px-4">Accepted</th>
                    <th className="py-3.5 px-5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06] text-sm">
                  {submissions.map((item) => (
                    <tr
                      key={`${item.slug}-${item.timestamp}`}
                      className="hover:bg-white/[0.03] transition-colors"
                    >
                      <td className="py-3.5 px-5">
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-medium text-white hover:text-[#FF5232] inline-flex items-center gap-1.5 transition-colors"
                        >
                          <span>{item.title}</span>
                          <ExternalLink className="w-3.5 h-3.5 text-white/35 shrink-0" />
                        </a>
                        <div className="text-xs font-mono text-white/45 mt-0.5">
                          {item.slug}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 font-mono text-xs text-white/65 whitespace-nowrap">
                        {item.lang || '—'}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-white/70 tabular-nums whitespace-nowrap">
                        <span>{formatRelativeTime(item.timestamp)}</span>
                        <span className="text-white/35 ml-2">
                          {new Date(item.timestamp * 1000).toLocaleDateString()}
                        </span>
                      </td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onUseProblem(item.slug, item.title, activeUser)}
                          className="text-xs font-medium text-white/85 hover:text-[#FF5232] underline underline-offset-4 cursor-pointer transition-colors"
                        >
                          Set as target
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* Local Alarm Disarm Log */}
      <section>
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-display text-lg font-semibold text-white">
            Local Alarm Disarm History
          </h2>
          {history.length > 0 && (
            <button
              type="button"
              onClick={onClearHistory}
              className="text-xs text-white/50 hover:text-white underline underline-offset-4 cursor-pointer transition-colors"
            >
              Clear log
            </button>
          )}
        </div>

        {history.length === 0 ? (
          <div className="glass-panel rounded-2xl p-8 text-center text-sm text-white/60">
            No alarms completed yet. Trigger a 10-second test or wait for your scheduled alarm to record your first solve time here.
          </div>
        ) : (
          <div className="glass-panel rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-white/[0.08] text-xs font-medium text-white/45">
                    <th className="py-3.5 px-5">Problem</th>
                    <th className="py-3.5 px-4">Outcome</th>
                    <th className="py-3.5 px-4">Time to Stop</th>
                    <th className="py-3.5 px-5 text-right">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06] text-sm">
                  {history.map((entry) => (
                    <tr key={entry.id} className="hover:bg-white/[0.03] transition-colors">
                      <td className="py-3.5 px-5">
                        <span className="font-medium text-white">{entry.title}</span>
                        <span className="ml-2 text-xs font-mono text-white/45">
                          {entry.slug}
                        </span>
                        {entry.isTest && (
                          <span className="ml-2 text-xs text-white/45">· Test</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-xs font-medium whitespace-nowrap">
                        {entry.outcome === 'solved' ? (
                          <span className="text-[#34D399]">
                            Accepted{entry.lang ? ` · ${entry.lang}` : ''}
                          </span>
                        ) : entry.outcome === 'offline-unlock' ? (
                          <span className="text-amber-300">Offline unlock</span>
                        ) : (
                          <span className="text-amber-300">Emergency stop</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-xs tabular-nums text-white/85">
                        {formatDuration(entry.durationSec)}
                      </td>
                      <td className="py-3.5 px-5 text-right text-xs text-white/50 tabular-nums whitespace-nowrap">
                        {new Date(entry.endedAt * 1000).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
