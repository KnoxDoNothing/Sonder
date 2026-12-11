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
  | 'sign-in-setup'  // Google sign-in is not switched on in the Supabase project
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
  'sign-in-setup': 'Google 登入還沒在伺服器端設定好（Supabase 的 Google 登入或「手動連結」沒有開）。請看 docs/cloud-setup.md 第 8 步。',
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

/** Who the cloud thinks this device is. `anonymous` = a guest identity (no email); otherwise a signed-in (Google) account. */
export interface AccountInfo {
  userId: string;
  anonymous: boolean;
  email: string | null;
}

/** What coming back from Google's sign-in page looked like. `none` = this page load is not a sign-in return. */
export type OAuthReturn =
  | { status: 'none' }
  | { status: 'signed-in'; account: AccountInfo }
  | { status: 'error'; kind: 'identity-exists' | 'denied' | 'failed' };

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
  /** The current account, without creating one or touching the network when there is no stored session. */
  getAccount(): Promise<AccountInfo | null>;
  /**
   * Sends the browser to Google's sign-in page (Supabase OAuth, PKCE). An anonymous identity is UPGRADED (linked), so its
   * cloud backups stay; with `replaceAnonymous` the guest identity is dropped and the Google account's own identity is used.
   * In a browser this does not return normally: the page navigates away.
   */
  startGoogleSignIn(opts?: { replaceAnonymous?: boolean }): Promise<void>;
  /** Call once when the page loads after Google redirected back. Does nothing (and loads nothing) unless a sign-in was started here. */
  completeOAuthReturn(): Promise<OAuthReturn>;
  /** Drops the local session only. Cloud data stays and is reachable again by signing in with the same Google account. */
  signOutAccount(): Promise<void>;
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
