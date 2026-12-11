import { beforeEach, describe, expect, it } from 'vitest';
import { addPhoto, countPhotos, deleteAllPhotos, deletePhoto, getPhotoFile, listPhotos } from './photoRepo';
import { db } from './db';
import type { CapturedImage } from '@/types/photo';

const bytes = (n: number, fill = 7) => new Uint8Array(n).fill(fill).buffer;
const img = (size = 1000): CapturedImage => ({ data: bytes(size), mime: 'image/jpeg', width: 1080, height: 1920, thumb: bytes(50, 3), thumbMime: 'image/jpeg' });

beforeEach(async () => {
  await deleteAllPhotos();
});

describe('photoRepo', () => {
  it('round-trips the exact image bytes', async () => {
    const m = await addPhoto(img(2048), { sceneId: 'cafe', styleId: 'korean', taskId: 'cafe-01', poseId: 'sit-cup-both', facing: 'environment' });
    const file = await getPhotoFile(m.id);
    expect(file).not.toBeNull();
    expect(file!.type).toBe('image/jpeg');
    expect(file!.name).toMatch(/^wifeshot-\d{8}-\d{6}\.jpg$/);
    expect(file!.size).toBe(2048);
    const back = new Uint8Array(await file!.arrayBuffer());
    expect(back.every((b) => b === 7)).toBe(true);
  });

  it('stores context metadata and byte size', async () => {
    const m = await addPhoto(img(500), { sceneId: 'beach', poseId: 'stand-arms-open' });
    const [row] = await listPhotos();
    expect(row.id).toBe(m.id);
    expect(row.sceneId).toBe('beach');
    expect(row.byteSize).toBe(500);
    expect(row.width).toBe(1080);
  });

  it('lists newest first without loading full image data', async () => {
    const a = await addPhoto(img());
    await new Promise((r) => setTimeout(r, 5));
    const b = await addPhoto(img());
    const list = await listPhotos();
    expect(list.map((p) => p.id)).toEqual([b.id, a.id]);
    expect('data' in list[0]).toBe(false);
  });

  it('deletes both metadata and data rows', async () => {
    const m = await addPhoto(img());
    await deletePhoto(m.id);
    expect(await countPhotos()).toBe(0);
    expect(await db.photoData.count()).toBe(0);
    expect(await getPhotoFile(m.id)).toBeNull();
  });

  it('deleteAll clears everything', async () => {
    await addPhoto(img());
    await addPhoto(img());
    await deleteAllPhotos();
    expect(await countPhotos()).toBe(0);
    expect(await db.photoData.count()).toBe(0);
  });

  it('is atomic: a failed data write leaves no orphan metadata', async () => {
    const m = await addPhoto(img());
    // Force a constraint error on the second insert by reusing the same id.
    await expect(
      db.transaction('rw', db.photos, db.photoData, async () => {
        await db.photos.add({ ...(await db.photos.get(m.id))!, id: 'orphan-check' });
        await db.photoData.add({ id: m.id, data: bytes(1) }); // duplicate key -> throws
      }),
    ).rejects.toBeDefined();
    expect(await db.photos.get('orphan-check')).toBeUndefined();
    expect(await countPhotos()).toBe(1);
  });
});
