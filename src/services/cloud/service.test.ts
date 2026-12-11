import { beforeEach, describe, expect, it } from 'vitest';
import { CloudService } from './service';
import { MemoryCloudApi } from './memoryApi';
import { addPhoto, deleteAllPhotos } from '@/services/storage/photoRepo';
import { allBackups, getBackup, putBackup } from './backupRepo';
import { CloudError } from '@/types/cloud';
import { db } from '@/services/storage/db';

const img = (n = 100) => ({ data: new Uint8Array(n).fill(9).buffer, mime: 'image/jpeg', width: 100, height: 200, thumb: new Uint8Array(5).buffer, thumbMime: 'image/jpeg' });
const mkPhotos = async (n: number) => {
  const ids: string[] = [];
  for (let i = 0; i < n; i++) ids.push((await addPhoto(img(100 + i), { sceneId: 'cafe', poseId: 'sit-cup-both' })).id);
  return ids;
};

let api: MemoryCloudApi;
let consent: boolean;
let svc: CloudService;

beforeEach(async () => {
  await deleteAllPhotos();
  await db.backups.clear();
  api = new MemoryCloudApi();
  consent = true;
  svc = new CloudService(api, () => consent);
});

describe('consent and configuration gates', () => {
  it('without consent nothing touches the network or creates an identity', async () => {
    consent = false;
    const [id] = await mkPhotos(1);
    await expect(svc.backupPhoto(id)).rejects.toMatchObject({ kind: 'consent' });
    await expect(svc.backupAll()).rejects.toMatchObject({ kind: 'consent' });
    expect(api.calls).toEqual([]);
    expect(api.userId).toBeNull();
    expect(await allBackups()).toEqual([]);
  });

  it('when the build has no cloud config every cloud action reports not-configured', async () => {
    api.configured = false;
    const [id] = await mkPhotos(1);
    await expect(svc.enable()).rejects.toMatchObject({ kind: 'not-configured' });
    await expect(svc.backupPhoto(id)).rejects.toMatchObject({ kind: 'not-configured' });
    expect(api.calls).toEqual([]);
  });

  it('enable() creates the anonymous identity and nothing else', async () => {
    const { userId } = await svc.enable();
    expect(userId).toBe(api.userId);
    expect(api.calls).toEqual(['ensureIdentity']);
    expect(api.rows.size).toBe(0);
  });

  it('withdrawing consent stops backups but still allows deleting cloud copies', async () => {
    const [id] = await mkPhotos(1);
    await svc.backupPhoto(id);
    consent = false;
    await expect(svc.backupPhoto(id)).rejects.toMatchObject({ kind: 'consent' });
    await svc.deleteCloudCopy(id);
    expect(api.rows.size).toBe(0);
    expect(await getBackup(id)).toBeUndefined();
  });
});

describe('backing up photos', () => {
  it('uploads once, records it as synced under the current identity, and never re-uploads', async () => {
    const [id] = await mkPhotos(1);
    await svc.backupPhoto(id);
    await svc.backupPhoto(id);
    expect(api.calls.filter((c) => c.startsWith('upload'))).toHaveLength(1);
    expect(await getBackup(id)).toMatchObject({ status: 'synced', userId: api.userId });
    expect(api.objects.get(`${api.userId}/${id}`)!.byteLength).toBe(100);
  });

  it('two simultaneous requests for the same photo upload it once', async () => {
    const [id] = await mkPhotos(1);
    await Promise.all([svc.backupPhoto(id), svc.backupPhoto(id), svc.backupPhoto(id)]);
    expect(api.calls.filter((c) => c.startsWith('upload'))).toHaveLength(1);
  });

  it('a failure is recorded with its reason, and a retry succeeds', async () => {
    const [id] = await mkPhotos(1);
    api.failNext('network', 1, 'upload');
    await expect(svc.backupPhoto(id)).rejects.toMatchObject({ kind: 'network' });
    expect(await getBackup(id)).toMatchObject({ status: 'failed', error: 'network' });
    await svc.backupPhoto(id);
    expect(await getBackup(id)).toMatchObject({ status: 'synced' });
  });

  it('a stale "uploading" record (app killed mid-upload) is retried, not trusted', async () => {
    const [id] = await mkPhotos(1);
    const { userId } = await api.ensureIdentity();
    await putBackup({ photoId: id, status: 'uploading', at: 1, userId });
    await svc.backupPhoto(id);
    expect(api.rows.has(id)).toBe(true);
    expect(await getBackup(id)).toMatchObject({ status: 'synced' });
  });

  it('after the cloud identity changes, old "synced" records no longer count and photos are re-uploaded', async () => {
    const ids = await mkPhotos(2);
    await svc.backupAll();
    const first = api.userId;
    api.loseIdentity();
    const s = await svc.summary();
    expect(s).toMatchObject({ synced: 0, identityLost: 2 });
    const r = await svc.backupAll();
    expect(api.userId).not.toBe(first);
    expect(r.done).toBe(2);
    expect((await svc.summary()).synced).toBe(2);
    expect(ids).toHaveLength(2);
  });

  it('reports a missing local photo instead of uploading nothing silently', async () => {
    await expect(svc.backupPhoto('does-not-exist')).rejects.toBeInstanceOf(CloudError);
  });
});

describe('backupAll', () => {
  it('uploads only what is pending, one at a time', async () => {
    const ids = await mkPhotos(4);
    await svc.backupPhoto(ids[0]);
    api.calls.length = 0;
    const progress: [number, number][] = [];
    const r = await svc.backupAll({ onProgress: (d, t) => progress.push([d, t]) });
    expect(r).toMatchObject({ total: 3, done: 3, failed: 0, stoppedBy: null });
    expect(api.maxActive).toBe(1);
    expect(progress.at(-1)).toEqual([3, 3]);
    expect(api.calls.filter((c) => c.startsWith('upload'))).toHaveLength(3);
  });

  it('keeps going after a one-off server failure and reports it', async () => {
    await mkPhotos(3);
    api.failNext('server', 1, 'upload');
    const r = await svc.backupAll();
    expect(r).toMatchObject({ total: 3, done: 2, failed: 1, stoppedBy: null });
    const s = await svc.summary();
    expect(s).toMatchObject({ synced: 2, failed: 1 });
    // A second run only retries the failed one.
    api.calls.length = 0;
    const r2 = await svc.backupAll();
    expect(r2).toMatchObject({ total: 1, done: 1 });
  });

  it.each(['network', 'auth', 'quota', 'rate'] as const)('stops early on "%s" instead of hammering the server', async (kind) => {
    await mkPhotos(5);
    api.failNext(kind, 99, 'upload');
    const r = await svc.backupAll();
    expect(r.stoppedBy).toBe(kind);
    expect(r.done).toBe(0);
    expect(api.calls.filter((c) => c.startsWith('upload'))).toHaveLength(1);
  });

  it('honours the per-user cap reported by the server', async () => {
    api.maxPhotos = 2;
    await mkPhotos(4);
    const r = await svc.backupAll();
    expect(r).toMatchObject({ done: 2, stoppedBy: 'quota' });
  });

  it('can be cancelled between photos', async () => {
    await mkPhotos(5);
    const ctl = new AbortController();
    const r = await svc.backupAll({ signal: ctl.signal, onProgress: (d) => d >= 2 && ctl.abort() });
    expect(r.done).toBe(2);
    expect((await svc.summary()).pending).toBe(3);
  });

  it('saves the preferences profile, but a profile failure does not block photos', async () => {
    await mkPhotos(1);
    api.failNext('server', 1, 'profile');
    const r = await svc.backupAll({ profile: { nickname: 'x', preferences: { a: 1 } } });
    expect(r).toMatchObject({ done: 1, profileSaved: false });
    const r2 = await svc.backupAll({ profile: { nickname: 'x', preferences: { a: 1 } } });
    expect(r2.profileSaved).toBe(true);
    expect(api.profile).toEqual({ nickname: 'x', preferences: { a: 1 } });
  });
});

describe('deleting cloud data', () => {
  it('deleteCloudCopy removes the remote file and the local record, but keeps the local photo', async () => {
    const [id] = await mkPhotos(1);
    await svc.backupPhoto(id);
    await svc.deleteCloudCopy(id);
    expect(api.rows.size).toBe(0);
    expect(api.objects.size).toBe(0);
    expect(await getBackup(id)).toBeUndefined();
    expect(await db.photos.count()).toBe(1);
  });

  it('if the remote delete fails, the record is kept so the user can retry', async () => {
    const [id] = await mkPhotos(1);
    await svc.backupPhoto(id);
    api.failNext('network', 1, 'delete');
    await expect(svc.deleteCloudCopy(id)).rejects.toMatchObject({ kind: 'network' });
    expect(await getBackup(id)).toBeDefined();
    expect(api.rows.size).toBe(1);
    await svc.deleteCloudCopy(id);
    expect(api.rows.size).toBe(0);
  });

  it('deleteAllCloudData wipes the cloud and local backup state, and leaves local photos alone', async () => {
    await mkPhotos(3);
    await svc.backupAll({ profile: { nickname: 'n', preferences: {} } });
    await svc.deleteAllCloudData();
    expect(api.rows.size).toBe(0);
    expect(api.objects.size).toBe(0);
    expect(api.profile).toBeNull();
    expect(api.userId).toBeNull();
    expect(await allBackups()).toEqual([]);
    expect(await db.photos.count()).toBe(3);
  });

  it('if the full wipe fails, local backup state is kept', async () => {
    await mkPhotos(2);
    await svc.backupAll();
    api.failNext('server', 1, 'deleteAll');
    await expect(svc.deleteAllCloudData()).rejects.toBeInstanceOf(CloudError);
    expect((await allBackups()).length).toBe(2);
    expect(api.rows.size).toBe(2);
  });

  it('one user’s data is untouched by another identity’s wipe', async () => {
    await mkPhotos(1);
    await svc.backupAll();
    const other = new MemoryCloudApi();
    other.rows = api.rows;
    other.objects = api.objects;
    await other.ensureIdentity();
    await other.deleteAllData();
    expect(api.rows.size).toBe(1);
  });
});

describe('summary', () => {
  it('counts photos by state', async () => {
    const ids = await mkPhotos(4);
    await svc.backupPhoto(ids[0]);
    api.failNext('server', 1, 'upload');
    await svc.backupPhoto(ids[1]).catch(() => {});
    expect(await svc.summary()).toEqual({ total: 4, synced: 1, failed: 1, pending: 2, identityLost: 0 });
  });
  it('a guest who never enabled cloud has nothing synced and no identity is created by asking', async () => {
    await mkPhotos(2);
    expect(await svc.summary()).toMatchObject({ total: 2, synced: 0, pending: 2 });
    expect(api.userId).toBeNull();
    expect(api.calls).toEqual([]);
  });
});
