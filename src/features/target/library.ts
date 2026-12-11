import type { SceneId, ShotType, StyleId } from '@/types/content';
import type { LibraryEntry } from '@/data/targets/manifest';

export interface LibraryQuery {
  taskId: string;
  poseId: string;
  sceneId: SceneId;
  styleId: StyleId;
  shotType: ShotType;
}

/**
 * exact / pose  → made for this task or pose: may be used as THE target photo.
 * similar / scene-style → same scene and style only: allowed solely as a clearly-labelled fallback.
 */
export type MatchLevel = 'exact' | 'pose' | 'similar' | 'scene-style';
export interface LibraryMatch {
  entry: LibraryEntry;
  level: MatchLevel;
}

const RANK: Record<MatchLevel, number> = { exact: 0, pose: 1, similar: 2, 'scene-style': 3 };

function levelOf(e: LibraryEntry, q: LibraryQuery): MatchLevel | null {
  // Different scene or style is never a match, however close the pose is: the spec forbids generic or unrelated references.
  if (e.sceneId !== q.sceneId || e.styleId !== q.styleId) return null;
  if (e.taskId === q.taskId) return 'exact';
  if (e.poseId && e.poseId === q.poseId) return 'pose';
  if (e.shotType && e.shotType === q.shotType) return 'similar';
  return 'scene-style';
}

export function matchLibrary(entries: readonly LibraryEntry[], q: LibraryQuery, accept: readonly MatchLevel[]): LibraryMatch | null {
  let best: LibraryMatch | null = null;
  for (const entry of entries) {
    const level = levelOf(entry, q);
    if (!level || !accept.includes(level)) continue;
    if (!best || RANK[level] < RANK[best.level]) best = { entry, level };
  }
  return best;
}

export const PRIMARY_LEVELS: readonly MatchLevel[] = ['exact', 'pose'];
export const FALLBACK_LEVELS: readonly MatchLevel[] = ['similar', 'scene-style'];
