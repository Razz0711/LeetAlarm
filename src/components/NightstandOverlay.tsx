import { useState } from 'react';
import { Bell, X } from 'lucide-react';
import { formatCountdown, formatTime12h } from '../lib/slug.ts';

interface NightstandOverlayProps {
  now: Date;
  armed: boolean;
  hour: number;
  minute: number;
  nextAlarmDate: Date | null;
  targetTitle: string;
  targetSlug: string;
  onExit: () => void;
}

export function NightstandOverlay({
  now,
  armed,
  hour,
  minute,
  nextAlarmDate,
  targetTitle,
  targetSlug,
  onExit,
}: NightstandOverlayProps) {
  const [dimLevel, setDimLevel] = useState(0.58);

  const h = now.getHours() % 12 || 12;
  const m = String(now.getMinutes()).padStart(2, '0');
  const s = String(now.getSeconds()).padStart(2, '0');
  const period = now.getHours() >= 12 ? 'PM' : 'AM';
  const dateLabel = now.toLocaleDateString([], {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });
  const alarmDisplay = formatTime12h(hour, minute);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Nightstand clock mode"
      className="fixed inset-0 z-40 bg-black flex flex-col justify-between px-6 sm:px-10 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))] select-none"
    >
      {/* Top quiet bar */}
      <div className="flex items-center justify-between gap-4">
        <span
          className="text-xs font-medium tracking-wide transition-opacity"
          style={{ color: '#E06244', opacity: Math.max(0.35, dimLevel * 0.85) }}
        >
          {dateLabel}
        </span>

        <button
          type="button"
          onClick={onExit}
          className="inline-flex items-center gap-1.5 min-h-[42px] px-4 py-2 rounded-full border border-white/12 text-xs text-white/55 hover:text-white/95 hover:border-white/25 transition-colors cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
          Exit
        </button>
      </div>

      {/* Centered OLED Clock */}
      <div
        className="flex flex-col items-center justify-center text-center transition-opacity duration-200 px-2"
        style={{ opacity: dimLevel }}
      >
        <div className="flex items-baseline justify-center gap-2.5 sm:gap-5">
          <span className="font-display text-[clamp(3.6rem,17vw,12rem)] leading-none font-semibold tracking-tight tabular-nums text-[#E55835]">
            {String(h).padStart(2, '0')}:{m}
          </span>
          <div className="flex flex-col items-start text-[#E55835]/75 shrink-0">
            <span className="font-mono text-lg sm:text-3xl tabular-nums leading-none">
              {s}
            </span>
            <span className="text-[11px] sm:text-sm font-medium tracking-wider mt-1">
              {period}
            </span>
          </div>
        </div>

        <div className="mt-7 sm:mt-8 flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-xs sm:text-sm text-[#E55835]/70 max-w-xs sm:max-w-lg">
          {armed && nextAlarmDate ? (
            <>
              <span className="inline-flex items-center gap-1.5 tabular-nums">
                <Bell className="w-3.5 h-3.5" />
                {alarmDisplay.main} {alarmDisplay.period}
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{formatCountdown(nextAlarmDate, now)}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-xs truncate max-w-[160px]">{targetSlug}</span>
            </>
          ) : (
            <span>Alarm disarmed · {targetTitle}</span>
          )}
        </div>
      </div>

      {/* Bottom brightness slider */}
      <div className="flex items-center justify-center gap-3 text-xs text-white/40">
        <span>Dim</span>
        <input
          type="range"
          min={0.18}
          max={1}
          step={0.02}
          value={dimLevel}
          aria-label="Nightstand brightness"
          onChange={(e) => setDimLevel(Number(e.target.value))}
          className="w-40 accent-[#E54826] cursor-pointer opacity-70 hover:opacity-100 transition-opacity"
        />
        <span>Bright</span>
      </div>
    </div>
  );
}
