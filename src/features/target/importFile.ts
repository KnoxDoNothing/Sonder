import { isUsableImage } from './resolver';

/** Largest file we will even try to read. Phone photos are usually 2–8 MB; the picture is shrunk before it is stored. */
export const MAX_IMPORT_BYTES = 25 * 1024 * 1024;
const ALLOWED = new Set(['image/jpeg', 'image/png', 'image/webp']);

export type ImportProblem = 'type' | 'size' | 'empty' | 'decode' | 'shape';

export const importProblemText: Record<ImportProblem, string> = {
  type: '只能匯入 JPEG、PNG 或 WebP 圖片。（iPhone 的 HEIC 照片請在相簿選取時選「最相容」，或先在 Gemini／ChatGPT 下載成 JPEG。）',
  size: '這個檔案太大了（上限 25 MB）。',
  empty: '這個檔案是空的。',
  decode: '這個檔案不是可以顯示的圖片（可能已損壞）。',
  shape: '圖片太小（短邊至少 256 px）或形狀太極端，不適合當目標照片。',
};

/** Checks what the browser tells us about a picked file, before reading it. */
export function checkPickedFile(f: { type: string; size: number }): ImportProblem | null {
  if (!f.size) return 'empty';
  if (!ALLOWED.has(f.type.toLowerCase())) return 'type';
  if (f.size > MAX_IMPORT_BYTES) return 'size';
  return null;
}

/** Checks the decoded picture. */
export function checkDecoded(width: number, height: number): ImportProblem | null {
  return isUsableImage(width, height) ? null : 'shape';
}
