import type { ShotType } from '@/types/content';
import { REGION, type PoseMetrics } from './geometry';

/** Expected composition: measured from the target photo when possible, otherwise a preset for the shot type. */
export interface Framing {
  centerX: number;
  span: number;
  headroom: number;
  turnRatio: number | null;
  source: 'target-photo' | 'preset';
}

export const PRESET: Record<ShotType, { span: number; headroom: number }> = {
  closeup: { span: 0.45, headroom: 0.08 },
  half: { span: 0.7, headroom: 0.07 },
  threeQuarter: { span: 0.8, headroom: 0.06 },
  full: { span: 0.82, headroom: 0.06 },
  wide: { span: 0.3, headroom: 0.25 },
};

export const presetFraming = (shot: ShotType): Framing => ({ centerX: 0.5, ...PRESET[shot], turnRatio: null, source: 'preset' });

/** Turns a measurement of the TARGET photo into expected framing. A bad measurement falls back to the preset, per field. */
export function framingFromTarget(m: PoseMetrics | null, shot: ShotType): Framing {
  const p = presetFraming(shot);
  if (!m || m.quality < 0.6) return p;
  return {
    centerX: m.centerX,
    span: m.span != null && m.span > 0.1 && m.span < 1 ? m.span : p.span,
    headroom: m.headroom != null ? Math.min(m.headroom, 0.4) : p.headroom,
    turnRatio: m.turnRatio,
    source: m.span != null ? 'target-photo' : 'preset',
  };
}

export interface LiveCommand {
  id: string;
  text: string;
  target: 'husband' | 'wife';
  /** Lower = more important. */
  priority: number;
}

const POS_TOL = { 'target-photo': 0.08, preset: 0.12 } as const;

/**
 * Turns one frame's measurements into simple commands, most important first.
 * Only things a 2D pose can really tell: is the person there, are they cut off, how big, where, how much space above the head.
 * Light direction, background, camera height and exact pose need the AI deep check and are NOT guessed here.
 */
export function evaluate(m: PoseMetrics | null, framing: Framing, shot: ShotType): LiveCommand[] {
  if (!m) return [{ id: 'no-person', text: '畫面裡看不到她，請她站進畫面', target: 'wife', priority: 0 }];

  const out: LiveCommand[] = [];
  const region = REGION[shot];

  if (!m.headInFrame) out.push({ id: 'head-cut', text: '頭被切到了，手機往上抬或退後一步', target: 'husband', priority: 1 });
  else if (!m.regionVisible) out.push({ id: 'back-up', text: `${region.name}沒拍到，退後一步`, target: 'husband', priority: 1 });

  if (m.span != null && m.regionVisible && m.headInFrame) {
    const r = m.span / framing.span;
    if (r < 0.8) out.push({ id: 'closer', text: r < 0.6 ? '再靠近兩步' : '再靠近一步', target: 'husband', priority: 3 });
    else if (r > 1.25) out.push({ id: 'farther', text: r > 1.5 ? '再退後兩步' : '再退後一步', target: 'husband', priority: 3 });
  }

  const dx = m.centerX - framing.centerX;
  const tol = POS_TOL[framing.source];
  if (Math.abs(dx) > tol) {
    // dx > 0: the person is right of where they should be, so they move left (as seen on the screen).
    const far = Math.abs(dx) > tol * 2.2;
    out.push({ id: dx > 0 ? 'move-left' : 'move-right', text: `請她往畫面${dx > 0 ? '左' : '右'}邊走${far ? '一步' : '半步'}`, target: 'wife', priority: 2 });
  }

  if (m.headroom != null && m.headInFrame) {
    const diff = m.headroom - framing.headroom;
    if (diff < -0.05) out.push({ id: 'tilt-up', text: '頭頂太貼近上緣，手機往上抬一點', target: 'husband', priority: 4 });
    else if (diff > 0.1) out.push({ id: 'tilt-down', text: '頭上空太多，手機往下壓一點', target: 'husband', priority: 4 });
  }

  if (m.shoulderLean != null && m.shoulderLean > 6) out.push({ id: 'shoulders', text: '請她肩膀放平，不要歪一邊', target: 'wife', priority: 5 });

  if (framing.source === 'target-photo' && framing.turnRatio != null && m.turnRatio != null) {
    const r = m.turnRatio / framing.turnRatio;
    if (r < 0.75) out.push({ id: 'turn-front', text: '請她身體再轉正一點', target: 'wife', priority: 5 });
    else if (r > 1.35) out.push({ id: 'turn-side', text: '請她身體再側一點', target: 'wife', priority: 5 });
  }

  return out.sort((a, b) => a.priority - b.priority);
}

/** Phone roll (rotation around the lens axis, from the device sensor), in degrees. 0 = level, in portrait. */
export function phoneTiltCommand(rollDeg: number | null): LiveCommand | null {
  if (rollDeg == null || !Number.isFinite(rollDeg)) return null;
  if (Math.abs(rollDeg) < 3) return null;
  return { id: 'phone-tilt', text: rollDeg > 0 ? '手機往左轉正一點' : '手機往右轉正一點', target: 'husband', priority: 2 };
}

/**
 * Keeps the screen and the voice calm: a command is shown only after it was the top one in most recent frames, and a shown
 * command stays until it has been absent for several frames. Returns at most `max` commands.
 */
export class CommandSmoother {
  private history: string[][] = [];
  private shown: LiveCommand[] = [];
  private lastSeen = new Map<string, LiveCommand>();

  constructor(private opts: { window?: number; enter?: number; exitMisses?: number; max?: number } = {}) {}

  push(frame: LiveCommand[]): LiveCommand[] {
    const window = this.opts.window ?? 6;
    const enter = this.opts.enter ?? 4;
    const exitMisses = this.opts.exitMisses ?? 4;
    const max = this.opts.max ?? 2;

    for (const c of frame) this.lastSeen.set(c.id, c);
    this.history.push(frame.map((c) => c.id));
    if (this.history.length > window) this.history.shift();

    const count = (id: string) => this.history.filter((h) => h.includes(id)).length;
    const misses = (id: string) => {
      let n = 0;
      for (let i = this.history.length - 1; i >= 0 && !this.history[i].includes(id); i--) n++;
      return n;
    };

    const still = this.shown.filter((c) => misses(c.id) < exitMisses);
    const candidates = [...this.lastSeen.keys()].filter((id) => !still.some((c) => c.id === id) && count(id) >= enter);
    const added = candidates.map((id) => this.lastSeen.get(id) as LiveCommand);
    this.shown = [...still, ...added].sort((a, b) => a.priority - b.priority).slice(0, max);
    // Forget commands that left the window, so memory stays bounded.
    for (const id of [...this.lastSeen.keys()]) if (!this.shown.some((c) => c.id === id) && count(id) === 0) this.lastSeen.delete(id);
    return this.shown;
  }

  reset() {
    this.history = [];
    this.shown = [];
    this.lastSeen.clear();
  }
}
