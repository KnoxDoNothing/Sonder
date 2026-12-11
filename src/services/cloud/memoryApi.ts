import { randomUUID } from 'node:crypto';
import { CloudError, FunctionHttpError, type AccountInfo, type BackupInput, type OAuthReturn, type CloudApi, type CloudErrorKind, type InvokeOptions, type ProfileBackup } from '@/types/cloud';

/** In-memory cloud for tests. NOT used by the app. Mirrors the server rules we rely on (idempotent upload, per-user cap, isolation). */
export class MemoryCloudApi implements CloudApi {
  configured = true;
  userId: string | null = null;
  objects = new Map<string, ArrayBuffer>();
  rows = new Map<string, { userId: string; byteSize: number }>();
  profile: ProfileBackup | null = null;
  calls: string[] = [];
  maxPhotos = 500;
  private failures: { kind: CloudErrorKind; times: number; on?: string }[] = [];
  active = 0;
  maxActive = 0;

  failNext(kind: CloudErrorKind, times = 1, on?: string) {
    this.failures.push({ kind, times, on });
  }
  private maybeFail(op: string) {
    const f = this.failures.find((x) => x.times > 0 && (!x.on || x.on === op));
    if (f) {
      f.times--;
      throw new CloudError(f.kind);
    }
  }

  googleEmail: string | null = null;
  oauthReturn: OAuthReturn = { status: 'none' };
  signInStarts: { replaceAnonymous: boolean }[] = [];
  async getAccount(): Promise<AccountInfo | null> {
    return this.userId ? { userId: this.userId, anonymous: !this.googleEmail, email: this.googleEmail } : null;
  }
  async startGoogleSignIn(opts: { replaceAnonymous?: boolean } = {}) {
    this.maybeFail('signIn');
    this.signInStarts.push({ replaceAnonymous: !!opts.replaceAnonymous });
  }
  async completeOAuthReturn(): Promise<OAuthReturn> {
    const r = this.oauthReturn;
    this.oauthReturn = { status: 'none' };
    return r;
  }
  async signOutAccount() {
    this.googleEmail = null;
    this.userId = null;
  }

  async getIdentity() {
    return this.userId ? { userId: this.userId } : null;
  }
  async ensureIdentity() {
    this.calls.push('ensureIdentity');
    this.maybeFail('ensureIdentity');
    this.userId ??= randomUUID();
    return { userId: this.userId };
  }
  /** Simulates the browser being wiped / session lost: a new anonymous identity is issued next time. */
  loseIdentity() {
    this.userId = null;
  }

  async uploadAndRegister(input: BackupInput) {
    this.calls.push(`upload:${input.photoId}`);
    this.active++;
    this.maxActive = Math.max(this.maxActive, this.active);
    try {
      await new Promise((r) => setTimeout(r, 1));
      this.maybeFail('upload');
      const { userId } = await this.ensureIdentity();
      const path = `${userId}/${input.photoId}`;
      if (!this.objects.has(path)) this.objects.set(path, input.data); // duplicate upload is accepted (idempotent)
      if (!this.rows.has(input.photoId)) {
        const mine = [...this.rows.values()].filter((r) => r.userId === userId).length;
        if (mine >= this.maxPhotos) throw new CloudError('quota');
        this.rows.set(input.photoId, { userId, byteSize: input.data.byteLength });
      }
    } finally {
      this.active--;
    }
  }
  async deletePhoto(photoId: string) {
    this.calls.push(`delete:${photoId}`);
    this.maybeFail('delete');
    const row = this.rows.get(photoId);
    if (row && row.userId === this.userId) {
      this.objects.delete(`${row.userId}/${photoId}`);
      this.rows.delete(photoId);
    }
  }
  async deleteAllData() {
    this.calls.push('deleteAll');
    this.maybeFail('deleteAll');
    for (const [id, r] of [...this.rows]) if (r.userId === this.userId) this.rows.delete(id);
    for (const k of [...this.objects.keys()]) if (k.startsWith(`${this.userId}/`)) this.objects.delete(k);
    this.profile = null;
    this.userId = null;
  }
  async backupProfile(p: ProfileBackup) {
    this.calls.push('profile');
    this.maybeFail('profile');
    this.profile = p;
  }
  /** Scripted function responses for tests: path → handler. Unknown paths answer 404. */
  functions = new Map<string, (opts: InvokeOptions) => Promise<{ status: number; data: unknown }> | { status: number; data: unknown }>();
  async invoke(path: string, opts: InvokeOptions = {}) {
    this.calls.push(`invoke:${path}`);
    this.maybeFail('invoke');
    if (!opts.anonymous) await this.ensureIdentity();
    const h = this.functions.get(path);
    if (!h) throw new FunctionHttpError(404, 'not_found');
    return h(opts);
  }
  async usage() {
    const mine = [...this.rows.values()].filter((r) => r.userId === this.userId);
    return { photoCount: mine.length, totalBytes: mine.reduce((a, r) => a + r.byteSize, 0) };
  }
}
