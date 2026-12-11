import type { SceneId, ShotType, StyleId } from '@/types/content';

/**
 * Licensed reference-photo library (priority 1 of the target-photo sources).
 *
 * THIS LIST IS EMPTY ON PURPOSE: no licensed photographs ship with the project, and the app never pretends otherwise.
 * To add one, put the file in public/targets/, add an entry here with its real licence, then run `npm run validate:targets`.
 * See docs/target-library.md.
 */
export interface LibraryEntry {
  id: string;
  /** File name under public/targets/ */
  file: string;
  sceneId: SceneId;
  styleId: StyleId;
  /** Exact task (e.g. "cafe-01") this photo was chosen for. Strongest match. */
  taskId?: string;
  /** Pose this photo shows. */
  poseId?: string;
  shotType?: ShotType;
  /** Shown to the user: what this reference demonstrates. */
  description: string;
  license: { name: string; attribution: string; sourceUrl?: string };
  width: number;
  height: number;
}

export const libraryManifest: LibraryEntry[] = [];
