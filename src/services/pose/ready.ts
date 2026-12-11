/** Ids of commands that are only advice about brightness; they never decide whether the pose is "in place". */
const isLight = (id: string) => id.startsWith('light-');

export interface ReadyInput {
  /** The pose model found a person in this frame. */
  personVisible: boolean;
  /** Ids of the commands currently shown to the user (after smoothing). */
  shownIds: string[];
}

/**
 * "Pose in place": a person is visible and no framing/position command is showing, continuously for `holdMs`.
 * Any frame that breaks the condition starts the wait over. Pure and clock-driven so it can be tested.
 */
export class ReadyTracker {
  private since: number | null = null;
  constructor(private holdMs = 1500) {}

  /** Returns true once the condition has held for `holdMs`. */
  push(nowMs: number, input: ReadyInput): boolean {
    const ok = input.personVisible && input.shownIds.every(isLight);
    if (!ok) { this.since = null; return false; }
    this.since ??= nowMs;
    return nowMs - this.since >= this.holdMs;
  }
  reset() { this.since = null; }
}

/**
 * Decides when the optional auto-shutter may start its countdown. It fires at most once per "in place" period: the person has
 * to leave the ready state for `rearmMs` (move, or the commands come back) before it can fire again. Off by default.
 */
export class AutoShutter {
  private armed = false; // a fresh start never shoots until the person has been "not in place" once
  private notReadySince: number | null = null;
  constructor(private rearmMs = 2500) {}

  /** `enabled` is the user's setting; `blocked` is anything that must stop a shot now (busy, countdown, a dialog). */
  shouldFire(nowMs: number, ready: boolean, enabled: boolean, blocked: boolean): boolean {
    if (!enabled) { this.armed = false; this.notReadySince = null; return false; }
    if (!ready) {
      this.notReadySince ??= nowMs;
      if (nowMs - this.notReadySince >= this.rearmMs) this.armed = true;
      return false;
    }
    this.notReadySince = null;
    if (blocked || !this.armed) return false;
    this.armed = false;
    return true;
  }
  /** Back from the preview or a retake: wait for the next real "in place" period. */
  reset() { this.armed = false; this.notReadySince = null; }
}
