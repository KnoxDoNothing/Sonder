import type { CameraPositionSpec } from '@/features/target/types';
import { bodyLabel, cameraLabel, shotLabel } from '@/features/coach/labels';

/** Camera height as a fraction of the figure's height, from the floor (side view). */
const HEIGHT: Record<CameraPositionSpec['cameraPosition'], number> = { low: 0.3, waist: 0.5, chest: 0.72, eyeLevel: 0.88, high: 1.05 };
/** Distance in the top view, 1 = far. A schematic only: the real distance is the text. */
const DIST: Record<CameraPositionSpec['shotType'], number> = { closeup: 0.25, half: 0.4, threeQuarter: 0.55, full: 0.75, wide: 1 };
/** Rotation of the figure's facing in the top view (0 = facing the camera). */
const FACING: Record<CameraPositionSpec['bodyDirection'], number> = { front: 0, threeQuarter: 45, side: 90, back: 180 };

/** Husband's guide: where to stand and how high to hold the phone. Drawn from the pose data (a schematic, not a measurement). */
export function CameraPositionDiagram({ spec }: { spec: CameraPositionSpec }) {
  const distPx = 40 + DIST[spec.shotType] * 70;
  const figY = 38;
  const sideFigH = 88;
  const camH = HEIGHT[spec.cameraPosition] * sideFigH;
  return (
    <figure data-testid="camera-diagram" aria-label={`機位示意圖：${cameraLabel[spec.cameraPosition]}`}>
      <svg viewBox="0 0 320 170" className="w-full rounded-2xl bg-cream-deep" role="img" aria-hidden>
        {/* Top view */}
        <text x="8" y="14" fontSize="10" fill="#8a8179">俯視</text>
        <circle cx="80" cy={figY} r="13" fill="#f2d3d0" stroke="#3e2f27" strokeWidth="1.5" />
        <g transform={`rotate(${FACING[spec.bodyDirection]} 80 ${figY})`}>
          <path d={`M80 ${figY + 17} l-6 -9 h12 z`} fill="#3e2f27" />
        </g>
        <line x1="80" y1={figY + 14} x2="80" y2={figY + distPx - 12} stroke="#c9a66b" strokeWidth="1.5" strokeDasharray="4 3" />
        <rect x="70" y={figY + distPx - 12} width="20" height="12" rx="3" fill="#3e2f27" />
        <circle cx="80" cy={figY + distPx - 6} r="3" fill="#faf5ec" />
        <text x="96" y={figY + distPx - 4} fontSize="10" fill="#3e2f27">手機・{spec.distance}</text>
        <text x="96" y={figY + 4} fontSize="10" fill="#3e2f27">她</text>
        {/* Side view */}
        <text x="176" y="14" fontSize="10" fill="#8a8179">側視</text>
        <line x1="170" y1="150" x2="310" y2="150" stroke="#8a8179" strokeWidth="1" />
        <g stroke="#3e2f27" strokeWidth="1.5" fill="#f2d3d0">
          <circle cx="260" cy={150 - sideFigH + 7} r="7" />
          <line x1="260" y1={150 - sideFigH + 14} x2="260" y2="150" />
        </g>
        <rect x="190" y={150 - camH - 6} width="14" height="12" rx="3" fill="#3e2f27" />
        <line x1="204" y1={150 - camH} x2="250" y2={150 - sideFigH * 0.6} stroke="#c9a66b" strokeWidth="1.5" strokeDasharray="4 3" />
        <text x="172" y="164" fontSize="10" fill="#3e2f27">{{ low: '低', waist: '腰', chest: '胸', eyeLevel: '眼睛', high: '高於眼睛' }[spec.cameraPosition]}高度</text>
      </svg>
      <figcaption className="mt-1.5 text-xs leading-relaxed text-stone">
        示意圖（依姿勢資料繪製，不是實測）。{cameraLabel[spec.cameraPosition]}；{bodyLabel[spec.bodyDirection]}；拍{shotLabel[spec.shotType]}。
      </figcaption>
    </figure>
  );
}
