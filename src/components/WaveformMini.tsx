interface WaveformMiniProps {
  active: boolean;
}

const BARS = [0.35, 0.72, 1, 0.58, 0.86, 0.42, 0.65];

export function WaveformMini({ active }: WaveformMiniProps) {
  return (
    <div
      aria-hidden="true"
      className="inline-flex items-center gap-[3px] h-4 px-1"
    >
      {BARS.map((height, idx) => (
        <span
          key={idx}
          className={`w-[2px] rounded-full transition-all duration-200 ${
            active ? 'bg-[#E54826] animate-waveform' : 'bg-white/25'
          }`}
          style={{
            height: active ? `${Math.round(height * 16)}px` : `${Math.round(height * 8) + 3}px`,
            animationDelay: active ? `${idx * 90}ms` : undefined,
          }}
        />
      ))}
    </div>
  );
}
