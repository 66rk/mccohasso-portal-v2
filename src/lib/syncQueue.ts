import { supabase } from './supabase';

export interface PendingOp {
  id: string;
  table: string;
  op: 'insert' | 'update';
  payload: Record<string, unknown>;
  matchCol?: string;
  matchVal?: string;
  retries: number;
  lastError?: string;
  createdAt: string;
}

const QUEUE_KEY = 'MCCOHASSO_PENDING_QUEUE_V1';
const META_KEY = 'MCCOHASSO_SYNC_META_V1';

export function readQueue(): PendingOp[] {
  try {
    return JSON.parse(localStorage.getItem(QUEUE_KEY) || '[]');
  } catch {
    return [];
  }
}

export function writeQueue(queue: PendingOp[]): void {
  localStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
}

export function enqueueOp(op: Omit<PendingOp, 'id' | 'retries' | 'createdAt'>): PendingOp[] {
  const q = readQueue();
  q.unshift({
    ...op,
    id: 'Q-' + crypto.randomUUID().slice(0, 8),
    retries: 0,
    createdAt: new Date().toISOString()
  });
  writeQueue(q);
  return q;
}

export function readLastSyncTime(): string | null {
  return localStorage.getItem(META_KEY);
}

export async function flushQueue(): Promise<{ remaining: number; synced: number }> {
  const q = readQueue();
  if (!q.length) return { remaining: 0, synced: 0 };

  const kept: PendingOp[] = [];
  let synced = 0;

  for (const item of q) {
    try {
      if (item.op === 'insert') {
        const { error } = await supabase.from(item.table).insert(item.payload);
        if (error) throw error;
      } else if (item.op === 'update' && item.matchCol && item.matchVal) {
        const { error } = await supabase.from(item.table).update(item.payload).eq(item.matchCol, item.matchVal);
        if (error) throw error;
      }
      synced++;
    } catch (e: unknown) {
      kept.push({
        ...item,
        retries: item.retries + 1,
        lastError: e instanceof Error ? e.message : 'Sync failed'
      });
    }
  }

  writeQueue(kept);
  if (synced > 0) {
    localStorage.setItem(META_KEY, new Date().toLocaleString());
  }
  return { remaining: kept.length, synced };
}
