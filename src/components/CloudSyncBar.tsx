import { Cloud, CloudOff, LogOut, RefreshCw } from 'lucide-react';
import type { User } from 'firebase/auth';

interface CloudSyncBarProps {
  user: User | null;
  authReady: boolean;
  syncState: 'idle' | 'syncing' | 'synced' | 'error';
  syncError: string | null;
  lastSyncedAt: number | null;
  onSignIn: () => void;
  onSignOut: () => void;
  onSyncNow: () => void;
}

export function CloudSyncBar({
  user,
  authReady,
  syncState,
  syncError,
  lastSyncedAt,
  onSignIn,
  onSignOut,
  onSyncNow,
}: CloudSyncBarProps) {
  if (!authReady) {
    return null;
  }

  return (
    <div className="glass-panel rounded-2xl px-4 sm:px-5 py-3.5 sm:py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="flex items-start sm:items-center gap-3 min-w-0 text-xs sm:text-sm">
        {user ? (
          <Cloud className="w-4 h-4 text-[#34D399] shrink-0 mt-0.5 sm:mt-0" />
        ) : (
          <CloudOff className="w-4 h-4 text-white/45 shrink-0 mt-0.5 sm:mt-0" />
        )}
        <div className="min-w-0">
          {user ? (
            <p className="text-white truncate">
              <span className="font-medium">Cloud sync active</span>
              <span className="text-white/55 ml-1.5">
                · {user.email || user.displayName || 'Signed in'}
              </span>
              {syncState === 'syncing' && (
                <span className="text-white/55 ml-1.5">· Syncing…</span>
              )}
              {syncState === 'synced' && lastSyncedAt && (
                <span className="text-white/55 ml-1.5 tabular-nums">
                  · Saved {new Date(lastSyncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              )}
            </p>
          ) : (
            <p className="text-white/65 leading-relaxed">
              Saving locally in this browser. Sign in with Google to sync your alarm, queue, and disarm history across devices.
            </p>
          )}
          {syncError && (
            <p className="text-xs text-amber-300 mt-0.5 truncate">{syncError}</p>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
        {user ? (
          <>
            <button
              type="button"
              onClick={onSyncNow}
              disabled={syncState === 'syncing'}
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 min-h-[40px] sm:min-h-[36px] px-3 py-1.5 text-xs font-medium bg-white/[0.08] hover:bg-white/[0.14] disabled:opacity-60 text-white rounded-lg sm:rounded-md transition-colors whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncState === 'syncing' ? 'animate-spin' : ''}`} />
              Sync now
            </button>
            <button
              type="button"
              onClick={onSignOut}
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 min-h-[40px] sm:min-h-[36px] px-3 py-1.5 text-xs font-medium text-white/60 hover:text-white border border-white/[0.1] sm:border-transparent rounded-lg sm:rounded-md transition-colors whitespace-nowrap cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign out
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={onSignIn}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 min-h-[42px] sm:min-h-[38px] px-4 py-1.5 text-xs font-semibold bg-white text-[#0B0D11] hover:bg-white/90 rounded-lg sm:rounded-md transition-colors whitespace-nowrap cursor-pointer"
          >
            Sign in with Google
          </button>
        )}
      </div>
    </div>
  );
}
