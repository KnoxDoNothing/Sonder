import { db } from './db';
import type { CapturedImage, PhotoMeta } from '@/types/photo';

export type PhotoContext = Pick<PhotoMeta, 'facing' | 'sceneId' | 'styleId' | 'taskId' | 'poseId'>;

export function newId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function addPhoto(img: CapturedImage, ctx: PhotoContext = {}): Promise<PhotoMeta> {
  const meta: PhotoMeta = {
    id: newId(),
    createdAt: Date.now(),
    width: img.width,
    height: img.height,
    mime: img.mime,
    thumb: img.thumb,
    thumbMime: img.thumbMime,
    byteSize: img.data.byteLength,
    ...ctx,
  };
  // One transaction: either both rows exist or neither does.
  await db.transaction('rw', db.photos, db.photoData, async () => {
    await db.photos.add(meta);
    await db.photoData.add({ id: meta.id, data: img.data });
  });
  return meta;
}

export function listPhotos(): Promise<PhotoMeta[]> {
  return db.photos.orderBy('createdAt').reverse().toArray();
}

export function getPhotoMeta(id: string): Promise<PhotoMeta | undefined> {
  return db.photos.get(id);
}

/** Local-time stamp, e.g. 20261209-091630 (not UTC, so it matches the user's clock). */
export function localStamp(ts: number): string {
  const d = new Date(ts);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

export async function getPhotoFile(id: string): Promise<File | null> {
  const [meta, row] = await Promise.all([db.photos.get(id), db.photoData.get(id)]);
  if (!meta || !row) return null;
  const ext = meta.mime === 'image/png' ? 'png' : 'jpg';
  return new File([row.data], `wifeshot-${localStamp(meta.createdAt)}.${ext}`, { type: meta.mime });
}

export async function deletePhoto(id: string): Promise<void> {
  await db.transaction('rw', db.photos, db.photoData, async () => {
    await db.photos.delete(id);
    await db.photoData.delete(id);
  });
}

export async function deleteAllPhotos(): Promise<void> {
  await db.transaction('rw', db.photos, db.photoData, async () => {
    await db.photos.clear();
    await db.photoData.clear();
  });
}

export function countPhotos(): Promise<number> {
  return db.photos.count();
}

export interface StorageStatus {
  persisted: boolean | null;
  usage: number | null;
  quota: number | null;
}

export async function getStorageStatus(): Promise<StorageStatus> {
  const s = typeof navigator !== 'undefined' ? navigator.storage : undefined;
  const persisted = s?.persisted ? await s.persisted().catch(() => null) : null;
  const est = s?.estimate ? await s.estimate().catch(() => null) : null;
  return { persisted, usage: est?.usage ?? null, quota: est?.quota ?? null };
}

/** Asks the browser not to evict our data. Returns null when unsupported. */
export async function requestPersistence(): Promise<boolean | null> {
  const s = typeof navigator !== 'undefined' ? navigator.storage : undefined;
  if (!s?.persist) return null;
  return s.persist().catch(() => null);
}
