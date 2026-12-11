import { db } from '@/services/storage/db';
import type { BackupRecord } from '@/types/cloud';
import type { PhotoMeta } from '@/types/photo';

export const getBackup = (photoId: string) => db.backups.get(photoId);
export const putBackup = (r: BackupRecord) => db.backups.put(r);
export const deleteBackup = (photoId: string) => db.backups.delete(photoId);
export const clearBackups = () => db.backups.clear();
export const allBackups = () => db.backups.toArray();

/** Meta plus the full image bytes, for upload. */
export async function getPhotoForBackup(photoId: string): Promise<{ meta: PhotoMeta; data: ArrayBuffer } | null> {
  const [meta, row] = await Promise.all([db.photos.get(photoId), db.photoData.get(photoId)]);
  return meta && row ? { meta, data: row.data } : null;
}

/** Photos that still need backing up under `userId` (never backed up, failed, or backed up under another identity). */
export async function listPendingPhotoIds(userId: string): Promise<string[]> {
  const [photos, backups] = await Promise.all([db.photos.orderBy('createdAt').toArray(), db.backups.toArray()]);
  const byId = new Map(backups.map((b) => [b.photoId, b]));
  return photos.filter((p) => {
    const b = byId.get(p.id);
    return !(b && b.status === 'synced' && b.userId === userId);
  }).map((p) => p.id);
}
