interface WakeLockSentinelLike {
  released: boolean;
  release: () => Promise<void>;
}

interface NavigatorWithWakeLock {
  wakeLock?: {
    request: (type: 'screen') => Promise<WakeLockSentinelLike>;
  };
}

export function isWakeLockSupported(): boolean {
  return typeof navigator !== 'undefined' && 'wakeLock' in navigator;
}

export async function requestScreenWakeLock(): Promise<WakeLockSentinelLike | null> {
  if (!isWakeLockSupported()) return null;
  try {
    const nav = navigator as NavigatorWithWakeLock;
    return (await nav.wakeLock?.request('screen')) ?? null;
  } catch {
    return null;
  }
}

export function isNotificationSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function sendAlarmNotification(title: string, body: string): void {
  if (!isNotificationSupported() || Notification.permission !== 'granted') return;
  try {
    new Notification(title, {
      body,
      requireInteraction: true,
      tag: 'leetalarm-active',
    });
  } catch {
    // ignore environments restricting constructors
  }
}
