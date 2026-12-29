import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Sunrise } from 'lucide-react';

interface MorningQuote {
  text: string;
  author: string;
}

const MORNING_QUOTES: MorningQuote[] = [
  { text: 'One accepted solution before noon changes the momentum of your whole day.', author: 'Morning Mantra' },
  { text: 'Win the first hour, and the rest of the day plays on your terms.', author: 'Discipline' },
  { text: 'You do not rise to the level of your goals. You fall to the level of your systems.', author: 'James Clear' },
  { text: 'Hard problems feel smaller when your mind is fresh and the world is quiet.', author: 'Focus' },
  { text: 'Small daily improvements over time lead to results that look impossible today.', author: 'Consistency' },
  { text: 'Brute force first, optimize second. Just start typing.', author: 'Problem Solving' },
  { text: 'The snooze button steals your confidence; one green checkmark builds it.', author: 'LeetAlarm' },
  { text: 'Amateurs wait for motivation. Professionals show up when the alarm rings.', author: 'Practice' },
  { text: 'Every edge case you catch awake saves you twice the time later.', author: 'Craft' },
  { text: 'Show up for your future self today — even a twenty-minute solve counts.', author: 'Momentum' },
];

const ROTATE_INTERVAL_MS = 9000;

export function MorningQuoteRotator() {
  const [index, setIndex] = useState(() => {
    const today = new Date();
    const seed = today.getFullYear() * 366 + today.getMonth() * 31 + today.getDate();
    return seed % MORNING_QUOTES.length;
  });
  const [fading, setFading] = useState(false);
  const [paused, setPaused] = useState(false);

  const cycleNext = useCallback(() => {
    setFading(true);
    window.setTimeout(() => {
      setIndex((prev) => (prev + 1) % MORNING_QUOTES.length);
      setFading(false);
    }, 220);
  }, []);

  useEffect(() => {
    if (paused) return;
    const timer = window.setInterval(cycleNext, ROTATE_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [paused, cycleNext]);

  const quote = MORNING_QUOTES[index];

  return (
    <div
      className="border-t border-white/[0.05] bg-black/20"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-8 py-1.5 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={cycleNext}
          title="Next morning quote"
          className="min-w-0 flex-1 flex items-center gap-2 text-left cursor-pointer group"
        >
          <Sunrise className="w-3.5 h-3.5 text-[#FF5232]/85 shrink-0" aria-hidden="true" />
          <p
            aria-live="polite"
            className={`min-w-0 truncate text-[11px] sm:text-xs transition-all duration-300 motion-reduce:transition-none ${
              fading ? 'opacity-0 translate-y-0.5' : 'opacity-100 translate-y-0'
            }`}
          >
            <span className="text-white/70 group-hover:text-white/90 transition-colors">
              “{quote.text}”
            </span>
            <span className="hidden sm:inline text-white/35 ml-2">
              · {quote.author}
            </span>
          </p>
        </button>

        <div className="flex items-center gap-2 shrink-0">
          <span className="hidden sm:inline font-mono text-[10px] text-white/30 tabular-nums">
            {index + 1}/{MORNING_QUOTES.length}
          </span>
          <button
            type="button"
            onClick={cycleNext}
            aria-label="Show next morning quote"
            className="p-1 rounded-md text-white/40 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" />
          </button>
        </div>
      </div>
    </div>
  );
}
