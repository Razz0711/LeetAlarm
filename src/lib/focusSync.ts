import type { FocusConfig, FocusStatus } from '../types.ts';

const STORAGE_FOCUS_KEY = 'leetalarm_focus_config_v1';
const PAIR_KEY_RE = /^[a-f0-9]{24,64}$/;

export function isValidPairKey(key: string): boolean {
  return PAIR_KEY_RE.test(key.trim().toLowerCase());
}

export function generatePairKey(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function loadFocusConfig(): FocusConfig {
  // Support one-click phone pairing via URL hash (#pair=<hex>) without exposing key to server logs
  try {
    const hash = window.location.hash;
    const match = hash.match(/pair=([a-f0-9]{24,64})/i);
    if (match) {
      const importedKey = match[1].toLowerCase();
      const current = readStoredFocusConfig();
      const next: FocusConfig = {
        ...current,
        pairKey: importedKey,
        enabled: true,
      };
      saveFocusConfig(next);
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
      return next;
    }
  } catch {
    // ignore hash parsing errors
  }

  return readStoredFocusConfig();
}

function readStoredFocusConfig(): FocusConfig {
  try {
    const raw = window.localStorage.getItem(STORAGE_FOCUS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<FocusConfig>;
      const pairKey =
        typeof parsed.pairKey === 'string' && isValidPairKey(parsed.pairKey)
          ? parsed.pairKey.toLowerCase()
          : generatePairKey();
      const timeoutSec =
        typeof parsed.timeoutSec === 'number' && parsed.timeoutSec >= 60 && parsed.timeoutSec <= 1800
          ? Math.floor(parsed.timeoutSec)
          : 300;
      const enabled = typeof parsed.enabled === 'boolean' ? parsed.enabled : true;
      return { pairKey, enabled, timeoutSec };
    }
  } catch {
    // ignore storage errors
  }
  const fresh: FocusConfig = {
    pairKey: generatePairKey(),
    enabled: true,
    timeoutSec: 300,
  };
  saveFocusConfig(fresh);
  return fresh;
}

export function saveFocusConfig(cfg: FocusConfig): void {
  try {
    window.localStorage.setItem(STORAGE_FOCUS_KEY, JSON.stringify(cfg));
  } catch {
    // ignore storage quota errors
  }
}

export function buildPairLink(pairKey: string): string {
  const origin = window.location.origin;
  return `${origin}/#pair=${encodeURIComponent(pairKey)}`;
}

export async function fetchFocusStatus(pairKey: string): Promise<FocusStatus | null> {
  if (!isValidPairKey(pairKey)) return null;
  try {
    const res = await fetch('/api/focus/status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pairKey }),
    });
    if (!res.ok) return null;
    return (await res.json()) as FocusStatus;
  } catch {
    return null;
  }
}

export async function sendFocusHeartbeat(
  pairKey: string,
  timeoutSec: number,
  slug?: string
): Promise<FocusStatus | null> {
  if (!isValidPairKey(pairKey)) return null;
  try {
    const res = await fetch('/api/focus/heartbeat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        pairKey,
        timeoutSec,
        slug: slug || undefined,
        source: 'web',
      }),
    });
    if (!res.ok) return null;
    return (await res.json()) as FocusStatus;
  } catch {
    return null;
  }
}

export async function clearFocusStatus(pairKey: string): Promise<boolean> {
  if (!isValidPairKey(pairKey)) return false;
  try {
    const res = await fetch('/api/focus/clear', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pairKey }),
    });
    return res.ok;
  } catch {
    return false;
  }
}
