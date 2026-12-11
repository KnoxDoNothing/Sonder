import { describe, expect, it } from 'vitest';
import { MAX_IMPORT_BYTES, checkDecoded, checkPickedFile } from './importFile';

describe('checkPickedFile', () => {
  it('accepts JPEG, PNG and WebP', () => {
    for (const type of ['image/jpeg', 'image/png', 'image/webp', 'IMAGE/JPEG']) expect(checkPickedFile({ type, size: 500_000 })).toBeNull();
  });
  it('rejects other types (HEIC, GIF, SVG, text, unknown)', () => {
    for (const type of ['image/heic', 'image/gif', 'image/svg+xml', 'text/html', '']) expect(checkPickedFile({ type, size: 500_000 })).toBe('type');
  });
  it('rejects empty and oversized files, with the boundary exact', () => {
    expect(checkPickedFile({ type: 'image/jpeg', size: 0 })).toBe('empty');
    expect(checkPickedFile({ type: 'image/jpeg', size: MAX_IMPORT_BYTES })).toBeNull();
    expect(checkPickedFile({ type: 'image/jpeg', size: MAX_IMPORT_BYTES + 1 })).toBe('size');
  });
});
describe('checkDecoded', () => {
  it('uses the same usability rule as every other reference photo', () => {
    expect(checkDecoded(1024, 1536)).toBeNull();
    expect(checkDecoded(200, 300)).toBe('shape');
    expect(checkDecoded(4000, 1000)).toBe('shape');
  });
});
