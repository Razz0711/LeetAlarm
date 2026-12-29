import { useMemo, useState } from 'react';
import { Plus, Shuffle, Sparkles, X } from 'lucide-react';
import {
  CURATED_PROBLEMS,
  PROBLEM_TOPICS,
  type CuratedProblem,
} from '../data/problemBank.ts';

interface SmartProblemPickerProps {
  onSelectProblem: (problem: CuratedProblem) => void;
  onAddToQueue: (problem: CuratedProblem) => void;
  onClose: () => void;
}

const DIFFICULTIES = ['Any', 'Easy', 'Medium', 'Hard'] as const;

export function SmartProblemPicker({
  onSelectProblem,
  onAddToQueue,
  onClose,
}: SmartProblemPickerProps) {
  const [difficulty, setDifficulty] = useState<(typeof DIFFICULTIES)[number]>('Any');
  const [topic, setTopic] = useState<string>('All topics');

  const matches = useMemo(() => {
    return CURATED_PROBLEMS.filter((p) => {
      const diffOk = difficulty === 'Any' || p.difficulty === difficulty;
      const topicOk = topic === 'All topics' || p.topic === topic;
      return diffOk && topicOk;
    });
  }, [difficulty, topic]);

  const handleRandomPick = () => {
    if (matches.length === 0) return;
    const choice = matches[Math.floor(Math.random() * matches.length)];
    onSelectProblem(choice);
  };

  return (
    <div className="rounded-2xl bg-black/40 border border-white/[0.1] p-4 space-y-3.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-white">
          <Sparkles className="w-3.5 h-3.5 text-[#FF5232]" />
          Smart Problem Picker
          <span className="font-mono font-normal text-white/40">
            ({matches.length})
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close smart problem picker"
          className="p-1 rounded-lg text-white/45 hover:text-white hover:bg-white/[0.06] cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="grid grid-cols-4 gap-1 p-0.5 bg-white/[0.05] border border-white/[0.08] rounded-xl flex-1">
          {DIFFICULTIES.map((diff) => {
            const active = difficulty === diff;
            return (
              <button
                key={diff}
                type="button"
                onClick={() => setDifficulty(diff)}
                className={`min-h-[30px] text-[11px] font-medium rounded-lg transition-colors cursor-pointer ${
                  active
                    ? 'bg-white text-[#0B0E13]'
                    : 'text-white/55 hover:text-white'
                }`}
              >
                {diff}
              </button>
            );
          })}
        </div>

        <select
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          aria-label="Filter by topic"
          className="min-h-[34px] px-2.5 text-xs bg-[#10141B] border border-white/[0.1] rounded-xl text-white focus:outline-none focus:border-[#FF5232]"
        >
          <option value="All topics">All topics</option>
          {PROBLEM_TOPICS.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={handleRandomPick}
          disabled={matches.length === 0}
          className="inline-flex items-center justify-center gap-1.5 min-h-[34px] px-3 rounded-xl bg-[#FF5232] hover:bg-[#FF6447] disabled:opacity-40 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Shuffle className="w-3.5 h-3.5" />
          Surprise me
        </button>
      </div>

      {/* Matching Problem List */}
      <ul className="max-h-52 overflow-y-auto divide-y divide-white/[0.06] border border-white/[0.07] rounded-xl bg-black/25">
        {matches.length === 0 ? (
          <li className="px-3.5 py-4 text-xs text-white/45 text-center">
            No problems match this combination. Try switching difficulty or topic.
          </li>
        ) : (
          matches.map((prob) => (
            <li
              key={prob.slug}
              className="px-3 py-2 flex items-center justify-between gap-2 hover:bg-white/[0.04] transition-colors"
            >
              <button
                type="button"
                onClick={() => onSelectProblem(prob)}
                className="min-w-0 flex-1 text-left cursor-pointer"
              >
                <p className="text-xs font-medium text-white truncate">
                  {prob.title}
                </p>
                <p className="text-[11px] text-white/45 mt-0.5">
                  <span
                    className={
                      prob.difficulty === 'Easy'
                        ? 'text-[#34D399]'
                        : prob.difficulty === 'Medium'
                        ? 'text-amber-300'
                        : 'text-rose-400'
                    }
                  >
                    {prob.difficulty}
                  </span>
                  <span className="mx-1.5 text-white/25">·</span>
                  <span>{prob.topic}</span>
                </p>
              </button>
              <button
                type="button"
                onClick={() => onAddToQueue(prob)}
                title="Add to queue"
                className="inline-flex items-center gap-1 min-h-[28px] px-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-[11px] text-white/80 cursor-pointer shrink-0"
              >
                <Plus className="w-3 h-3" />
                Queue
              </button>
            </li>
          ))
        )}
      </ul>
    </div>
  );
}
