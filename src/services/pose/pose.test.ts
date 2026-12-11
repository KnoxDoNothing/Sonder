import { describe, expect, it } from 'vitest';
import { CommandSmoother, evaluate, framingFromTarget, phoneTiltCommand, presetFraming, type LiveCommand } from './commands';
import { LM, measure, type Landmark } from './geometry';

const ASPECT = 0.75; // 3:4 portrait frame

interface Sk { cx?: number; noseY?: number; shoulderW?: number; shoulderY?: number; hipY?: number; kneeY?: number; ankleY?: number; lean?: number; hide?: number[] }
/** A standing person as 33 landmarks. x is relative to the frame width, y to the frame height. */
function skeleton(o: Sk = {}): Landmark[] {
  const { cx = 0.5, noseY = 0.2, shoulderW = 0.25, shoulderY = 0.3, hipY = 0.55, kneeY = 0.72, ankleY = 0.9, lean = 0, hide = [] } = o;
  const lm: Landmark[] = Array.from({ length: 33 }, () => ({ x: cx, y: 0.5, visibility: 0 }));
  const set = (i: number, x: number, y: number) => { lm[i] = { x, y, visibility: hide.includes(i) ? 0 : 1 }; };
  set(LM.nose, cx, noseY);
  set(LM.leftShoulder, cx - shoulderW / 2, shoulderY - lean / 2);
  set(LM.rightShoulder, cx + shoulderW / 2, shoulderY + lean / 2);
  set(LM.leftHip, cx - shoulderW / 3, hipY);
  set(LM.rightHip, cx + shoulderW / 3, hipY);
  set(LM.leftKnee, cx - shoulderW / 3, kneeY);
  set(LM.rightKnee, cx + shoulderW / 3, kneeY);
  set(LM.leftAnkle, cx - shoulderW / 3, ankleY);
  set(LM.rightAnkle, cx + shoulderW / 3, ankleY);
  return lm;
}
const m = (o: Sk = {}, shot: Parameters<typeof measure>[1]['shotType'] = 'full', mirrored = false) => measure(skeleton(o), { shotType: shot, mirrored, aspect: ASPECT });
const ids = (c: LiveCommand[]) => c.map((x) => x.id);

describe('measure', () => {
  it('measures a centred, fully visible person', () => {
    const r = m()!;
    expect(r.centerX).toBeCloseTo(0.5);
    expect(r.regionVisible).toBe(true);
    expect(r.headInFrame).toBe(true);
    expect(r.headTopY).toBeCloseTo(0.2 - 0.38 * 0.25 * ASPECT, 3);
    expect(r.span).toBeCloseTo(0.9 - r.headTopY!, 5);
    expect(r.shoulderLean).toBeCloseTo(0, 1);
    expect(r.quality).toBe(1);
  });
  it('flips left/right for a mirrored (front camera) preview so positions match what the user sees', () => {
    expect(m({ cx: 0.3 })!.centerX).toBeCloseTo(0.3);
    expect(m({ cx: 0.3 }, 'full', true)!.centerX).toBeCloseTo(0.7);
  });
  it('returns null when there is no measurable person', () => {
    expect(measure(skeleton({ hide: [LM.nose, LM.leftShoulder, LM.rightShoulder] }), { shotType: 'full', mirrored: false, aspect: ASPECT })).toBeNull();
    expect(measure([], { shotType: 'full', mirrored: false, aspect: ASPECT })).toBeNull();
  });
  it('knows when the head is cut off', () => {
    const r = m({ noseY: 0.05 })!;
    expect(r.headTopY).toBeLessThan(0);
    expect(r.headInFrame).toBe(false);
    expect(r.headroom).toBe(0);
  });
  it('knows when the part this shot type needs is not in the frame (feet cut off, or low confidence)', () => {
    expect(m({ ankleY: 1.1 })!.regionVisible).toBe(false);
    expect(m({ hide: [LM.leftAnkle, LM.rightAnkle] })!.regionVisible).toBe(false);
    expect(m({ hide: [LM.leftAnkle] })!.regionVisible).toBe(true); // one visible ankle is enough
  });
  it('uses a different bottom landmark for each shot type', () => {
    expect(m({}, 'closeup')!.span).toBeCloseTo(0.3 - m()!.headTopY!, 5);
    expect(m({}, 'half')!.span).toBeCloseTo(0.55 - m()!.headTopY!, 5);
    expect(m({}, 'threeQuarter')!.span).toBeCloseTo(0.72 - m()!.headTopY!, 5);
  });
  it('measures shoulder lean in the image regardless of which side is lower', () => {
    expect(m({ lean: 0.04 })!.shoulderLean).toBeCloseTo(m({ lean: -0.04 })!.shoulderLean!, 3);
    expect(m({ lean: 0.04 })!.shoulderLean!).toBeGreaterThan(10);
  });
  it('turn ratio shrinks as the shoulders narrow (the body turns away)', () => {
    expect(m({ shoulderW: 0.12 })!.turnRatio!).toBeLessThan(m({ shoulderW: 0.25 })!.turnRatio!);
    expect(m({ hide: [LM.leftHip, LM.rightHip] })!.turnRatio).toBeNull();
  });
});

describe('evaluate (live commands from on-device measurements)', () => {
  const f = presetFraming('full');
  it('asks for the person to step into the frame when nobody is found', () => {
    expect(evaluate(null, f, 'full')).toEqual([{ id: 'no-person', text: '畫面裡看不到她，請她站進畫面', target: 'wife', priority: 0 }]);
  });
  it('says nothing when the framing is already good', () => {
    // Person spanning about 0.8 of the frame height, centred, with some headroom.
    expect(evaluate(m({ noseY: 0.17, ankleY: 0.9 }), f, 'full')).toEqual([]);
  });
  it('reports a cut-off head first, then missing feet', () => {
    expect(ids(evaluate(m({ noseY: 0.05 }), f, 'full'))[0]).toBe('head-cut');
    expect(ids(evaluate(m({ ankleY: 1.1 }), f, 'full'))[0]).toBe('back-up');
    expect(evaluate(m({ ankleY: 1.1 }), f, 'full')[0].text).toContain('腳');
    expect(evaluate(m({ hipY: 1.2 }, 'half'), presetFraming('half'), 'half')[0].text).toContain('腰');
  });
  it('asks to come closer when the person is small and to back up when large', () => {
    expect(ids(evaluate(m({ noseY: 0.4, shoulderY: 0.46, hipY: 0.62, kneeY: 0.72, ankleY: 0.8, shoulderW: 0.12 }), f, 'full'))).toContain('closer');
    const far = evaluate(m({ noseY: 0.3, shoulderY: 0.4, hipY: 0.6, kneeY: 0.75, ankleY: 0.9, shoulderW: 0.1 }), f, 'full');
    expect(ids(far)).toContain('closer');
    const tooBig = evaluate(m({ noseY: 0.45, shoulderY: 0.9, shoulderW: 0.5 }, 'closeup'), presetFraming('closeup'), 'closeup');
    expect(ids(tooBig)).toContain('farther');
  });
  it('tells her which way to move, as seen on the screen', () => {
    expect(ids(evaluate(m({ cx: 0.75 }), f, 'full'))).toContain('move-left');
    expect(ids(evaluate(m({ cx: 0.25 }), f, 'full'))).toContain('move-right');
    expect(ids(evaluate(m({ cx: 0.55 }), f, 'full'))).not.toContain('move-left');
  });
  it('the words match the direction: a person on the right is told "左", a person on the left "右"', () => {
    expect(evaluate(m({ cx: 0.75 }), f, 'full').find((c) => c.id === 'move-left')!.text).toBe('請她往畫面左邊走半步');
    expect(evaluate(m({ cx: 0.25 }), f, 'full').find((c) => c.id === 'move-right')!.text).toBe('請她往畫面右邊走半步');
  });
  it('left/right stays correct on the mirrored front camera (a person at the left of the preview is told to move right)', () => {
    // Unmirrored frame has her at x=0.75; the mirrored preview shows her at the left (0.25).
    expect(ids(evaluate(m({ cx: 0.75 }, 'full', true), f, 'full'))).toContain('move-right');
  });
  it('uses a stricter tolerance when comparing with a measured target photo than with a preset', () => {
    const target = { ...f, source: 'target-photo' as const };
    const slightlyOff = m({ cx: 0.6 });
    expect(ids(evaluate(slightlyOff, f, 'full'))).not.toContain('move-left');
    expect(ids(evaluate(slightlyOff, target, 'full'))).toContain('move-left');
  });
  it('uses "one step" for a big offset and "half a step" for a small one', () => {
    expect(evaluate(m({ cx: 0.62 }), { ...f, source: 'target-photo' }, 'full').find((c) => c.id === 'move-left')!.text).toContain('半步');
    expect(evaluate(m({ cx: 0.9 }), { ...f, source: 'target-photo' }, 'full').find((c) => c.id === 'move-left')!.text).toContain('一步');
  });
  it('flags too little or too much space above the head', () => {
    const fr = { ...f, headroom: 0.1 };
    expect(ids(evaluate(m({ noseY: 0.11, ankleY: 0.9 }), fr, 'full'))).toContain('tilt-up');
    expect(ids(evaluate(m({ noseY: 0.36, shoulderY: 0.42, hipY: 0.6, kneeY: 0.75, ankleY: 0.95 }), fr, 'full'))).toContain('tilt-down');
  });
  it('flags leaning shoulders', () => {
    expect(ids(evaluate(m({ lean: 0.04 }), f, 'full'))).toContain('shoulders');
  });
  it('compares body turn with the target photo only when the target was really measured', () => {
    const target = { ...f, source: 'target-photo' as const, turnRatio: 0.5 };
    expect(ids(evaluate(m({ shoulderW: 0.1 }), target, 'full'))).toContain('turn-front');
    expect(ids(evaluate(m({ shoulderW: 0.4 }), target, 'full'))).toContain('turn-side');
    expect(ids(evaluate(m({ shoulderW: 0.1 }), { ...f, turnRatio: 0.5 }, 'full'))).not.toContain('turn-front');
  });
  it('orders commands by importance', () => {
    const c = evaluate(m({ cx: 0.85, noseY: 0.05 }), f, 'full');
    expect(c.map((x) => x.priority)).toEqual([...c.map((x) => x.priority)].sort((a, b) => a - b));
    expect(c[0].id).toBe('head-cut');
  });
});

describe('framingFromTarget', () => {
  it('falls back to the preset when the target could not be measured or measured badly', () => {
    expect(framingFromTarget(null, 'half')).toEqual(presetFraming('half'));
    expect(framingFromTarget({ ...m()!, quality: 0.3 }, 'half')).toEqual(presetFraming('half'));
  });
  it('uses the measured composition of the target photo', () => {
    const fr = framingFromTarget(m({ cx: 0.35 }), 'full');
    expect(fr.source).toBe('target-photo');
    expect(fr.centerX).toBeCloseTo(0.35);
    expect(fr.span).toBeCloseTo(m()!.span!);
  });
  it('rejects an absurd measured span and an absurd headroom', () => {
    const base = m()!;
    expect(framingFromTarget({ ...base, span: 0.02 }, 'full').span).toBe(presetFraming('full').span);
    expect(framingFromTarget({ ...base, headroom: 0.9 }, 'full').headroom).toBe(0.4);
  });
});

describe('phoneTiltCommand', () => {
  it('stays quiet when level, says which way to turn otherwise, and ignores bad readings', () => {
    expect(phoneTiltCommand(1)).toBeNull();
    expect(phoneTiltCommand(null)).toBeNull();
    expect(phoneTiltCommand(NaN)).toBeNull();
    expect(phoneTiltCommand(8)!.text).toContain('左');
    expect(phoneTiltCommand(-8)!.text).toContain('右');
  });
});

describe('CommandSmoother', () => {
  const c = (id: string, priority = 3): LiveCommand => ({ id, text: id, target: 'husband', priority });
  const feed = (s: CommandSmoother, frames: LiveCommand[][]) => frames.map((f) => ids(s.push(f)));
  it('does not show a command that appears for only a moment', () => {
    const s = new CommandSmoother();
    expect(feed(s, [[c('a')], [], [c('a')], [], [], []]).flat()).toEqual([]);
  });
  it('shows a command once it is consistent, and keeps it through brief gaps', () => {
    const s = new CommandSmoother();
    const out = feed(s, [[c('a')], [c('a')], [c('a')], [c('a')], [], [], [c('a')]]);
    expect(out[3]).toEqual(['a']);
    expect(out[5]).toEqual(['a']);
    expect(out[6]).toEqual(['a']);
  });
  it('drops a command after it has been gone for several frames', () => {
    const s = new CommandSmoother();
    feed(s, [[c('a')], [c('a')], [c('a')], [c('a')]]);
    const out = feed(s, [[], [], [], []]);
    expect(out[3]).toEqual([]);
  });
  it('shows at most two commands, most important first', () => {
    const s = new CommandSmoother();
    const f = [c('x', 5), c('y', 1), c('z', 3)];
    const out = feed(s, [f, f, f, f]);
    expect(out[3]).toEqual(['y', 'z']);
  });
  it('reset forgets everything', () => {
    const s = new CommandSmoother();
    feed(s, [[c('a')], [c('a')], [c('a')], [c('a')]]);
    s.reset();
    expect(ids(s.push([]))).toEqual([]);
  });
});
