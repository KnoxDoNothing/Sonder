import type { TargetFailure } from './types';

export interface BatchItem {
  key: string;
  /** True when this task already has a usable picture (it is skipped). */
  isReady(): boolean;
  /** Tries to get the picture; returns how it ended. */
  run(): Promise<{ status: 'ready' } | { status: 'failed'; reason: TargetFailure } | { status: 'other' }>;
}

export type BatchStop = 'consent' | 'not-configured' | 'network' | 'daily-cap' | 'quota' | 'cancelled';

export interface BatchProgress {
  total: number;
  /** Items finished (ready, skipped or failed). */
  done: number;
  current: string | null;
  generated: number;
  failed: { key: string; reason: TargetFailure }[];
}

export interface BatchResult extends BatchProgress {
  /** Why the run ended early; null = went through every item. */
  stopped: BatchStop | null;
}

/** When one of these happens every following item would fail the same way, so the run stops instead of burning requests. */
const STOPS: ReadonlySet<TargetFailure> = new Set(['consent', 'not-configured', 'network', 'daily-cap', 'quota']);

export interface BatchOptions {
  signal?: AbortSignal;
  sleep(ms: number): Promise<void>;
  onProgress?(p: BatchProgress): void;
  /** Pause between two generations (be gentle with a free allowance). */
  gapMs?: number;
  /** Pause before the single retry after "busy". */
  busyWaitMs?: number;
}

/**
 * Gets reference pictures for many tasks, one at a time. One at a time on purpose: the server limits requests per hour and the
 * free image allowance is small, and a failure that affects everything (no network, quota used up, not configured) stops the run.
 */
export async function runBatch(items: readonly BatchItem[], opts: BatchOptions): Promise<BatchResult> {
  const gap = opts.gapMs ?? 1500;
  const busyWait = opts.busyWaitMs ?? 10_000;
  const p: BatchProgress = { total: items.length, done: 0, current: null, generated: 0, failed: [] };
  const emit = () => opts.onProgress?.({ ...p, failed: [...p.failed] });
  const finish = (stopped: BatchStop | null): BatchResult => { p.current = null; emit(); return { ...p, failed: [...p.failed], stopped }; };

  let first = true;
  for (const item of items) {
    if (opts.signal?.aborted) return finish('cancelled');
    if (item.isReady()) { p.done++; emit(); continue; }

    if (!first) await opts.sleep(gap);
    first = false;
    if (opts.signal?.aborted) return finish('cancelled');

    p.current = item.key;
    emit();
    let out = await item.run();
    if (out.status === 'failed' && out.reason === 'busy') {
      await opts.sleep(busyWait);
      if (opts.signal?.aborted) return finish('cancelled');
      out = await item.run();
    }
    if (opts.signal?.aborted) return finish('cancelled');

    if (out.status === 'ready') p.generated++;
    else if (out.status === 'failed') {
      if (STOPS.has(out.reason)) return finish(out.reason as BatchStop);
      p.failed.push({ key: item.key, reason: out.reason });
    }
    p.done++;
    emit();
  }
  return finish(null);
}
