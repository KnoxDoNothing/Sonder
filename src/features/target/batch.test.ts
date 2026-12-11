import { describe, expect, it, vi } from 'vitest';
import { runBatch, type BatchItem } from './batch';
import type { TargetFailure } from './types';

type Out = Awaited<ReturnType<BatchItem['run']>>;
const item = (key: string, outs: Out[], ready = false): BatchItem & { run: ReturnType<typeof vi.fn> } => {
  let i = 0;
  const run = vi.fn(async () => outs[Math.min(i++, outs.length - 1)]);
  return { key, isReady: () => ready, run };
};
const ok: Out = { status: 'ready' };
const fail = (reason: TargetFailure): Out => ({ status: 'failed', reason });
const opts = () => ({ sleep: vi.fn(async () => {}), gapMs: 100, busyWaitMs: 5000 });

describe('runBatch', () => {
  it('skips tasks that already have a picture and generates the rest, one at a time', async () => {
    const a = item('a', [ok], true), b = item('b', [ok]), c = item('c', [ok]);
    const o = opts();
    const progress: number[] = [];
    const r = await runBatch([a, b, c], { ...o, onProgress: (p) => progress.push(p.done) });
    expect(a.run).not.toHaveBeenCalled();
    expect([b.run.mock.calls.length, c.run.mock.calls.length]).toEqual([1, 1]);
    expect(r).toMatchObject({ total: 3, done: 3, generated: 2, failed: [], stopped: null, current: null });
    expect(progress.at(-1)).toBe(3);
    expect(o.sleep).toHaveBeenCalledTimes(1); // gap only BETWEEN two generations
    expect(o.sleep).toHaveBeenCalledWith(100);
  });
  it('a failure that would repeat for every task stops the run and says why', async () => {
    for (const reason of ['consent', 'not-configured', 'network', 'daily-cap', 'quota'] as const) {
      const a = item('a', [fail(reason)]), b = item('b', [ok]);
      const r = await runBatch([a, b], opts());
      expect(r.stopped).toBe(reason);
      expect(b.run).not.toHaveBeenCalled();
      expect(r.generated).toBe(0);
    }
  });
  it('a one-off failure is recorded and the run goes on', async () => {
    const a = item('a', [fail('refused')]), b = item('b', [ok]), c = item('c', [fail('invalid-image')]);
    const r = await runBatch([a, b, c], opts());
    expect(r.stopped).toBeNull();
    expect(r.generated).toBe(1);
    expect(r.failed).toEqual([{ key: 'a', reason: 'refused' }, { key: 'c', reason: 'invalid-image' }]);
    expect(r.done).toBe(3);
  });
  it('"busy" waits once and retries that task; a second "busy" counts as a failure', async () => {
    const a = item('a', [fail('busy'), ok]);
    const o = opts();
    expect((await runBatch([a], o)).generated).toBe(1);
    expect(a.run).toHaveBeenCalledTimes(2);
    expect(o.sleep).toHaveBeenCalledWith(5000);
    const b = item('b', [fail('busy')]);
    const r = await runBatch([b], opts());
    expect(b.run).toHaveBeenCalledTimes(2);
    expect(r.failed).toEqual([{ key: 'b', reason: 'busy' }]);
  });
  it('cancelling stops before the next task and reports "cancelled"', async () => {
    const ac = new AbortController();
    const a = item('a', [ok]);
    a.run.mockImplementation(async () => { ac.abort(); return ok; });
    const b = item('b', [ok]);
    const r = await runBatch([a, b], { ...opts(), signal: ac.signal });
    expect(r.stopped).toBe('cancelled');
    expect(b.run).not.toHaveBeenCalled();
    expect(r.generated).toBe(0); // the result that arrived after cancelling is not counted as done work
  });
  it('already cancelled: nothing runs', async () => {
    const ac = new AbortController();
    ac.abort();
    const a = item('a', [ok]);
    expect((await runBatch([a], { ...opts(), signal: ac.signal })).stopped).toBe('cancelled');
    expect(a.run).not.toHaveBeenCalled();
  });
  it('an empty list or all-ready list finishes immediately', async () => {
    expect(await runBatch([], opts())).toMatchObject({ total: 0, done: 0, stopped: null });
    const r = await runBatch([item('a', [ok], true)], opts());
    expect(r).toMatchObject({ done: 1, generated: 0 });
  });
});
