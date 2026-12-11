import { describe, expect, it } from 'vitest';
import { AutoShutter, ReadyTracker } from './ready';

const ok = { personVisible: true, shownIds: [] as string[] };

describe('ReadyTracker', () => {
  it('becomes ready only after the condition held for the whole time', () => {
    const t = new ReadyTracker(1500);
    expect(t.push(0, ok)).toBe(false);
    expect(t.push(1499, ok)).toBe(false);
    expect(t.push(1500, ok)).toBe(true);
    expect(t.push(3000, ok)).toBe(true);
  });
  it('starts over when anything breaks the condition', () => {
    const t = new ReadyTracker(1000);
    t.push(0, ok);
    expect(t.push(900, { ...ok, shownIds: ['move-left'] })).toBe(false);
    expect(t.push(1000, ok)).toBe(false); // only just restarted
    expect(t.push(2000, ok)).toBe(true);
    expect(t.push(2100, { personVisible: false, shownIds: [] })).toBe(false);
    expect(t.push(2200, ok)).toBe(false);
  });
  it('is not ready without a person, even when no commands show', () => {
    const t = new ReadyTracker(0);
    expect(t.push(10, { personVisible: false, shownIds: [] })).toBe(false);
  });
  it('ignores brightness advice but not phone tilt or framing', () => {
    const t = new ReadyTracker(0);
    expect(t.push(1, { personVisible: true, shownIds: ['light-dark', 'light-back'] })).toBe(true);
    expect(t.push(2, { personVisible: true, shownIds: ['phone-tilt'] })).toBe(false);
    expect(t.push(3, { personVisible: true, shownIds: ['light-dark', 'closer'] })).toBe(false);
  });
  it('reset clears the wait', () => {
    const t = new ReadyTracker(1000);
    t.push(0, ok); t.reset();
    expect(t.push(1000, ok)).toBe(false);
  });
});

describe('AutoShutter', () => {
  it('a fresh start never shoots straight away, even if the person is already in place', () => {
    const a = new AutoShutter(2000);
    expect(a.shouldFire(0, true, true, false)).toBe(false);
    expect(a.shouldFire(5000, true, true, false)).toBe(false);
  });
  it('never fires while disabled, and is not armed when switched on in the middle of a ready period', () => {
    const a = new AutoShutter(2000);
    expect(a.shouldFire(0, true, false, false)).toBe(false);
    expect(a.shouldFire(10, true, true, false)).toBe(false); // was switched on while already ready: wait for a new period
  });
  it('fires once per ready period, then needs the person to leave and come back', () => {
    const a = new AutoShutter(2000);
    a.shouldFire(0, true, false, false);
    a.shouldFire(100, false, true, false); // not ready (starts the re-arm timer)
    expect(a.shouldFire(2200, false, true, false)).toBe(false); // re-armed here
    expect(a.shouldFire(2300, true, true, false)).toBe(true);
    expect(a.shouldFire(2400, true, true, false)).toBe(false);
    expect(a.shouldFire(9000, true, true, false)).toBe(false); // still the same ready period
    expect(a.shouldFire(9100, false, true, false)).toBe(false);
    expect(a.shouldFire(11200, false, true, false)).toBe(false);
    expect(a.shouldFire(11300, true, true, false)).toBe(true);
  });
  it('a brief wobble shorter than the re-arm time does not allow a second shot', () => {
    const a = new AutoShutter(2000);
    a.shouldFire(0, false, true, false);
    a.shouldFire(2100, false, true, false);
    expect(a.shouldFire(2200, true, true, false)).toBe(true);
    a.shouldFire(2300, false, true, false);
    expect(a.shouldFire(3000, true, true, false)).toBe(false);
  });
  it('does not fire (and does not spend the arm) while blocked', () => {
    const a = new AutoShutter(1000);
    a.shouldFire(0, false, true, false);
    a.shouldFire(1100, false, true, false);
    expect(a.shouldFire(1200, true, true, true)).toBe(false);
    expect(a.shouldFire(1300, true, true, false)).toBe(true);
  });
  it('reset waits for a new ready period', () => {
    const a = new AutoShutter(1000);
    a.shouldFire(0, false, true, false); a.shouldFire(1100, false, true, false);
    a.reset();
    expect(a.shouldFire(1200, true, true, false)).toBe(false);
  });
});
