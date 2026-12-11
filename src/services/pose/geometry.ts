import type { ShotType } from '@/types/content';

/** MediaPipe pose landmark, normalised 0..1 over the video frame (x right, y down). */
export interface Landmark {
  x: number;
  y: number;
  z?: number;
  visibility?: number;
}

export const LM = {
  nose: 0, leftEye: 2, rightEye: 5, leftEar: 7, rightEar: 8,
  leftShoulder: 11, rightShoulder: 12, leftHip: 23, rightHip: 24,
  leftKnee: 25, rightKnee: 26, leftAnkle: 27, rightAnkle: 28,
} as const;

/** Where a shot type should end at the bottom: the lowest body part that must be inside the frame. */
export const REGION: Record<ShotType, { name: string; ids: [number, number] }> = {
  closeup: { name: '肩膀', ids: [LM.leftShoulder, LM.rightShoulder] },
  half: { name: '腰', ids: [LM.leftHip, LM.rightHip] },
  threeQuarter: { name: '膝蓋', ids: [LM.leftKnee, LM.rightKnee] },
  full: { name: '腳', ids: [LM.leftAnkle, LM.rightAnkle] },
  wide: { name: '腳', ids: [LM.leftAnkle, LM.rightAnkle] },
};

/**
 * Everything measured from ONE frame, in DISPLAY coordinates (already flipped when the preview is mirrored), as fractions of
 * the frame. These are 2D image measurements, not 3D body angles.
 */
export interface PoseMetrics {
  /** Horizontal centre of the shoulders (or nose when shoulders are not visible). 0 = left edge of what the user sees. */
  centerX: number;
  /** Estimated top of the head, as a fraction of frame height from the top. Null when it cannot be estimated. */
  headTopY: number | null;
  /** headTopY clamped at 0, i.e. the empty space above the head. Null when headTopY is null. */
  headroom: number | null;
  /** Head top → region bottom, as a fraction of frame height. Null when the region's landmarks are not visible. */
  span: number | null;
  /** Is the part this shot type must contain really inside the frame? */
  regionVisible: boolean;
  /** Is the head (nose and the estimated top) inside the frame? */
  headInFrame: boolean;
  /** Shoulder line angle in degrees (0 = level) in the image: how much the person leans, not how the phone is held. */
  shoulderLean: number | null;
  /** shoulder width / shoulder-to-hip length: shrinks as the body turns away from the camera. Null without hips. */
  turnRatio: number | null;
  /** Mean landmark visibility of the landmarks used: a rough confidence 0..1. */
  quality: number;
}

const VIS = 0.5;
const visible = (l: Landmark | undefined): l is Landmark =>
  !!l && (l.visibility ?? 1) >= VIS && l.x >= 0 && l.x <= 1 && l.y >= 0 && l.y <= 1;
const mid = (a: Landmark, b: Landmark) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/** Region bottom y: the mean of the visible landmarks of the pair (one visible side is enough). */
function regionY(lm: Landmark[], ids: [number, number]): number | null {
  const ys = ids.map((i) => lm[i]).filter(visible).map((l) => l.y);
  return ys.length ? ys.reduce((a, b) => a + b, 0) / ys.length : null;
}

export function measure(lm: Landmark[], opts: { shotType: ShotType; mirrored: boolean; aspect: number }): PoseMetrics | null {
  if (lm.length < 29) return null;
  const nose = lm[LM.nose];
  const ls = lm[LM.leftShoulder];
  const rs = lm[LM.rightShoulder];
  const lh = lm[LM.leftHip];
  const rh = lm[LM.rightHip];
  const flip = (x: number) => (opts.mirrored ? 1 - x : x);

  const shouldersOk = visible(ls) && visible(rs);
  const noseOk = visible(nose);
  if (!shouldersOk && !noseOk) return null; // no person we can measure

  const centerX = flip(shouldersOk ? mid(ls, rs).x : nose.x);

  // Distances are compared in "frame height" units so horizontal and vertical lengths are comparable.
  const asp = opts.aspect;
  const shoulderW = shouldersOk ? Math.abs(ls.x - rs.x) * asp : null;
  const le = lm[LM.leftEar];
  const re = lm[LM.rightEar];
  const earW = visible(le) && visible(re) ? Math.abs(le.x - re.x) * asp : null;

  // The pose model has no "top of head" point: estimate it from the head/shoulder scale. Accuracy is a few % of frame height.
  const headSize = Math.max(shoulderW != null ? 0.38 * shoulderW : 0, earW != null ? 0.9 * earW : 0);
  const headTopY = noseOk && headSize > 0 ? nose.y - headSize : null;
  const headroom = headTopY != null ? Math.max(0, headTopY) : null;
  const headInFrame = noseOk && (headTopY == null || headTopY >= 0);

  const region = REGION[opts.shotType];
  const bottom = regionY(lm, region.ids);
  const span = bottom != null && headTopY != null ? bottom - headTopY : null;

  const shoulderLean = shouldersOk ? (Math.atan2((rs.y - ls.y), (rs.x - ls.x) * asp) * 180) / Math.PI : null;
  // A leaning line is reported as the smaller angle to the horizontal, regardless of which shoulder is nearer.
  const lean = shoulderLean == null ? null : Math.abs(((shoulderLean + 90) % 180) - 90);

  let turnRatio: number | null = null;
  if (shouldersOk && visible(lh) && visible(rh)) {
    const sm = mid(ls, rs);
    const hm = mid(lh, rh);
    const torso = Math.hypot((sm.x - hm.x) * asp, sm.y - hm.y);
    if (torso > 0.05) turnRatio = (shoulderW as number) / torso;
  }

  const used = [nose, ls, rs, ...region.ids.map((i) => lm[i])].filter(Boolean);
  const quality = used.reduce((s, l) => s + (l.visibility ?? 1), 0) / used.length;

  return { centerX, headTopY, headroom, span, regionVisible: bottom != null, headInFrame, shoulderLean: lean, turnRatio, quality };
}
