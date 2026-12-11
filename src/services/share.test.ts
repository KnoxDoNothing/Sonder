import { afterEach, describe, expect, it, vi } from 'vitest';
import { sharePhoto } from './share';

const file = () => new File([new Uint8Array([1, 2, 3])], 'a.jpg', { type: 'image/jpeg' });
const setNav = (props: Record<string, unknown>) => {
  for (const k of ['share', 'canShare']) Object.defineProperty(navigator, k, { value: undefined, configurable: true });
  for (const [k, v] of Object.entries(props)) Object.defineProperty(navigator, k, { value: v, configurable: true });
};

afterEach(() => vi.restoreAllMocks());

describe('sharePhoto', () => {
  it('uses the share sheet with the file when supported', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    setNav({ share, canShare: () => true });
    const f = file();
    await expect(sharePhoto(f)).resolves.toBe('shared');
    expect(share).toHaveBeenCalledWith(expect.objectContaining({ files: [f] }));
  });

  it('reports cancelled when the user dismisses the sheet (and does not download)', async () => {
    setNav({ share: vi.fn().mockRejectedValue(Object.assign(new Error('x'), { name: 'AbortError' })), canShare: () => true });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    await expect(sharePhoto(file())).resolves.toBe('cancelled');
    expect(click).not.toHaveBeenCalled();
  });

  it('falls back to download when file sharing is unsupported', async () => {
    setNav({});
    (URL as unknown as { createObjectURL: () => string }).createObjectURL = () => 'blob:x';
    (URL as unknown as { revokeObjectURL: () => void }).revokeObjectURL = () => {};
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    await expect(sharePhoto(file())).resolves.toBe('downloaded');
    expect(click).toHaveBeenCalledTimes(1);
  });

  it('falls back to download when share throws a non-abort error', async () => {
    setNav({ share: vi.fn().mockRejectedValue(Object.assign(new Error('x'), { name: 'NotAllowedError' })), canShare: () => true });
    (URL as unknown as { createObjectURL: () => string }).createObjectURL = () => 'blob:x';
    (URL as unknown as { revokeObjectURL: () => void }).revokeObjectURL = () => {};
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    await expect(sharePhoto(file())).resolves.toBe('downloaded');
    expect(click).toHaveBeenCalled();
  });
});
