import { CloudError, type BackupRecord, type CloudApi, type CloudErrorKind, type ProfileBackup } from '@/types/cloud';
import { allBackups, clearBackups, deleteBackup, getBackup, getPhotoForBackup, listPendingPhotoIds, putBackup } from './backupRepo';
import { db } from '@/services/storage/db';

export interface BackupSummary {
  total: number;
  synced: number;
  pending: number;
  failed: number;
  /** Photos marked backed-up under an identity this device no longer has (cannot be managed from here). */
  identityLost: number;
}

export interface BackupAllResult {
  total: number;
  done: number;
  failed: number;
  /** Set when the run stopped early because continuing would not help (e.g. offline, quota). */
  stoppedBy: CloudErrorKind | null;
  profileSaved: boolean;
}

const STOP_KINDS: CloudErrorKind[] = ['auth', 'rate', 'quota', 'network', 'consent', 'not-configured'];

export class CloudService {
  private inflight = new Map<string, Promise<void>>();

  constructor(
    private api: CloudApi,
    private hasConsent: () => boolean,
    private now: () => number = () => Date.now(),
  ) {}

  get configured(): boolean {
    return this.api.configured;
  }

  /** Lets the AI client share this service's Supabase client and anonymous identity. */
  apiForAi(): CloudApi {
    return this.api;
  }

  getAccount() {
    return this.api.getAccount();
  }
  startGoogleSignIn(opts?: { replaceAnonymous?: boolean }) {
    if (!this.api.configured) return Promise.reject(new CloudError('not-configured'));
    return this.api.startGoogleSignIn(opts);
  }
  completeOAuthReturn() {
    return this.api.configured ? this.api.completeOAuthReturn() : Promise.resolve({ status: 'none' } as const);
  }
  signOutAccount() {
    return this.api.signOutAccount();
  }

  /** Step 1 after the user agrees: create the anonymous identity. The caller records consent only if this succeeds. */
  async enable(): Promise<{ userId: string }> {
    if (!this.api.configured) throw new CloudError('not-configured');
    return this.api.ensureIdentity();
  }

  backupPhoto(photoId: string): Promise<void> {
    if (!this.api.configured) return Promise.reject(new CloudError('not-configured'));
    if (!this.hasConsent()) return Promise.reject(new CloudError('consent'));
    const running = this.inflight.get(photoId);
    if (running) return running;
    const p = this.doBackup(photoId).finally(() => this.inflight.delete(photoId));
    this.inflight.set(photoId, p);
    return p;
  }

  private async doBackup(photoId: string): Promise<void> {
    const { userId } = await this.api.ensureIdentity();
    const existing = await getBackup(photoId);
    if (existing?.status === 'synced' && existing.userId === userId) return;

    const src = await getPhotoForBackup(photoId);
    if (!src) throw new CloudError('server', 'photo is missing locally');
    const { meta, data } = src;

    await putBackup({ photoId, status: 'uploading', at: this.now(), userId });
    try {
      await this.api.uploadAndRegister({
        photoId,
        mime: meta.mime,
        width: meta.width,
        height: meta.height,
        takenAt: meta.createdAt,
        sceneId: meta.sceneId,
        styleId: meta.styleId,
        poseId: meta.poseId,
        taskKey: meta.taskId,
        data,
      });
      await putBackup({ photoId, status: 'synced', at: this.now(), userId });
    } catch (e) {
      const kind = e instanceof CloudError ? e.kind : 'server';
      await putBackup({ photoId, status: 'failed', at: this.now(), userId, error: kind });
      throw e;
    }
  }

  /** Backs up everything not yet backed up, one photo at a time (iOS memory), optionally with the preferences profile. */
  async backupAll(opts: { onProgress?: (done: number, total: number) => void; signal?: AbortSignal; profile?: ProfileBackup } = {}): Promise<BackupAllResult> {
    if (!this.api.configured) throw new CloudError('not-configured');
    if (!this.hasConsent()) throw new CloudError('consent');
    const { userId } = await this.api.ensureIdentity();

    let profileSaved = false;
    if (opts.profile) {
      try {
        await this.api.backupProfile(opts.profile);
        profileSaved = true;
      } catch {
        /* a failed profile backup must not block photos; it is retried on the next run */
      }
    }

    const ids = await listPendingPhotoIds(userId);
    const result: BackupAllResult = { total: ids.length, done: 0, failed: 0, stoppedBy: null, profileSaved };
    opts.onProgress?.(0, ids.length);
    for (const id of ids) {
      if (opts.signal?.aborted) break;
      try {
        await this.backupPhoto(id);
        result.done++;
      } catch (e) {
        result.failed++;
        const kind = e instanceof CloudError ? e.kind : 'server';
        if (STOP_KINDS.includes(kind)) {
          result.stoppedBy = kind;
          break;
        }
      }
      opts.onProgress?.(result.done + result.failed, ids.length);
    }
    return result;
  }

  /** Deleting never requires consent: a user who withdrew consent must still be able to remove their data. */
  async deleteCloudCopy(photoId: string): Promise<void> {
    const rec = await getBackup(photoId);
    if (!rec) return;
    await this.api.deletePhoto(photoId);
    await deleteBackup(photoId);
  }

  async deleteAllCloudData(): Promise<void> {
    if (!this.api.configured) throw new CloudError('not-configured');
    await this.api.deleteAllData();
    await clearBackups();
  }

  async summary(): Promise<BackupSummary> {
    const [photos, backups, identity] = await Promise.all([db.photos.toArray(), allBackups(), this.api.getIdentity().catch(() => null)]);
    const byId = new Map<string, BackupRecord>(backups.map((b) => [b.photoId, b]));
    const s: BackupSummary = { total: photos.length, synced: 0, pending: 0, failed: 0, identityLost: 0 };
    for (const p of photos) {
      const b = byId.get(p.id);
      if (!b) s.pending++;
      else if (b.status === 'failed') s.failed++;
      else if (b.status === 'synced' && identity && b.userId === identity.userId) s.synced++;
      else if (b.status === 'synced') s.identityLost++;
      else s.pending++;
    }
    return s;
  }

  async backupStatusFor(photoId: string): Promise<BackupRecord | undefined> {
    return getBackup(photoId);
  }

  usage() {
    return this.api.usage();
  }
}
