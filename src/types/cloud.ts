export type BackupStatus = 'uploading' | 'synced' | 'failed';

/** Local record of a photo's cloud-backup state. Absent = never backed up. */
export interface BackupRecord {
  photoId: string;
  status: BackupStatus;
  at: number;
  /** Cloud identity that holds the copy (a backup is meaningless under a different identity). */
  userId?: string;
  error?: CloudErrorKind;
}

export type CloudErrorKind =
  | 'not-configured' // no Supabase URL/key in this build
  | 'consent'        // user has not agreed to cloud backup
  | 'network'
  | 'auth'           // identity missing/expired/rejected
  | 'rate'           // too many requests
  | 'quota'          // per-user photo cap
  | 'server';

export class CloudError extends Error {
  constructor(public kind: CloudErrorKind, message?: string) {
    super(message ?? kind);
    this.name = 'CloudError';
  }
}

export const cloudErrorText: Record<CloudErrorKind, string> = {
  'not-configured': '這個版本還沒有連接雲端服務。',
  consent: '還沒有同意雲端備份。',
  network: '連不上網路，請稍後再試。',
  auth: '雲端身分失效了（可能清除過瀏覽器資料）。舊的雲端備份無法再從這支手機管理。',
  rate: '操作太頻繁，請稍等一下再試。',
  quota: '雲端已達照片數量上限（500 張）。',
  server: '雲端暫時出了問題，請稍後再試。',
};

export interface BackupInput {
  photoId: string;
  mime: string;
  width: number;
  height: number;
  takenAt?: number;
  sceneId?: string;
  styleId?: string;
  poseId?: string;
  taskKey?: string;
  data: ArrayBuffer;
}

export interface ProfileBackup {
  nickname: string;
  preferences: Record<string, unknown>;
}

/** Everything the app needs from a cloud backend. Real implementation: Supabase. Test double: memoryApi. */
export interface CloudApi {
  readonly configured: boolean;
  /** Existing identity without creating one or touching the network when possible. */
  getIdentity(): Promise<{ userId: string } | null>;
  /** Creates an anonymous identity if none exists. Call only after the user consented. */
  ensureIdentity(): Promise<{ userId: string }>;
  /** Uploads the file to the caller's private folder, then registers it. Idempotent. */
  uploadAndRegister(input: BackupInput): Promise<void>;
  deletePhoto(photoId: string): Promise<void>;
  /** Deletes ALL cloud data and the anonymous identity. */
  deleteAllData(): Promise<void>;
  backupProfile(profile: ProfileBackup): Promise<void>;
  usage(): Promise<{ photoCount: number; totalBytes: number }>;
  /** Calls an Edge Function as the signed-in anonymous user (creates the identity if needed). Throws FunctionHttpError / CloudError. */
  invoke(path: string, opts?: InvokeOptions): Promise<{ status: number; data: unknown }>;
}

/** A non-2xx answer from an Edge Function, with the machine-readable code it returned (never a message from upstream). */
export class FunctionHttpError extends Error {
  constructor(public status: number, public code: string) {
    super(`function ${status} ${code}`);
    this.name = 'FunctionHttpError';
  }
}

export interface InvokeOptions {
  method?: 'GET' | 'POST';
  body?: unknown;
  timeoutMs?: number;
  signal?: AbortSignal;
  /** Do not create or use an anonymous identity (for public, data-free routes such as /ai/status). */
  anonymous?: boolean;
}
