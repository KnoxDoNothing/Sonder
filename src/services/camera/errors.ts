export type CameraErrorKind =
  | 'denied'       // user or iOS setting blocked camera access
  | 'no-camera'    // no matching device
  | 'in-use'       // another app/tab holds the camera, or hardware error
  | 'insecure'     // not HTTPS / not a secure context
  | 'unsupported'  // no mediaDevices.getUserMedia at all
  | 'unknown';

export class CameraError extends Error {
  constructor(public kind: CameraErrorKind, public cause?: unknown) {
    super(kind);
    this.name = 'CameraError';
  }
}

/** Thrown when a start() was overtaken by a newer start()/stop(). Not a user-facing error. */
export class CameraSupersededError extends Error {
  constructor() {
    super('superseded');
    this.name = 'CameraSupersededError';
  }
}

export function classifyCameraError(err: unknown): CameraErrorKind {
  const name = (err as { name?: string } | null)?.name ?? '';
  switch (name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
      return 'denied';
    case 'NotFoundError':
    case 'DevicesNotFoundError':
    case 'OverconstrainedError':
    case 'ConstraintNotSatisfiedError':
      return 'no-camera';
    case 'NotReadableError':
    case 'TrackStartError':
    case 'AbortError':
      return 'in-use';
    case 'SecurityError':
      return 'insecure';
    case 'TypeError':
      // getUserMedia throws TypeError for empty/invalid constraints and on some insecure origins.
      return 'unknown';
    default:
      return 'unknown';
  }
}

export const cameraErrorMessage: Record<CameraErrorKind, { title: string; body: string }> = {
  denied: {
    title: '沒有相機權限',
    body: '請到 iPhone「設定 → Safari → 相機」改成「詢問」或「允許」，再回來按重試。如果已加到主畫面，也可以刪除後重新加入再允許一次。',
  },
  'no-camera': { title: '找不到相機', body: '這台裝置沒有可用的相機，或找不到指定的鏡頭。可以試著切換前後鏡頭。' },
  'in-use': { title: '相機被其他程式使用中', body: '請關閉其他正在使用相機的 App 或分頁，再按重試。' },
  insecure: { title: '需要安全連線', body: '相機只能在 HTTPS（或 localhost）下使用。請改用 https 網址開啟。' },
  unsupported: { title: '這個瀏覽器不支援相機', body: '請使用較新的 iPhone Safari 開啟。' },
  unknown: { title: '相機無法啟動', body: '發生未預期的錯誤，請再試一次。' },
};
