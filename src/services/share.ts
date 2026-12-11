export type ShareResult = 'shared' | 'cancelled' | 'downloaded';

/**
 * Opens the system share sheet with the image file. On iOS the sheet includes
 * "Save Image", which is the supported way for a web app to put a photo in the
 * Photos library. Falls back to a normal file download elsewhere.
 * Must be called from a user gesture.
 */
export async function sharePhoto(file: File): Promise<ShareResult> {
  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  if (nav?.share && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title: 'WifeShot' });
      return 'shared';
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') return 'cancelled';
      // Any other failure (e.g. share rejected by policy): fall through to download.
    }
  }
  downloadFile(file);
  return 'downloaded';
}

export function canShareFiles(file?: File): boolean {
  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  if (!nav?.share || !nav.canShare) return false;
  return file ? nav.canShare({ files: [file] }) : true;
}

export function downloadFile(file: File): void {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
