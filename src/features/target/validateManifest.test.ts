import { describe, expect, it } from 'vitest';
import type { LibraryEntry } from '@/data/targets/manifest';
import { validateManifest, type ManifestContext } from './validateManifest';
import { imageSize } from '../../../scripts/imageSize';
import { readFileSync } from 'node:fs';

const entry = (o: Partial<LibraryEntry> = {}): LibraryEntry => ({
  id: 'cafe-a', file: 'cafe-a.jpg', sceneId: 'cafe', styleId: 'korean-influencer', taskId: 'cafe-01', poseId: 'classic-looking-back',
  description: '回眸', license: { name: 'CC0', attribution: 'Someone', sourceUrl: 'https://example.com/x' }, width: 800, height: 1200, ...o,
} as LibraryEntry);

const ctx = (inspect: ManifestContext['inspect'] = () => ({ width: 800, height: 1200, bytes: 200_000 })): ManifestContext => ({
  tasksByScene: new Map([['cafe', new Set(['cafe-01'])]]),
  styleIds: new Set(['korean-influencer']),
  poseIds: new Set(['classic-looking-back']),
  inspect,
});
const msgs = (e: LibraryEntry[], c = ctx()) => validateManifest(e, c).map((i) => i.message);

describe('validateManifest', () => {
  it('accepts an empty list and a correct entry', () => {
    expect(msgs([])).toEqual([]);
    expect(msgs([entry()])).toEqual([]);
  });
  it('flags duplicates, unknown scene/style/task/pose', () => {
    expect(msgs([entry(), entry()])).toEqual(['duplicate id']);
    expect(msgs([entry({ sceneId: 'beach' as never })]).some((m) => m.includes('unknown sceneId'))).toBe(true);
    expect(msgs([entry({ styleId: 'nope' as never })])).toEqual(['unknown styleId "nope"']);
    expect(msgs([entry({ taskId: 'cafe-99' })])).toEqual(['taskId "cafe-99" is not a task of scene "cafe"']);
    expect(msgs([entry({ poseId: 'zzz' })])).toEqual(['unknown poseId "zzz"']);
  });
  it('requires a verifiable licence and a shown description', () => {
    expect(msgs([entry({ license: { name: ' ', attribution: 'x' } })])).toEqual(['license.name is empty']);
    expect(msgs([entry({ license: { name: 'CC0', attribution: '' } })])).toEqual(['license.attribution is empty']);
    expect(msgs([entry({ license: { name: 'CC0', attribution: 'x', sourceUrl: 'http://x' } })])).toEqual(['license.sourceUrl must be an https URL']);
    expect(msgs([entry({ description: '  ' })])).toEqual(['description is empty (it is shown to the user)']);
  });
  it('checks the file really exists, is the declared size, usable and not huge', () => {
    expect(msgs([entry()], ctx(() => null))[0]).toContain('does not exist');
    expect(msgs([entry()], ctx(() => ({ width: 640, height: 960, bytes: 1 })))[0]).toContain('declared size 800x1200 but the file is 640x960');
    expect(msgs([entry({ width: 100, height: 150 })], ctx(() => ({ width: 100, height: 150, bytes: 1 })))[0]).toContain('refuses pictures under 256 px');
    expect(msgs([entry()], ctx(() => ({ width: 800, height: 1200, bytes: 2_000_000 })))[0]).toContain('MB');
    expect(msgs([entry({ file: '../x.jpg' })])[0]).toContain('plain jpg/png/webp');
  });
  it('an entry that targets nothing specific must say what it is for', () => {
    expect(msgs([entry({ taskId: undefined, poseId: undefined })])[0]).toContain('needs at least one of');
    expect(msgs([entry({ taskId: undefined, poseId: undefined, shotType: 'half-body' as never })])).toEqual([]);
  });
});

describe('imageSize', () => {
  it('reads a real JPEG header (the e2e fixture is 512x768)', () => {
    expect(imageSize(readFileSync('e2e/support/fixtures/target-512x768.jpg'))).toEqual({ width: 512, height: 768 });
  });
  it('reads PNG headers and rejects junk', () => {
    const png = new Uint8Array(33);
    png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
    png.set([0, 0, 1, 0x40], 16); png.set([0, 0, 0, 200], 20);
    expect(imageSize(png)).toEqual({ width: 320, height: 200 });
    expect(imageSize(new Uint8Array([1, 2, 3]))).toBeNull();
    expect(imageSize(new TextEncoder().encode('<html>not an image at all, long enough to pass the length gate</html>'))).toBeNull();
  });
});
