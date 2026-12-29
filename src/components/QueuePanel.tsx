import { useState } from 'react';
import { ArrowDown, ArrowUp, Plus, RotateCcw, Trash2 } from 'lucide-react';
import type { QueueItem } from '../types.ts';
import { slugToTitle, toSlug } from '../lib/slug.ts';
import { QUEUE_PRESETS } from '../data/presets.ts';

interface QueuePanelProps {
  queue: QueueItem[];
  requiredCount?: number;
  onChange: (next: QueueItem[]) => void;
}

export function QueuePanel({ queue, requiredCount = 1, onChange }: QueuePanelProps) {
  const [draft, setDraft] = useState('');

  const upcomingSlugs = new Set(
    queue
      .filter((item) => !item.solved)
      .slice(0, Math.max(1, requiredCount))
      .map((item) => item.slug)
  );

  const handleAdd = () => {
    const slug = toSlug(draft);
    if (!slug) return;
    if (queue.some((item) => item.slug === slug)) {
      setDraft('');
      return;
    }
    onChange([...queue, { slug, title: slugToTitle(slug), solved: false }]);
    setDraft('');
  };

  const handleMove = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= queue.length) return;
    const copy = [...queue];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    onChange(copy);
  };

  const handleRemove = (slug: string) => {
    onChange(queue.filter((item) => item.slug !== slug));
  };

  const handleToggleSolved = (slug: string) => {
    onChange(
      queue.map((item) => (item.slug === slug ? { ...item, solved: !item.solved } : item))
    );
  };

  const handleResetProgress = () => {
    onChange(queue.map((item) => ({ ...item, solved: false })));
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-white/50">
        <span>Starter packs:</span>
        <div className="flex flex-wrap items-center gap-2.5">
          {QUEUE_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => onChange(preset.items.map((item) => ({ ...item })))}
              className="text-xs font-medium text-white/80 hover:text-[#FF5232] underline underline-offset-2 cursor-pointer transition-colors"
            >
              {preset.label}
            </button>
          ))}
          {queue.some((q) => q.solved) && (
            <button
              type="button"
              onClick={handleResetProgress}
              className="inline-flex items-center gap-1 text-xs text-white/50 hover:text-white cursor-pointer ml-1"
            >
              <RotateCcw className="w-3 h-3" />
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Add to queue */}
      <div className="flex items-center gap-2">
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleAdd();
            }
          }}
          placeholder="Add problem link or slug (e.g. coin-change)"
          className="flex-1 min-h-[40px] px-3 text-xs bg-black/35 border border-white/[0.1] rounded-lg text-white placeholder:text-white/35 focus:outline-none focus:border-[#FF5232]"
        />
        <button
          type="button"
          onClick={handleAdd}
          aria-label="Add problem to queue"
          className="min-h-[40px] px-3.5 rounded-lg bg-white text-[#0B0D11] hover:bg-white/90 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0 transition-colors"
        >
          <Plus className="w-3.5 h-3.5" />
          Add
        </button>
      </div>

      {/* Queue List */}
      {queue.length === 0 ? (
        <p className="text-xs text-white/45 py-3">
          Your queue is empty. Add a slug above or load a starter pack.
        </p>
      ) : (
        <ul className="border border-white/[0.08] rounded-xl divide-y divide-white/[0.06] max-h-48 overflow-y-auto bg-black/25">
          {queue.map((item, idx) => {
            const isNext = !item.solved && upcomingSlugs.has(item.slug);
            return (
              <li
                key={item.slug}
                className="px-3 py-2.5 flex items-center justify-between gap-2 text-xs hover:bg-white/[0.03] transition-colors"
              >
                <button
                  type="button"
                  onClick={() => handleToggleSolved(item.slug)}
                  className="min-w-0 flex-1 text-left flex items-center gap-2 cursor-pointer"
                >
                  <span className="font-mono text-[11px] text-white/40 tabular-nums w-4 shrink-0">
                    {idx + 1}.
                  </span>
                  <span
                    className={`truncate ${
                      item.solved
                        ? 'line-through text-white/35'
                        : isNext
                        ? 'font-semibold text-white'
                        : 'text-white/70'
                    }`}
                  >
                    {item.title}
                  </span>
                  {isNext && (
                    <span className="text-[11px] font-medium text-[#FF5232] shrink-0">
                      · Next
                    </span>
                  )}
                  {item.solved && (
                    <span className="text-[11px] text-[#34D399] shrink-0">· Done</span>
                  )}
                </button>
                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleMove(idx, -1)}
                    disabled={idx === 0}
                    aria-label={`Move ${item.title} up`}
                    className="p-1 text-white/40 hover:text-white disabled:opacity-25 cursor-pointer"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleMove(idx, 1)}
                    disabled={idx === queue.length - 1}
                    aria-label={`Move ${item.title} down`}
                    className="p-1 text-white/40 hover:text-white disabled:opacity-25 cursor-pointer"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemove(item.slug)}
                    aria-label={`Remove ${item.title}`}
                    className="p-1 text-white/40 hover:text-[#FF5232] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
