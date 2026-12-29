import { useEffect, useState } from 'react';
import { Check, Copy, Download, X } from 'lucide-react';
import { renderShareCardPng } from '../lib/streakUtils.ts';

interface ShareStreakModalProps {
  username: string;
  streak: number;
  bestStreak: number;
  onTimeRate: number;
  totalSolved: number;
  activeDays30: number;
  hasData: boolean;
  onClose: () => void;
}

export function ShareStreakModal({
  username,
  streak,
  bestStreak,
  onTimeRate,
  totalSolved,
  activeDays30,
  hasData,
  onClose,
}: ShareStreakModalProps) {
  const [dataUrl, setDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const url = renderShareCardPng({
      username,
      streak,
      bestStreak,
      onTimeRate,
      totalSolved,
      activeDays30,
      hasData,
    });
    setDataUrl(url);
  }, [username, streak, bestStreak, onTimeRate, totalSolved, activeDays30, hasData]);

  const shareText = `LeetAlarm Streak: ${streak} ${
    streak === 1 ? 'day' : 'days'
  } · Best 30d: ${bestStreak}d · Active: ${activeDays30}/30 days · Alarms solved: ${totalSolved}${
    hasData ? ` · On-time rate: ${onTimeRate}%` : ''
  }`;

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(shareText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const handleDownload = () => {
    if (!dataUrl) return;
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `leetalarm-streak-${streak}d.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Shareable streak card"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-md p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl glass-panel rounded-3xl p-5 sm:p-6 space-y-4 border border-white/[0.12]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-lg font-semibold text-white">
              Shareable Streak Card
            </h3>
            <p className="text-xs text-white/50">
              Download as a crisp PNG or copy your consistency summary.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share dialog"
            className="p-2 rounded-xl text-white/50 hover:text-white hover:bg-white/[0.08] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {dataUrl && (
          <img
            src={dataUrl}
            alt="LeetAlarm streak card preview"
            className="w-full rounded-2xl border border-white/[0.1] shadow-2xl"
          />
        )}

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <button
            type="button"
            onClick={handleDownload}
            className="flex-1 inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 bg-[#FF5232] hover:bg-[#FF6447] glow-accent text-white text-xs sm:text-sm font-semibold rounded-xl transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Download PNG card
          </button>
          <button
            type="button"
            onClick={() => void handleCopyText()}
            className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 bg-white hover:bg-white/90 text-[#0B0E13] text-xs sm:text-sm font-semibold rounded-xl transition-colors cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-4 h-4 text-[#16A34A]" />
                Copied
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" />
                Copy summary
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
