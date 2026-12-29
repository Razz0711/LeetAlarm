import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { AlarmConfig, DisarmLogEntry, ProblemMode, QueueItem, SoundId } from '../types.ts';
import { OperationType, db, handleFirestoreError } from './firebase.ts';

const USERNAME_SANITIZE_RE = /[^a-zA-Z0-9_-]/g;
const SLUG_SANITIZE_RE = /[^a-z0-9-]/g;

function sanitizeUsername(raw: string): string {
  return raw.trim().replace(USERNAME_SANITIZE_RE, '').slice(0, 64);
}

function sanitizeSlug(raw: string): string {
  return raw.trim().toLowerCase().replace(SLUG_SANITIZE_RE, '').slice(0, 128);
}

function sanitizeDocId(raw: string): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 120);
  return cleaned || 'item';
}

export interface CloudSnapshot {
  settings: Partial<AlarmConfig> | null;
  queue: QueueItem[] | null;
  history: DisarmLogEntry[];
}

export async function loadUserCloudData(uid: string): Promise<CloudSnapshot> {
  const settingsPath = `users/${uid}/alarmSettings/current`;
  let settings: Partial<AlarmConfig> | null = null;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'alarmSettings', 'current'));
    if (snap.exists()) {
      const d = snap.data() as Record<string, unknown>;
      settings = {
        username: typeof d.username === 'string' ? d.username : '',
        slug: typeof d.slug === 'string' ? d.slug : 'two-sum',
        problemInput: typeof d.slug === 'string' ? d.slug : 'two-sum',
        problemMode: (['single', 'daily', 'queue'].includes(String(d.problemMode))
          ? d.problemMode
          : 'single') as ProblemMode,
        hour: typeof d.hour === 'number' ? Math.max(0, Math.min(23, Math.floor(d.hour))) : 7,
        minute: typeof d.minute === 'number' ? Math.max(0, Math.min(59, Math.floor(d.minute))) : 0,
        days: Array.isArray(d.days)
          ? d.days.filter((x): x is number => typeof x === 'number' && x >= 0 && x <= 6).slice(0, 7)
          : [0, 1, 2, 3, 4, 5, 6],
        armed: Boolean(d.armed),
        strictMode: Boolean(d.strictMode),
        keepAwake: Boolean(d.keepAwake),
        soundId: (['pulse', 'escalate', 'square', 'radar'].includes(String(d.soundId))
          ? d.soundId
          : 'pulse') as SoundId,
        volume: typeof d.volume === 'number' ? Math.max(0, Math.min(1, d.volume)) : 0.85,
      };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, settingsPath);
  }

  const queuePath = `users/${uid}/queueItems`;
  let queue: QueueItem[] | null = null;
  try {
    const q = query(
      collection(db, 'users', uid, 'queueItems'),
      where('ownerId', '==', uid),
      limit(100)
    );
    const snap = await getDocs(q);
    if (!snap.empty) {
      queue = snap.docs
        .map((docSnap) => {
          const d = docSnap.data() as Record<string, unknown>;
          return {
            slug: String(d.slug || docSnap.id),
            title: String(d.title || docSnap.id),
            solved: Boolean(d.solved),
            position: typeof d.position === 'number' ? d.position : 0,
          };
        })
        .sort((a, b) => a.position - b.position)
        .map(({ slug, title, solved }) => ({ slug, title, solved }));
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, queuePath);
  }

  const logsPath = `users/${uid}/disarmLogs`;
  let history: DisarmLogEntry[] = [];
  try {
    const q = query(
      collection(db, 'users', uid, 'disarmLogs'),
      where('ownerId', '==', uid),
      limit(100)
    );
    const snap = await getDocs(q);
    history = snap.docs
      .map((docSnap) => {
        const d = docSnap.data() as Record<string, unknown>;
        const outcome: DisarmLogEntry['outcome'] =
          d.outcome === 'solved' || d.outcome === 'offline-unlock'
            ? d.outcome
            : 'override';
        return {
          id: docSnap.id,
          slug: String(d.slug || ''),
          title: String(d.title || ''),
          username: String(d.username || ''),
          startedAt: Number(d.startedAt || 0),
          endedAt: Number(d.endedAt || 0),
          durationSec: Number(d.durationSec || 0),
          outcome,
          isTest: Boolean(d.isTest),
          lang: typeof d.lang === 'string' ? d.lang : null,
        };
      })
      .sort((a, b) => b.endedAt - a.endedAt)
      .slice(0, 50);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, logsPath);
  }

  return { settings, queue, history };
}

export async function saveAlarmSettings(uid: string, cfg: AlarmConfig): Promise<void> {
  const path = `users/${uid}/alarmSettings/current`;
  const ref = doc(db, 'users', uid, 'alarmSettings', 'current');
  const fields = {
    username: sanitizeUsername(cfg.username),
    slug: sanitizeSlug(cfg.slug),
    problemMode: cfg.problemMode,
    hour: Math.max(0, Math.min(23, Math.floor(cfg.hour))),
    minute: Math.max(0, Math.min(59, Math.floor(cfg.minute))),
    days: Array.from(new Set(cfg.days.filter((d) => d >= 0 && d <= 6)))
      .sort((a, b) => a - b)
      .slice(0, 7),
    armed: Boolean(cfg.armed),
    strictMode: Boolean(cfg.strictMode),
    keepAwake: Boolean(cfg.keepAwake),
    soundId: cfg.soundId,
    volume: Math.max(0, Math.min(1, Number(cfg.volume) || 0)),
    updatedAt: serverTimestamp(),
  };

  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, fields);
    } else {
      await setDoc(ref, {
        ownerId: uid,
        ...fields,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncQueueItems(uid: string, queue: QueueItem[]): Promise<void> {
  const path = `users/${uid}/queueItems`;
  try {
    const existingSnap = await getDocs(
      query(collection(db, 'users', uid, 'queueItems'), where('ownerId', '==', uid), limit(100))
    );
    const desiredIds = new Set<string>();
    const boundedQueue = queue.slice(0, 50);
    const batch = writeBatch(db);

    boundedQueue.forEach((item, index) => {
      const slug = sanitizeSlug(item.slug);
      if (!slug) return;
      const docId = sanitizeDocId(slug);
      desiredIds.add(docId);
      const ref = doc(db, 'users', uid, 'queueItems', docId);
      const exists = existingSnap.docs.some((d) => d.id === docId);
      const payload = {
        slug,
        title: (item.title || slug).trim().slice(0, 160),
        solved: Boolean(item.solved),
        position: Math.max(0, Math.min(10000, index)),
        updatedAt: serverTimestamp(),
      };
      if (exists) {
        batch.update(ref, payload);
      } else {
        batch.set(ref, {
          ownerId: uid,
          ...payload,
          createdAt: serverTimestamp(),
        });
      }
    });

    for (const existingDoc of existingSnap.docs) {
      if (!desiredIds.has(existingDoc.id)) {
        batch.delete(existingDoc.ref);
      }
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function appendDisarmLog(uid: string, entry: DisarmLogEntry): Promise<void> {
  const docId = sanitizeDocId(entry.id);
  const path = `users/${uid}/disarmLogs/${docId}`;
  const slug = sanitizeSlug(entry.slug) || 'unknown';
  const username = sanitizeUsername(entry.username) || 'unknown';
  try {
    await setDoc(doc(db, 'users', uid, 'disarmLogs', docId), {
      ownerId: uid,
      slug,
      title: (entry.title || slug).trim().slice(0, 160),
      username,
      startedAt: Math.max(0, Math.floor(entry.startedAt)),
      endedAt: Math.max(Math.floor(entry.startedAt), Math.floor(entry.endedAt)),
      durationSec: Math.max(0, Math.min(86400, Math.floor(entry.durationSec))),
      outcome: entry.outcome,
      isTest: Boolean(entry.isTest),
      lang: entry.lang ? entry.lang.trim().slice(0, 40) : null,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function clearDisarmLogs(uid: string): Promise<void> {
  const path = `users/${uid}/disarmLogs`;
  try {
    const snap = await getDocs(
      query(collection(db, 'users', uid, 'disarmLogs'), where('ownerId', '==', uid), limit(100))
    );
    await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
