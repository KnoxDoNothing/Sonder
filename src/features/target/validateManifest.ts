import type { LibraryEntry } from '@/data/targets/manifest';
import { isUsableImage } from './resolver';

export interface ManifestContext {
  /** sceneId → the ids of that scene's tasks */
  tasksByScene: ReadonlyMap<string, ReadonlySet<string>>;
  styleIds: ReadonlySet<string>;
  poseIds: ReadonlySet<string>;
  /** What is really on disk for a file name under public/targets/ (null = no such file). */
  inspect(file: string): { width: number; height: number; bytes: number } | null;
}

export interface ManifestIssue { entry: string; message: string }

const MAX_BYTES = 1_500_000;

/**
 * Checks the licensed library list against reality: every entry must point at a real, decodable, usable picture whose declared
 * size is true, belong to a real scene/style/task/pose, and carry a licence a person can verify. An empty list is valid.
 */
export function validateManifest(entries: readonly LibraryEntry[], ctx: ManifestContext): ManifestIssue[] {
  const issues: ManifestIssue[] = [];
  const seen = new Set<string>();
  const add = (entry: string, message: string) => issues.push({ entry, message });

  for (const e of entries) {
    const id = e.id || '(no id)';
    if (!e.id) add(id, 'id is empty');
    else if (seen.has(e.id)) add(id, 'duplicate id');
    seen.add(e.id);

    const tasks = ctx.tasksByScene.get(e.sceneId);
    if (!tasks) add(id, `unknown sceneId "${e.sceneId}"`);
    if (!ctx.styleIds.has(e.styleId)) add(id, `unknown styleId "${e.styleId}"`);
    if (e.taskId !== undefined && tasks && !tasks.has(e.taskId)) add(id, `taskId "${e.taskId}" is not a task of scene "${e.sceneId}"`);
    if (e.poseId !== undefined && !ctx.poseIds.has(e.poseId)) add(id, `unknown poseId "${e.poseId}"`);
    if (e.taskId === undefined && e.poseId === undefined && e.shotType === undefined) add(id, 'needs at least one of taskId, poseId, shotType (otherwise it is only ever a scene/style fallback; say so on purpose by setting shotType)');
    if (!e.description.trim()) add(id, 'description is empty (it is shown to the user)');

    if (!e.license.name.trim()) add(id, 'license.name is empty');
    if (!e.license.attribution.trim()) add(id, 'license.attribution is empty');
    if (e.license.sourceUrl !== undefined && !/^https:\/\//.test(e.license.sourceUrl)) add(id, 'license.sourceUrl must be an https URL');

    if (!/^[A-Za-z0-9._-]+\.(jpe?g|png|webp)$/i.test(e.file)) {
      add(id, `file name "${e.file}" must be a plain jpg/png/webp name (no folders)`);
      continue;
    }
    const real = ctx.inspect(e.file);
    if (!real) { add(id, `file public/targets/${e.file} does not exist or is not a readable image`); continue; }
    if (real.width !== e.width || real.height !== e.height) add(id, `declared size ${e.width}x${e.height} but the file is ${real.width}x${real.height}`);
    if (!isUsableImage(real.width, real.height)) add(id, `file is ${real.width}x${real.height}: the app refuses pictures under 256 px or with an extreme shape`);
    if (real.bytes > MAX_BYTES) add(id, `file is ${(real.bytes / 1e6).toFixed(1)} MB (limit ${MAX_BYTES / 1e6} MB; it is downloaded on a phone)`);
  }
  return issues;
}
