import type { SceneId, StyleId } from './content';

/** Metadata + small thumbnail. Listing never touches the full-size image. */
export interface PhotoMeta {
  id: string;
  createdAt: number;
  width: number;
  height: number;
  mime: string;
  thumb: ArrayBuffer;
  thumbMime: string;
  byteSize: number;
  facing?: 'user' | 'environment';
  sceneId?: SceneId;
  styleId?: StyleId;
  taskId?: string;
  poseId?: string;
}

export interface PhotoData {
  id: string;
  data: ArrayBuffer;
}

export interface CapturedImage {
  data: ArrayBuffer;
  mime: string;
  width: number;
  height: number;
  thumb: ArrayBuffer;
  thumbMime: string;
}
