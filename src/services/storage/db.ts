import Dexie, { type Table } from 'dexie';
import type { PhotoData, PhotoMeta } from '@/types/photo';
import type { BackupRecord } from '@/types/cloud';
import type { CachedTarget } from '@/features/target/resolver';

/**
 * Photos are stored as ArrayBuffer rather than Blob: iOS Safari's IndexedDB
 * has a history of Blob-storage bugs, and ArrayBuffer round-trips reliably.
 * Metadata and full data live in separate tables so the gallery never loads
 * full-size images just to list thumbnails.
 */
class WifeShotDB extends Dexie {
  photos!: Table<PhotoMeta, string>;
  photoData!: Table<PhotoData, string>;
  backups!: Table<BackupRecord, string>;
  targets!: Table<CachedTarget, string>;

  constructor() {
    super('wifeshot');
    this.version(1).stores({
      photos: 'id, createdAt, sceneId, taskId',
      photoData: 'id',
    });
    // v2: per-photo cloud backup state (local only; the cloud is never required).
    this.version(2).stores({
      photos: 'id, createdAt, sceneId, taskId',
      photoData: 'id',
      backups: 'photoId, status',
    });
    // v3: on-device copies of generated reference photos (generic AI pictures, not user photos).
    this.version(3).stores({
      photos: 'id, createdAt, sceneId, taskId',
      photoData: 'id',
      backups: 'photoId, status',
      targets: 'key, savedAt',
    });
  }
}

export const db = new WifeShotDB();
