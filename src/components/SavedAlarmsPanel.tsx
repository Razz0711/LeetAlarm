import { useState } from 'react';
import { CalendarClock, Plus, Trash2 } from 'lucide-react';
import type { SavedAlarm } from '../types.ts';
import { DAY_LABELS, formatTime12h } from '../lib/slug.ts';

interface SavedAlarmsPanelProps {
  alarms: SavedAlarm[];
  onSaveCurrent: (label: string) => void;
  onToggleAlarm: (id: string) => void;
  onLoadAlarm: (alarm: SavedAlarm) => void;
  onDeleteAlarm: (id: string) => void;
}

export function SavedAlarmsPanel({
  alarms,
  onSaveCurrent,
  onToggleAlarm,
  onLoadAlarm,
  onDeleteAlarm,
}: SavedAlarmsPanelProps) {
  const [label, setLabel] = useState('');

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = label.trim() || `Schedule ${alarms.length + 1}`;
    onSaveCurrent(clean);
    setLabel('');
  };

  return (
    <section className="glass-panel rounded-3xl p-5 sm:p-6 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold text-white inline-flex items-center gap-2">
            <CalendarClock className="w-4 h-4 text-[#FF5232]" />
            Saved Alarm Schedules
          </h2>
          <p className="text-xs text-white/50 mt-0.5">
            Run separate weekday and weekend alarms — every armed schedule fires on its own days and settings.
          </p>
        </div>

        <form onSubmit={handleCreate} className="flex items-center gap-2 w-full sm:w-auto">
          <input
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="e.g. Weekday Prep"
            maxLength={32}
            className="flex-1 sm:w-44 min-h-[38px] px-3 text-xs bg-black/35 border border-white/[0.1] rounded-xl text-white placeholder:text-white/35 focus:outline-none focus:border-[#FF5232]"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 text-xs font-semibold bg-white hover:bg-white/90 text-[#0B0E13] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Save current
          </button>
        </form>
      </div>

      {alarms.length === 0 ? (
        <div className="rounded-2xl bg-black/25 border border-dashed border-white/[0.1] px-4 py-5 text-center text-xs text-white/45">
          No extra schedules saved yet. Configure your ideal time &amp; mission above, then save it as Weekday Prep or Weekend Warmup.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {alarms.map((item) => {
            const t = formatTime12h(item.hour, item.minute);
            const daysText =
              item.days.length === 7
                ? 'Every day'
                : item.days.length === 5 &&
                  [1, 2, 3, 4, 5].every((d) => item.days.includes(d))
                ? 'Weekdays'
                : item.days.length === 2 &&
                  item.days.includes(0) &&
                  item.days.includes(6)
                ? 'Weekends'
                : item.days.map((d) => DAY_LABELS[d]).join(' ');

            return (
              <div
                key={item.id}
                className={`rounded-2xl p-4 border transition-all flex flex-col justify-between gap-3 ${
                  item.enabled
                    ? 'bg-white/[0.06] border-[#FF5232]/35 shadow-[0_0_24px_rgba(255,82,50,0.08)]'
                    : 'bg-black/25 border-white/[0.08]'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => onLoadAlarm(item)}
                    className="text-left min-w-0 cursor-pointer group"
                    title="Load into active editor"
                  >
                    <p className="text-xs font-medium text-white/60 group-hover:text-white truncate transition-colors">
                      {item.label}
                    </p>
                    <p className="mt-0.5 font-display text-2xl font-semibold tabular-nums text-white leading-none">
                      {t.main}{' '}
                      <span className="text-xs font-mono font-normal text-white/45">
                        {t.period}
                      </span>
                    </p>
                  </button>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={item.enabled}
                    aria-label={`Toggle ${item.label}`}
                    onClick={() => onToggleAlarm(item.id)}
                    className={`relative w-10 h-5 rounded-full transition-colors cursor-pointer shrink-0 mt-0.5 ${
                      item.enabled ? 'bg-[#FF5232]' : 'bg-white/15'
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white transition-transform ${
                        item.enabled ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2 text-[11px] text-white/50 pt-2 border-t border-white/[0.06]">
                  <span className="truncate">
                    {daysText} · {item.problemsPerAlarm} prob · {item.problemMode}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onLoadAlarm(item)}
                      className="text-white/70 hover:text-white underline underline-offset-2 cursor-pointer"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteAlarm(item.id)}
                      aria-label={`Delete ${item.label}`}
                      className="p-1 text-white/35 hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
