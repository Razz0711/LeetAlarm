import type { SoundId } from '../types.ts';

export interface SoundPreset {
  id: SoundId;
  label: string;
  description: string;
}

export const SOUND_PRESETS: SoundPreset[] = [
  { id: 'pulse', label: 'Classic Pulse', description: 'Crisp double-beep bedside tone' },
  { id: 'square', label: 'Square Beep', description: 'Sharp retro digital cadence' },
  { id: 'radar', label: 'Radar Siren', description: 'Rising alternating frequency' },
  { id: 'escalate', label: 'Chime Escalate', description: 'Persistent waking arpeggio' },
];

type StateListener = (suspended: boolean) => void;

class AlarmSoundEngine {
  private ctx: AudioContext | null = null;
  private loopTimer: number | null = null;
  private previewTimer: number | null = null;
  private isPlaying = false;
  private currentSound: SoundId = 'pulse';
  private currentVolume = 0.85;
  private listeners = new Set<StateListener>();

  public subscribeSuspension(listener: StateListener): () => void {
    this.listeners.add(listener);
    listener(this.isSuspended());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emitSuspension(): void {
    const suspended = this.isSuspended();
    for (const listener of this.listeners) {
      listener(suspended);
    }
  }

  public isSuspended(): boolean {
    if (typeof window === 'undefined') return false;
    return !this.ctx || this.ctx.state !== 'running';
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.ctx.onstatechange = () => this.emitSuspension();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().then(() => this.emitSuspension()).catch(() => this.emitSuspension());
    }
    return this.ctx;
  }

  public async resume(): Promise<void> {
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      await ctx.resume();
    } catch {
      // autoplay still blocked until user gesture
    }
    this.unlock();
    this.emitSuspension();
  }

  public unlock(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      gain.gain.value = 0.0001;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.02);
    } catch {
      // ignore audio graph errors
    }
    this.emitSuspension();
  }

  private playTone(
    freq: number,
    durationSec: number,
    delaySec: number,
    type: OscillatorType,
    peakGain: number,
    endFreq?: number
  ): void {
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq) {
      osc.frequency.exponentialRampToValueAtTime(endFreq, now + durationSec);
    }

    const safePeak = Math.max(0.01, Math.min(0.65, peakGain));
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(safePeak, now + 0.015);
    gain.gain.setValueAtTime(safePeak, Math.max(now + 0.02, now + durationSec - 0.03));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  private triggerPattern(soundId: SoundId, volume: number): number {
    const v = Math.max(0.05, Math.min(1, volume)) * 0.45;
    switch (soundId) {
      case 'pulse':
        this.playTone(880, 0.14, 0, 'sine', v);
        this.playTone(880, 0.14, 0.22, 'sine', v);
        this.playTone(1046.5, 0.22, 0.44, 'sine', v);
        return 1150;
      case 'square':
        this.playTone(980, 0.09, 0, 'square', v * 0.5);
        this.playTone(980, 0.09, 0.16, 'square', v * 0.5);
        this.playTone(980, 0.09, 0.32, 'square', v * 0.5);
        this.playTone(980, 0.09, 0.48, 'square', v * 0.5);
        return 950;
      case 'radar':
        this.playTone(580, 0.36, 0, 'sawtooth', v * 0.42, 1180);
        this.playTone(1180, 0.36, 0.38, 'sawtooth', v * 0.42, 620);
        return 920;
      case 'escalate':
        this.playTone(523.25, 0.14, 0, 'triangle', v * 0.9);
        this.playTone(659.25, 0.14, 0.16, 'triangle', v * 0.9);
        this.playTone(783.99, 0.14, 0.32, 'triangle', v * 0.95);
        this.playTone(1046.5, 0.26, 0.48, 'triangle', v);
        return 1100;
    }
  }

  public preview(soundId: SoundId, volume: number): void {
    this.stopPreview();
    this.triggerPattern(soundId, volume);
    this.previewTimer = window.setTimeout(() => {
      this.previewTimer = null;
    }, 1200);
  }

  private stopPreview(): void {
    if (this.previewTimer !== null) {
      clearTimeout(this.previewTimer);
      this.previewTimer = null;
    }
  }

  public setVolume(volume: number): void {
    this.currentVolume = Math.max(0.05, Math.min(1, volume));
  }

  public setSound(soundId: SoundId): void {
    this.currentSound = soundId;
  }

  public start(soundId: SoundId, volume: number): void {
    this.stopPreview();
    this.currentSound = soundId;
    this.currentVolume = Math.max(0.05, Math.min(1, volume));
    this.ensureContext();
    this.emitSuspension();
    if (this.isPlaying) return;
    this.isPlaying = true;

    const cycle = () => {
      if (!this.isPlaying) return;
      const nextMs = this.triggerPattern(this.currentSound, this.currentVolume);
      this.loopTimer = window.setTimeout(cycle, nextMs);
    };
    cycle();
  }

  public stop(): void {
    this.isPlaying = false;
    this.stopPreview();
    if (this.loopTimer !== null) {
      clearTimeout(this.loopTimer);
      this.loopTimer = null;
    }
  }
}

export const alarmAudio = new AlarmSoundEngine();
