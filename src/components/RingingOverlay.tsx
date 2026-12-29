import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Keyboard,
  Pause,
  Play,
  RefreshCw,
  ShieldAlert,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { FocusStatus, RingState } from '../types.ts';
import { formatDuration, formatRelativeTime } from '../lib/slug.ts';
import { alarmAudio } from '../lib/sound.ts';
import { WaveformMini } from './WaveformMini.tsx';

interface RingingOverlayProps {
  ring: RingState;
  strictMode: boolean;
  isChecking: boolean;
  focusEnabled: boolean;
  focusTimeoutSec: number;
  focusStatus: FocusStatus | null;
  focusPaused: boolean;
  adaptiveEscalation?: boolean;
  escalatedVolumePct?: number;
  backupMathCheck?: boolean;
  onPauseFocus: () => void;
  onResumeAlarm: () => void;
  onCheckNow: () => void;
  onOverrideStop: (outcome: 'override' | 'offline-unlock') => void;
}

const OFFLINE_UNLOCK_FAILURES = 3;
const POLL_WINDOW_MS = 15_000;
const RING_SIZE = 248;
const RING_CENTER = RING_SIZE / 2;
const RING_RADIUS = 114;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export function RingingOverlay({
  ring,
  strictMode,
  isChecking,
  focusEnabled,
  focusTimeoutSec,
  focusStatus,
  focusPaused,
  adaptiveEscalation = false,
  escalatedVolumePct,
  backupMathCheck = false,
  onPauseFocus,
  onResumeAlarm,
  onCheckNow,
  onOverrideStop,
}: RingingOverlayProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [audioSuspended, setAudioSuspended] = useState(() => alarmAudio.isSuspended());
  const [holdProgress, setHoldProgress] = useState(0);
  const [holding, setHolding] = useState(false);

  // Offline math unlock state
  const [showMathChallenge, setShowMathChallenge] = useState(false);
  const [mathInput, setMathInput] = useState('');
  const [mathError, setMathError] = useState<string | null>(null);

  // Backup wake-up math check (before pausing alarm)
  const [warmupSolved, setWarmupSolved] = useState(false);
  const [showWarmup, setShowWarmup] = useState(false);
  const [warmupInput, setWarmupInput] = useState('');
  const [warmupError, setWarmupError] = useState<string | null>(null);

  const warmupChallenge = useMemo(() => {
    const seed = Math.abs(ring.since) % 41;
    const a = 12 + (seed % 19);
    const b = 11 + ((seed * 3) % 17);
    return { a, b, answer: a + b };
  }, [ring.since]);

  const challenge = useMemo(() => {
    const seed = ring.since % 97;
    const a = 19 + (seed % 23);
    const b = 7 + (seed % 6);
    const c = 13 + (seed % 31);
    return { a, b, c, answer: a * b + c };
  }, [ring.since]);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 250);
    return () => clearInterval(id);
  }, []);

  useEffect(() => alarmAudio.subscribeSuspension(setAudioSuspended), []);

  useEffect(() => {
    if (!holding) {
      setHoldProgress(0);
      return;
    }
    const start = Date.now();
    const duration = 3000;
    const id = window.setInterval(() => {
      const pct = Math.min(100, ((Date.now() - start) / duration) * 100);
      setHoldProgress(pct);
      if (pct >= 100) {
        clearInterval(id);
        setHolding(false);
        onOverrideStop('override');
      }
    }, 40);
    return () => clearInterval(id);
  }, [holding, onOverrideStop]);

  const elapsedSec = Math.max(0, Math.floor(nowMs / 1000) - ring.since);
  const remainingPollMs = ring.nextCheckAt ? Math.max(0, ring.nextCheckAt - nowMs) : null;
  const nextPollSec = remainingPollMs !== null ? Math.ceil(remainingPollMs / 1000) : null;
  const pollProgress =
    remainingPollMs !== null
      ? Math.max(0, Math.min(1, 1 - remainingPollMs / POLL_WINDOW_MS))
      : 0;
  const focusRemainingSec =
    focusPaused && focusStatus?.expiresAt
      ? Math.max(0, Math.ceil((focusStatus.expiresAt - nowMs) / 1000))
      : 0;
  const focusTotalSec = Math.max(60, focusStatus?.timeoutSec || focusTimeoutSec || 300);
  const focusProgress = focusPaused
    ? Math.max(0, Math.min(1, focusRemainingSec / focusTotalSec))
    : 0;
  const offlineUnlockReady = ring.consecutiveErrors >= OFFLINE_UNLOCK_FAILURES;
  const timeoutMinutes = Math.max(1, Math.round(focusTimeoutSec / 60));

  const nowStr = new Date(nowMs).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  const handleMathSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (Number(mathInput.trim()) === challenge.answer) {
      onOverrideStop('offline-unlock');
    } else {
      setMathError('Incorrect answer. Double-check your math and try again.');
    }
  };

  const handlePauseClick = () => {
    if (backupMathCheck && !warmupSolved) {
      setShowWarmup(true);
      return;
    }
    onPauseFocus();
  };

  const handleWarmupSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (Number(warmupInput.trim()) === warmupChallenge.answer) {
      setWarmupSolved(true);
      setShowWarmup(false);
      setWarmupError(null);
      onPauseFocus();
    } else {
      setWarmupError('Not quite — solve it to prove you’re awake.');
    }
  };

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-label="Alarm ringing — solve the LeetCode problem to stop"
      className={`fixed inset-0 z-50 flex flex-col justify-between text-white overflow-y-auto ${
        focusPaused ? 'bg-[#0C1210]' : 'ring-ambient'
      }`}
    >
      {/* Top Bar */}
      <div className="flex items-center justify-between px-5 sm:px-10 pt-[max(1rem,env(safe-area-inset-top))] pb-4 sm:py-5 border-b border-white/8">
        <div className="flex items-center gap-2.5 sm:gap-3 text-xs sm:text-sm text-white/75 min-w-0">
          {focusPaused ? (
            <Keyboard className="w-4 h-4 text-[#4ADE80] shrink-0" />
          ) : audioSuspended ? (
            <VolumeX className="w-4 h-4 text-amber-400 shrink-0" />
          ) : (
            <WaveformMini active />
          )}
          <span className="font-medium text-white truncate">
            {focusPaused
              ? 'Muted while coding'
              : ring.isTest
              ? 'Test alarm active'
              : 'Alarm ringing'}
          </span>
          <span aria-hidden="true" className="hidden sm:inline text-white/25">·</span>
          <span className="hidden sm:inline font-mono text-xs text-white/55">@{ring.username}</span>
        </div>
        <div className="flex items-center gap-3 font-mono tabular-nums text-xs sm:text-sm text-white/60 shrink-0">
          {adaptiveEscalation && !focusPaused && typeof escalatedVolumePct === 'number' && (
            <span className="hidden sm:inline text-xs text-amber-300">
              Adaptive {escalatedVolumePct}%
            </span>
          )}
          <span>{nowStr}</span>
        </div>
      </div>

      {/* Suspended Audio Recovery Banner */}
      {audioSuspended && !focusPaused && (
        <button
          type="button"
          onClick={() => void alarmAudio.resume()}
          className="w-full px-6 py-3.5 bg-amber-500 hover:bg-amber-400 text-[#111317] text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
        >
          <Volume2 className="w-4 h-4" />
          Browser paused audio after reload — tap here to resume alarm sound
        </button>
      )}

      {/* Main Focal Content */}
      <div className="relative flex-1 flex flex-col items-center justify-center px-5 sm:px-6 py-7 sm:py-10 text-center">
        <p className={`text-xs sm:text-sm font-medium mb-2.5 sm:mb-3 ${focusPaused ? 'text-[#4ADE80]' : 'text-[#E54826]'}`}>
          {focusPaused
            ? focusStatus?.source === 'chrome-extension'
              ? 'Typing detected on LeetCode — keep coding to stay muted'
              : `Focus pause active — resumes automatically in ${timeoutMinutes}m`
            : 'Solve and submit Accepted to silence'}
        </p>

        <h1 className="font-display text-3xl sm:text-6xl font-semibold tracking-tight text-white max-w-3xl text-balance leading-[1.1]">
          {ring.title}
        </h1>

        <div className="mt-2.5 sm:mt-3 flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-xs sm:text-sm text-white/55 font-mono">
          <span>{ring.slug}</span>
          {ring.difficulty && (
            <>
              <span aria-hidden="true" className="text-white/25">·</span>
              <span className="font-sans">{ring.difficulty}</span>
            </>
          )}
          {ring.targets && ring.targets.length > 1 && (
            <>
              <span aria-hidden="true" className="text-white/25">·</span>
              <span className="font-sans tabular-nums text-white/80">
                {ring.targets.filter((t) => t.solved).length} / {ring.targets.length} solved
              </span>
            </>
          )}
        </div>

        {/* Multi-Problem Checklist (shown when >1 problem required) */}
        {ring.targets && ring.targets.length > 1 && (
          <ul className="mt-5 w-full max-w-md divide-y divide-white/10 border border-white/10 rounded-xl bg-black/25 text-left">
            {ring.targets.map((target, idx) => (
              <li
                key={target.slug}
                className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {target.solved ? (
                    <CheckCircle2 className="w-4 h-4 text-[#4ADE80] shrink-0" />
                  ) : (
                    <span className="font-mono text-[11px] text-white/45 w-4 text-center shrink-0">
                      {idx + 1}.
                    </span>
                  )}
                  <span
                    className={`truncate ${
                      target.solved
                        ? 'line-through text-white/45'
                        : 'text-white font-medium'
                    }`}
                  >
                    {target.title}
                  </span>
                </div>
                {target.solved ? (
                  <span className="text-[11px] text-[#4ADE80] shrink-0">
                    Accepted{target.solvedLang ? ` · ${target.solvedLang}` : ''}
                  </span>
                ) : (
                  <a
                    href={target.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] text-white/75 hover:text-white underline underline-offset-2 shrink-0"
                  >
                    Open
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </li>
            ))}
          </ul>
        )}

        {/* Precision Circular Ring (Focus grace countdown when muted, 15s poll ring when ringing) */}
        <div className="relative mt-6 mb-6 sm:mt-9 sm:mb-8 w-[204px] h-[204px] sm:w-[248px] sm:h-[248px] flex items-center justify-center">
          {!focusPaused && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-4 rounded-full border border-[#E54826]/25 animate-ring-wave"
            />
          )}
          <svg
            viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}
            aria-hidden="true"
            className="w-full h-full"
          >
            <circle
              cx={RING_CENTER}
              cy={RING_CENTER}
              r={RING_RADIUS}
              fill="none"
              stroke="rgba(255,255,255,0.08)"
              strokeWidth={3}
            />
            <circle
              cx={RING_CENTER}
              cy={RING_CENTER}
              r={RING_RADIUS}
              fill="none"
              stroke={focusPaused ? '#22C55E' : isChecking ? '#F59E0B' : '#E54826'}
              strokeWidth={3.5}
              strokeLinecap="round"
              strokeDasharray={RING_CIRCUMFERENCE}
              strokeDashoffset={
                RING_CIRCUMFERENCE * (1 - (focusPaused ? focusProgress : pollProgress))
              }
              transform={`rotate(-90 ${RING_CENTER} ${RING_CENTER})`}
              className="transition-[stroke-dashoffset] duration-200 linear"
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="font-display text-4xl sm:text-5xl font-semibold tabular-nums tracking-tight text-white">
              {formatDuration(focusPaused ? focusRemainingSec : elapsedSec)}
            </span>
            <span className="mt-1.5 sm:mt-2 text-xs font-mono tabular-nums text-white/55">
              {focusPaused
                ? 'until alarm resumes'
                : isChecking
                ? 'Checking…'
                : nextPollSec !== null
                ? `Next check in ${nextPollSec}s`
                : 'Checking every 15s'}
            </span>
          </div>
        </div>

        {/* Action Row — full-width primary + side-by-side secondary on phones */}
        <div className="w-full max-w-sm sm:max-w-none flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-center gap-2.5 sm:gap-3.5">
          <a
            href={ring.url}
            target="_blank"
            rel="noopener noreferrer"
            className={`inline-flex items-center justify-center gap-2.5 min-h-[48px] px-7 py-3 text-white font-medium text-sm rounded-xl sm:rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              focusPaused
                ? 'bg-[#16A34A] hover:bg-[#15803D]'
                : 'bg-[#E54826] hover:bg-[#D13F1F]'
            }`}
          >
            Open problem on LeetCode
            <ExternalLink className="w-4 h-4" />
          </a>

          <div className="grid grid-cols-2 sm:flex items-center gap-2.5 sm:gap-3.5">
            <button
              type="button"
              onClick={onCheckNow}
              disabled={isChecking}
              className="inline-flex items-center justify-center gap-2 min-h-[46px] sm:min-h-[48px] px-4 sm:px-6 py-3 bg-white/8 hover:bg-white/14 disabled:opacity-60 text-white font-medium text-xs sm:text-sm rounded-xl sm:rounded-lg border border-white/12 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${isChecking ? 'animate-spin' : ''}`} />
              {isChecking ? 'Checking…' : 'Check now'}
            </button>

            {focusPaused ? (
              <button
                type="button"
                onClick={onResumeAlarm}
                className="inline-flex items-center justify-center gap-2 min-h-[46px] sm:min-h-[48px] px-4 sm:px-5 py-3 bg-white/8 hover:bg-white/14 text-white/85 font-medium text-xs sm:text-sm rounded-xl sm:rounded-lg border border-white/12 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Play className="w-4 h-4" />
                Resume alarm
              </button>
            ) : (
              focusEnabled && (
                <button
                  type="button"
                  onClick={handlePauseClick}
                  className="inline-flex items-center justify-center gap-2 min-h-[46px] sm:min-h-[48px] px-4 sm:px-5 py-3 bg-white/8 hover:bg-white/14 text-white/85 font-medium text-xs sm:text-sm rounded-xl sm:rounded-lg border border-white/12 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Pause className="w-4 h-4" />
                  {backupMathCheck && !warmupSolved
                    ? `Math & Pause ${timeoutMinutes}m`
                    : `Pause ${timeoutMinutes}m`}
                </button>
              )
            )}
          </div>
        </div>

        {/* Backup Wake-Up Math Gate */}
        {showWarmup && !focusPaused && (
          <form
            onSubmit={handleWarmupSubmit}
            className="mt-6 w-full max-w-sm bg-black/45 border border-white/15 backdrop-blur-xl rounded-2xl p-5 text-left space-y-3"
          >
            <p className="text-sm font-semibold text-white">Quick wake-up check</p>
            <p className="text-xs text-white/60">
              Solve this before pausing the alarm so you’re fully awake:
            </p>
            <p className="font-mono text-2xl font-semibold text-white tabular-nums text-center py-1.5">
              {warmupChallenge.a} + {warmupChallenge.b} = ?
            </p>
            <input
              type="number"
              autoFocus
              value={warmupInput}
              onChange={(e) => {
                setWarmupInput(e.target.value);
                setWarmupError(null);
              }}
              placeholder="Enter sum"
              className="w-full min-h-[42px] px-3 rounded-xl bg-black/50 border border-white/20 text-white text-sm font-mono focus:outline-none focus:border-[#FF5232]"
            />
            {warmupError && <p className="text-xs text-amber-300">{warmupError}</p>}
            <div className="flex items-center gap-2">
              <button
                type="submit"
                className="flex-1 min-h-[40px] rounded-xl bg-[#FF5232] hover:bg-[#FF6447] text-white text-xs font-semibold cursor-pointer"
              >
                Unlock pause
              </button>
              <button
                type="button"
                onClick={() => setShowWarmup(false)}
                className="min-h-[40px] px-4 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        {/* Quiet Polling Proof */}
        <div className="mt-7 max-w-lg text-xs text-white/55 space-y-1.5">
          <p className="tabular-nums">
            Checks completed: {ring.checkCount}
            {ring.lastCheckedAt ? ` · Last check ${formatRelativeTime(ring.lastCheckedAt)}` : ''}
          </p>

          {ring.latestAc && (
            <p className="text-white/70">
              Latest AC on @{ring.username}:{' '}
              <span className="font-medium text-white">{ring.latestAc.title}</span>{' '}
              <span className="text-white/45 tabular-nums">
                ({formatRelativeTime(ring.latestAc.timestamp)})
              </span>
            </p>
          )}

          {ring.lastCheckError ? (
            <p className="text-amber-400">
              {ring.lastCheckError} ({ring.consecutiveErrors} consecutive error
              {ring.consecutiveErrors === 1 ? '' : 's'} — alarm keeps ringing)
            </p>
          ) : ring.lastCheckMessage ? (
            <p className="text-white/45">{ring.lastCheckMessage}</p>
          ) : null}
        </div>

        {/* Offline Emergency Math Challenge */}
        {showMathChallenge && offlineUnlockReady && (
          <form
            onSubmit={handleMathSubmit}
            className="mt-8 w-full max-w-sm bg-white/6 border border-white/15 rounded-xl p-5 text-left space-y-3"
          >
            <p className="text-sm font-semibold text-white">Offline emergency unlock</p>
            <p className="text-xs text-white/65">
              LeetCode failed to respond {ring.consecutiveErrors} times in a row. Solve to silence:
            </p>
            <p className="font-mono text-2xl font-semibold text-white tabular-nums text-center py-2">
              {challenge.a} × {challenge.b} + {challenge.c} = ?
            </p>
            <input
              type="number"
              value={mathInput}
              onChange={(e) => {
                setMathInput(e.target.value);
                setMathError(null);
              }}
              placeholder="Enter answer"
              className="w-full min-h-[42px] px-3 rounded-lg bg-[#0D0E10] border border-white/20 text-white text-sm font-mono focus:outline-none focus:border-[#E54826]"
            />
            {mathError && <p className="text-xs text-amber-400">{mathError}</p>}
            <div className="flex items-center gap-2">
              <button
                type="submit"
                className="flex-1 min-h-[40px] rounded-lg bg-[#E54826] hover:bg-[#D13F1F] text-white text-xs font-semibold cursor-pointer"
              >
                Unlock alarm
              </button>
              <button
                type="button"
                onClick={() => setShowMathChallenge(false)}
                className="min-h-[40px] px-4 rounded-lg bg-white/10 hover:bg-white/15 text-white text-xs cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Bottom-Docked Override Bar */}
      <div className="px-5 sm:px-10 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] bg-black/35 backdrop-blur-sm border-t border-white/8 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-white/45 text-center sm:text-left">
        <div className="flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 text-white/35 shrink-0" />
          {offlineUnlockReady ? (
            <span>
              Network checks have failed {ring.consecutiveErrors} times — offline unlock is available.
            </span>
          ) : strictMode ? (
            <span>
              Strict mode active. Offline unlock appears after {OFFLINE_UNLOCK_FAILURES} consecutive network failures.
            </span>
          ) : (
            <span>Hold the stop control for 3 seconds to override manually.</span>
          )}
        </div>

        <div className="flex items-center gap-3">
          {offlineUnlockReady && !showMathChallenge && (
            <button
              type="button"
              onClick={() => setShowMathChallenge(true)}
              className="min-h-[38px] px-4 py-1.5 rounded-md border border-amber-400/50 text-amber-300 hover:bg-amber-400/10 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Offline unlock
            </button>
          )}

          {!strictMode && (
            <button
              type="button"
              onPointerDown={() => setHolding(true)}
              onPointerUp={() => setHolding(false)}
              onPointerLeave={() => setHolding(false)}
              onPointerCancel={() => setHolding(false)}
              className="relative overflow-hidden min-h-[38px] px-4 py-1.5 rounded-md border border-white/18 text-white/70 hover:text-white hover:border-white/35 transition-colors select-none cursor-pointer whitespace-nowrap shrink-0"
            >
              <span
                aria-hidden="true"
                className="absolute inset-y-0 left-0 bg-white/20 transition-none"
                style={{ width: `${holdProgress}%` }}
              />
              <span className="relative z-10">
                {holding ? 'Keep holding…' : 'Hold 3s to stop'}
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
