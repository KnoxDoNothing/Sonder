import type { EnvironmentResult } from '@/types/ai';
import type { ShotType } from '@/types/content';
import { shotLabel } from '@/features/coach/labels';

export const lightDirectionLabel: Record<EnvironmentResult['lightDirection'], string> = {
  front: '光從正面來（順光）',
  left: '光從左邊來（側光）',
  right: '光從右邊來（側光）',
  back: '光從後面來（逆光）',
  top: '光從上方來',
  diffuse: '光線均勻柔和',
  unclear: '看不出光線方向',
};

export const lightQualityLabel: Record<EnvironmentResult['lightQuality'], string> = {
  soft: '柔和',
  harsh: '偏硬、對比強',
  dim: '偏暗',
  mixed: '明暗不均',
  unclear: '無法判斷',
};

export const clutterLabel: Record<EnvironmentResult['clutter'], string> = {
  clean: '背景乾淨',
  moderate: '背景普通',
  busy: '背景偏雜',
  unclear: '無法判斷',
};

/** One short, safe action for the combinations that need it. Derived only from the AI's closed-vocabulary fields. */
export function environmentActions(r: EnvironmentResult): string[] {
  if (r.confidence < 0.3) return [];
  const out: string[] = [];
  if (r.lightDirection === 'back') out.push('逆光：請她轉身面向光源，或換個角度，不然臉會偏暗。');
  if (r.lightQuality === 'dim') out.push('光線偏暗：靠近窗邊或亮處，手機拿穩。');
  if (r.lightQuality === 'harsh' || r.lightDirection === 'top') out.push('光線偏硬：找有遮蔭的地方，避免臉上出現強烈陰影。');
  if (r.clutter === 'busy') out.push('背景偏雜：換個角度或靠近一點，讓背景簡單些。');
  return out;
}

export function recommendedShotLabel(s: EnvironmentResult['recommendedShotType']): string {
  return s === 'unclear' ? '無法判斷' : shotLabel[s as ShotType];
}
