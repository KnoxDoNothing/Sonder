import { db } from '@/services/storage/db';
import type { ModelStore } from './model';

const ID = 'lite';

export const poseModelStore: ModelStore = {
  async get() {
    const row = await db.poseModel.get(ID);
    return row ? new Uint8Array(row.bytes) : null;
  },
  async put(bytes, sourceUrl) {
    const copy = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    await db.poseModel.put({ id: ID, bytes: copy, savedAt: Date.now(), sourceUrl });
  },
  async clear() {
    await db.poseModel.delete(ID);
  },
};
