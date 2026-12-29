/** Accepts a full LeetCode problem URL, slug, or title. Matches Alarm.kt toSlug(). */
export function toSlug(text: string): string {
  const trimmed = text.trim();
  const afterProblems = trimmed.includes('/problems/')
    ? trimmed.split('/problems/')[1] ?? ''
    : trimmed;
  const beforeSlash = afterProblems.split('/')[0] ?? '';
  const beforeQuery = beforeSlash.split('?')[0] ?? '';
  const beforeHash = beforeQuery.split('#')[0] ?? '';
  return beforeHash
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 128);
}

export function slugToTitle(slug: string): string {
  if (!slug) return '';
  return slug
    .split('-')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export function formatTime12h(hour24: number, minute: number): { main: string; period: string } {
  const period = hour24 >= 12 ? 'PM' : 'AM';
  const h = hour24 % 12 || 12;
  return {
    main: `${String(h).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
    period,
  };
}

export function formatCountdown(targetDate: Date | null, now: Date): string {
  if (!targetDate) return 'Not scheduled';
  const diffMs = targetDate.getTime() - now.getTime();
  if (diffMs <= 0) return 'Ringing now';
  const totalSec = Math.floor(diffMs / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h ${mins}m`;
  if (mins > 0) return `${mins}m ${totalSec % 60}s`;
  return `${totalSec}s`;
}

export function getNextAlarmDate(hour: number, minute: number, days: number[], now: Date): Date | null {
  if (days.length === 0) return null;
  for (let offset = 0; offset <= 7; offset++) {
    const candidate = new Date(now);
    candidate.setDate(now.getDate() + offset);
    candidate.setHours(hour, minute, 0, 0);
    if (candidate.getTime() > now.getTime() && days.includes(candidate.getDay())) {
      return candidate;
    }
  }
  return null;
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function formatRelativeTime(unixSec: number): string {
  const diff = Math.floor(Date.now() / 1000) - unixSec;
  if (diff < 60) return `${Math.max(1, diff)}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  const days = Math.floor(diff / 86400);
  return days === 1 ? '1 day ago' : `${days} days ago`;
}

export const DAY_LABELS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
export const DAY_FULL = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
