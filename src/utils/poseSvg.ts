import type { ArmShape, LegShape, PoseDiagramParams } from '@/types/content';

/**
 * Schematic stick-figure for a pose, drawn from its parameters.
 * This is an illustration of the *intended* pose, not a measured body angle.
 */

const ARM: Record<ArmShape, [number, number, number, number]> = {
  // [elbowDx, elbowDy, handDx, handDy]  dx>0 = away from body centre
  down: [3, 22, 4, 44],
  hip: [14, 20, 6, 40],
  hair: [14, -6, 8, -26],
  chin: [6, 10, 6, -8],
  chest: [8, 16, -6, 12],
  forward: [8, 14, 2, 30],
  out: [14, 6, 26, 12],
  behind: [4, 24, -2, 40],
  face: [8, 6, 7, -12],
  up: [10, -6, 6, -24],
  hold: [6, 22, 12, 34],
  pocket: [12, 22, 4, 40],
};

const FACING_SCALE = { front: 1, threeQuarter: 0.75, side: 0.35, back: 1 } as const;

type P = [number, number];
const f = (n: number) => Math.round(n * 10) / 10;
const line = (a: P, b: P) => `<line x1="${f(a[0])}" y1="${f(a[1])}" x2="${f(b[0])}" y2="${f(b[1])}"/>`;

function legs(shape: LegShape, hipW: number, seated: boolean): string {
  const hy = 82;
  const L: P = [50 - hipW, hy];
  const R: P = [50 + hipW, hy];
  if (seated || shape === 'sitCross' || shape === 'sitSide' || shape === 'kneel') {
    if (shape === 'kneel') {
      return line(L, [46, 112]) + line([46, 112], [38, 140]) + line(R, [54, 112]) + line([54, 112], [62, 140]);
    }
    if (shape === 'sitCross') {
      return line(L, [56, 102]) + line([56, 102], [70, 132]) + line(R, [66, 98]) + line([66, 98], [56, 128]);
    }
    return line(L, [58, 100]) + line([58, 100], [60, 134]) + line(R, [64, 100]) + line([64, 100], [66, 134]);
  }
  switch (shape) {
    case 'cross':
      return line(L, [52, 116]) + line([52, 116], [58, 150]) + line(R, [48, 116]) + line([48, 116], [42, 150]);
    case 'step':
      return line(L, [L[0] + 1, 116]) + line([L[0] + 1, 116], [L[0] + 1, 150]) + line(R, [R[0] + 4, 114]) + line([R[0] + 4, 114], [R[0] + 14, 148]);
    case 'walk':
      return line(L, [46, 114]) + line([46, 114], [38, 150]) + line(R, [60, 112]) + line([60, 112], [70, 144]);
    case 'lean':
      return line(L, [L[0] + 1, 116]) + line([L[0] + 1, 116], [L[0] + 1, 150]) + line(R, [R[0] + 6, 112]) + line([R[0] + 6, 112], [R[0] + 2, 130]);
    default:
      return line(L, [L[0] + 1, 116]) + line([L[0] + 1, 116], [L[0] + 1, 150]) + line(R, [R[0] - 1, 116]) + line([R[0] - 1, 116], [R[0] - 1, 150]);
  }
}

function arm(side: -1 | 1, shape: ArmShape, shoulder: P, scale: number): string {
  const [ex, ey, hx, hy] = ARM[shape];
  const elbow: P = [shoulder[0] + side * ex * scale, shoulder[1] + ey];
  const hand: P = [shoulder[0] + side * hx * scale, shoulder[1] + hy];
  return line(shoulder, elbow) + line(elbow, hand) + `<circle cx="${f(hand[0])}" cy="${f(hand[1])}" r="2.2" fill="#C9A66B" stroke="none"/>`;
}

export function poseSvg(d: PoseDiagramParams): string {
  const s = FACING_SCALE[d.facing];
  const shoulderW = 14 * s;
  const hipW = 9 * s;
  const headX = 50 + (d.headTurn ?? 0) * 3 + (d.headTilt ?? 0) * 2;
  const headTilt = (d.headTilt ?? 0) * 10;
  const shoulderL: P = [50 - shoulderW, 38];
  const shoulderR: P = [50 + shoulderW, 38];
  const face =
    d.facing === 'back'
      ? ''
      : `<line x1="${f(headX + (d.headTurn ?? 0) * 5)}" y1="22" x2="${f(headX + (d.headTurn ?? 0) * 5 + (d.headTurn ?? 0) * 2)}" y2="24" stroke="#C9A66B"/>`;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 160" width="200" height="320" role="img" aria-label="姿勢示意圖">`,
    `<rect width="100" height="160" rx="8" fill="#FBF6EC"/>`,
    `<g stroke="#4A3B32" stroke-width="3" stroke-linecap="round" fill="none">`,
    `<g transform="rotate(${headTilt} ${f(headX)} 30)"><circle cx="${f(headX)}" cy="20" r="9"${d.facing === 'back' ? ' fill="#4A3B32"' : ''}/>${face}</g>`,
    line([50, 30], [50, 38]),
    line(shoulderL, shoulderR),
    line([50, 38], [50, 82]),
    line([50 - hipW, 82], [50 + hipW, 82]),
    // left arm is drawn on the figure's left of the picture (viewer's left)
    arm(-1, d.armL, shoulderL, s),
    arm(1, d.armR, shoulderR, s),
    legs(d.legs, hipW, !!d.seated),
    d.seated ? `<line x1="30" y1="${d.legs === 'kneel' ? 142 : 136}" x2="78" y2="${d.legs === 'kneel' ? 142 : 136}" stroke="#E5D9C3" stroke-width="2"/>` : '',
    `</g></svg>`,
  ].join('');
}
