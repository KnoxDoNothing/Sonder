import type { P, Pose } from './data'

const L = (a: P, b: P) => <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} />

/** 每個 Pose 依自己的關節座標繪製，不共用同一張圖。 */
export function PoseFigure({ p, size = 80 }: { p: Pose; size?: number }) {
  const s = p.sk
  return (
    <svg viewBox="0 0 100 160" width={size} height={size * 1.6} role="img" aria-label={`${p.name}示意圖`}
      stroke="#4A3228" strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" fill="none">
      {p.sit && <path d="M36 106 H92 M40 106 V152" stroke="#C9A66B" />}
      {L(s.neck, s.hip)}
      {L(s.neck, s.elL)}{L(s.elL, s.haL)}
      {L(s.neck, s.elR)}{L(s.elR, s.haR)}
      {L(s.hip, s.knL)}{L(s.knL, s.ftL)}
      {L(s.hip, s.knR)}{L(s.knR, s.ftR)}
      <circle cx={s.head[0]} cy={s.head[1]} r={10} fill="#F3C9CF" />
    </svg>
  )
}
