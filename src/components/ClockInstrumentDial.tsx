import type { ReactNode } from 'react';

interface ClockInstrumentDialProps {
  seconds: number;
  armed: boolean;
  remainingMs: number | null;
  isTestCountdown: boolean;
  children: ReactNode;
}

const SIZE = 320;
const CENTER = SIZE / 2;
const OUTER_R = 148;
const ARC_R = 136;
const CIRCUMFERENCE = 2 * Math.PI * ARC_R;
const TWELVE_HOURS_MS = 12 * 60 * 60 * 1000;

export function ClockInstrumentDial({
  seconds,
  armed,
  remainingMs,
  isTestCountdown,
  children,
}: ClockInstrumentDialProps) {
  const ticks = Array.from({ length: 60 }, (_, i) => i);

  // Progress arc: shows remaining fraction of 12h when armed, or 10s test fraction
  let arcFraction = 0;
  if (isTestCountdown && remainingMs !== null) {
    arcFraction = Math.max(0, Math.min(1, remainingMs / 10_000));
  } else if (armed && remainingMs !== null) {
    arcFraction = Math.max(0.03, Math.min(1, 1 - Math.min(remainingMs, TWELVE_HOURS_MS) / TWELVE_HOURS_MS));
  }

  const secAngleRad = ((seconds - 15) * 6 * Math.PI) / 180;
  const secX = CENTER + OUTER_R * Math.cos(secAngleRad);
  const secY = CENTER + OUTER_R * Math.sin(secAngleRad);

  return (
    <div className="relative flex items-center justify-center w-full max-w-[244px] sm:max-w-[320px] mx-auto aspect-square">
      <svg
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        aria-hidden="true"
        className="w-full h-full select-none"
      >
        {/* Recessed track ring */}
        <circle
          cx={CENTER}
          cy={CENTER}
          r={ARC_R}
          fill="none"
          stroke="rgba(255,255,255,0.06)"
          strokeWidth={2}
        />

        {/* 60 precision tick marks */}
        {ticks.map((i) => {
          const isMajor = i % 5 === 0;
          const angle = ((i - 15) * 6 * Math.PI) / 180;
          const r1 = OUTER_R - (isMajor ? 7 : 3.5);
          const r2 = OUTER_R;
          return (
            <line
              key={i}
              x1={CENTER + r1 * Math.cos(angle)}
              y1={CENTER + r1 * Math.sin(angle)}
              x2={CENTER + r2 * Math.cos(angle)}
              y2={CENTER + r2 * Math.sin(angle)}
              stroke={isMajor ? 'rgba(255,255,255,0.28)' : 'rgba(255,255,255,0.1)'}
              strokeWidth={isMajor ? 1.5 : 1}
              strokeLinecap="round"
            />
          );
        })}

        {/* Armed countdown arc */}
        {(armed || isTestCountdown) && (
          <circle
            cx={CENTER}
            cy={CENTER}
            r={ARC_R}
            fill="none"
            stroke="#E54826"
            strokeWidth={2.5}
            strokeLinecap="round"
            strokeDasharray={CIRCUMFERENCE}
            strokeDashoffset={CIRCUMFERENCE * (1 - arcFraction)}
            transform={`rotate(-90 ${CENTER} ${CENTER})`}
            className="transition-[stroke-dashoffset] duration-500 ease-out"
          />
        )}

        {/* Sweeping live second marker */}
        <circle
          cx={secX}
          cy={secY}
          r={3.2}
          fill={armed || isTestCountdown ? '#E54826' : 'rgba(255,255,255,0.75)'}
        />
      </svg>

      {/* Center readout slot */}
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-8">
        {children}
      </div>
    </div>
  );
}
