import { Minus, Plus } from 'lucide-react';

interface TimeStepperProps {
  hour24: number;
  minute: number;
  onChange: (hour24: number, minute: number) => void;
}

const PRESETS = [
  { label: '5:30', h: 5, m: 30 },
  { label: '6:00', h: 6, m: 0 },
  { label: '6:30', h: 6, m: 30 },
  { label: '7:00', h: 7, m: 0 },
  { label: '8:00', h: 8, m: 0 },
];

export function TimeStepper({ hour24, minute, onChange }: TimeStepperProps) {
  const isPm = hour24 >= 12;
  const hour12 = hour24 % 12 || 12;

  const setHour12 = (next12: number, pm: boolean) => {
    const wrapped = ((next12 - 1 + 12) % 12) + 1;
    const h24 = pm ? (wrapped === 12 ? 12 : wrapped + 12) : wrapped === 12 ? 0 : wrapped;
    onChange(h24, minute);
  };

  const stepMinute = (delta: number) => {
    const total = hour24 * 60 + minute + delta;
    const normalized = ((total % 1440) + 1440) % 1440;
    onChange(Math.floor(normalized / 60), normalized % 60);
  };

  const togglePeriod = (targetPm: boolean) => {
    if (targetPm === isPm) return;
    const next24 = targetPm ? hour24 + 12 : hour24 - 12;
    onChange(((next24 % 24) + 24) % 24, minute);
  };

  return (
    <div className="space-y-3">
      {/* Recessed dark hardware time bezel */}
      <div className="bg-black/35 border border-white/[0.09] rounded-xl p-3.5 sm:px-4 sm:py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center justify-center sm:justify-start gap-2">
          {/* Hour */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setHour12(hour12 - 1, isPm)}
              aria-label="Decrease hour"
              className="w-9 h-9 sm:w-8 sm:h-8 rounded-lg bg-white/[0.07] hover:bg-white/[0.14] border border-white/[0.08] active:scale-95 inline-flex items-center justify-center text-white/85 transition-all cursor-pointer"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <span className="w-12 text-center font-display text-[2rem] sm:text-[2.15rem] font-semibold tabular-nums text-white select-none leading-none">
              {String(hour12).padStart(2, '0')}
            </span>
            <button
              type="button"
              onClick={() => setHour12(hour12 + 1, isPm)}
              aria-label="Increase hour"
              className="w-9 h-9 sm:w-8 sm:h-8 rounded-lg bg-white/[0.07] hover:bg-white/[0.14] border border-white/[0.08] active:scale-95 inline-flex items-center justify-center text-white/85 transition-all cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>

          <span className="font-display text-2xl font-semibold text-[#FF5232]/80 select-none pb-0.5">
            :
          </span>

          {/* Minute */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => stepMinute(-5)}
              aria-label="Decrease minute by 5"
              className="w-9 h-9 sm:w-8 sm:h-8 rounded-lg bg-white/[0.07] hover:bg-white/[0.14] border border-white/[0.08] active:scale-95 inline-flex items-center justify-center text-white/85 transition-all cursor-pointer"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <span className="w-12 text-center font-display text-[2rem] sm:text-[2.15rem] font-semibold tabular-nums text-white select-none leading-none">
              {String(minute).padStart(2, '0')}
            </span>
            <button
              type="button"
              onClick={() => stepMinute(5)}
              aria-label="Increase minute by 5"
              className="w-9 h-9 sm:w-8 sm:h-8 rounded-lg bg-white/[0.07] hover:bg-white/[0.14] border border-white/[0.08] active:scale-95 inline-flex items-center justify-center text-white/85 transition-all cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* AM / PM Switch */}
        <div className="grid grid-cols-2 sm:flex sm:flex-col gap-1 sm:gap-0.5 p-1 bg-white/[0.05] border border-white/[0.07] rounded-lg shrink-0">
          <button
            type="button"
            onClick={() => togglePeriod(false)}
            className={`min-h-[34px] sm:min-h-0 px-3 sm:px-2.5 py-1 text-xs sm:text-[11px] font-semibold rounded-md transition-colors cursor-pointer ${
              !isPm
                ? 'bg-[#FF5232] text-white'
                : 'text-white/50 hover:text-white'
            }`}
          >
            AM
          </button>
          <button
            type="button"
            onClick={() => togglePeriod(true)}
            className={`min-h-[34px] sm:min-h-0 px-3 sm:px-2.5 py-1 text-xs sm:text-[11px] font-semibold rounded-md transition-colors cursor-pointer ${
              isPm
                ? 'bg-[#FF5232] text-white'
                : 'text-white/50 hover:text-white'
            }`}
          >
            PM
          </button>
        </div>
      </div>

      {/* Quick morning presets */}
      <div className="space-y-1.5 sm:space-y-0 sm:flex sm:items-center sm:justify-between gap-2 text-xs">
        <span className="block text-white/45">Quick set</span>
        <div className="grid grid-cols-5 sm:flex sm:items-center gap-1.5">
          {PRESETS.map((preset) => {
            const active = hour24 === preset.h && minute === preset.m;
            return (
              <button
                key={preset.label}
                type="button"
                onClick={() => onChange(preset.h, preset.m)}
                className={`min-h-[34px] sm:min-h-0 px-1.5 sm:px-2.5 py-1 rounded-md text-xs sm:text-[11px] font-mono tabular-nums transition-colors cursor-pointer text-center border ${
                  active
                    ? 'bg-white text-[#0B0D11] border-white font-semibold'
                    : 'bg-white/[0.04] border-white/[0.07] text-white/60 hover:text-white hover:bg-white/[0.09]'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
