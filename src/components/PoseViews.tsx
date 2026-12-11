import { useEffect } from 'react';
import type { Pose } from '@/types/content';
import { bodyLabel, cameraLabel, headLabel, shotLabel } from '@/features/coach/labels';
import { poseCategoryLabels } from '@/data/poses';
import { sceneById } from '@/data/scenes';
import { styleById } from '@/data/styles';

export function PoseCard({ pose, onOpen }: { pose: Pose; onOpen: (p: Pose) => void }) {
  return (
    <button type="button" onClick={() => onOpen(pose)} className="overflow-hidden rounded-2xl bg-white/70 text-left shadow-[0_1px_0_rgba(62,47,39,0.06)] active:bg-white">
      <img src={pose.reference_image} alt={`${pose.name}示意圖`} loading="lazy" className="aspect-[5/8] w-full bg-cream-deep object-cover" />
      <div className="p-3">
        <p className="text-sm font-semibold leading-snug">{pose.name}</p>
        <p className="mt-0.5 text-xs text-stone">{poseCategoryLabels[pose.category]}・難度 {'★'.repeat(pose.difficulty)}</p>
      </div>
    </button>
  );
}

export function PoseDetail({ pose, onClose }: { pose: Pose; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const rows: [string, string][] = [
    ['身體方向', bodyLabel[pose.body_direction]],
    ['頭部', headLabel[pose.head_direction]],
    ['手', pose.hand_position],
    ['腳', pose.leg_position],
    ['表情', pose.facial_expression],
    ['手機位置', cameraLabel[pose.camera_position]],
    ['拍攝距離', pose.recommended_distance],
    ['景別', shotLabel[pose.shot_type]],
  ];

  return (
    <div role="dialog" aria-modal="true" aria-label={pose.name} className="fixed inset-0 z-40 flex items-end bg-cocoa/40" onClick={onClose}>
      <div className="safe-bottom mx-auto max-h-[88%] w-full max-w-md overflow-y-auto rounded-t-3xl bg-cream p-5" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-semibold">{pose.name}</h2>
            <p className="mt-1 text-sm text-stone">{poseCategoryLabels[pose.category]}・難度 {'★'.repeat(pose.difficulty)}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="關閉" className="grid h-9 w-9 place-items-center rounded-full bg-cream-deep">✕</button>
        </div>
        <div className="mt-4 flex gap-4">
          <img src={pose.reference_image} alt={`${pose.name}示意圖`} className="w-32 shrink-0 rounded-2xl bg-cream-deep" />
          <p className="text-sm leading-relaxed text-cocoa-soft">{pose.description}</p>
        </div>
        <p className="mt-2 text-xs text-stone">示意圖是依姿勢參數繪製的簡圖，只表示大致方向。</p>
        <dl className="mt-4 divide-y divide-cocoa/10 text-sm">
          {rows.map(([k, v]) => (
            <div key={k} className="flex gap-3 py-2"><dt className="w-20 shrink-0 text-stone">{k}</dt><dd>{v}</dd></div>
          ))}
        </dl>
        <p className="mt-4 text-sm"><span className="text-stone">適合場景：</span>{pose.suitable_scenes.map((s) => sceneById.get(s)?.name).join('、')}</p>
        <p className="mt-1 text-sm"><span className="text-stone">適合風格：</span>{pose.suitable_styles.map((s) => styleById.get(s)?.name).join('、')}</p>
      </div>
    </div>
  );
}
