import Dexie, { type Table } from 'dexie';
import type { PhotoData, PhotoMeta } from '@/types/photo';
import type { BackupRecord } from '@/types/cloud';
import type { CachedTarget, UserTarget } from '@/features/target/resolver';

/** The pose model the person downloaded inside the app (one row, id 'lite'). It is a public Google model, not personal data. */
export interface StoredPoseModel {
  id: string;
  bytes: ArrayBuffer;
  savedAt: number;
  sourceUrl: string;
}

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
  userTargets!: Table<UserTarget, string>;
  poseModel!: Table<StoredPoseModel, string>;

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
    // v4: reference photos the person imported themselves, one per task. They never leave the device.
    this.version(4).stores({
      photos: 'id, createdAt, sceneId, taskId',
      photoData: 'id',
      backups: 'photoId, status',
      targets: 'key, savedAt',
      userTargets: 'key, savedAt',
    });
    // v5: the pose model, when downloaded from inside the app instead of shipped with it.
    this.version(5).stores({
      photos: 'id, createdAt, sceneId, taskId',
      photoData: 'id',
      backups: 'photoId, status',
      targets: 'key, savedAt',
      userTargets: 'key, savedAt',
      poseModel: 'id',
    });
  }
}

export const db = new WifeShotDB();
