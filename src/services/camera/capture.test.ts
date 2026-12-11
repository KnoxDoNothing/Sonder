import { describe, expect, it } from 'vitest';
import { CaptureError, captureFrame, fitSize } from './capture';

describe('fitSize', () => {
  it('leaves small images alone', () => expect(fitSize(1080, 1920, 2560)).toEqual({ width: 1080, height: 1920 }));
  it('scales the longer edge down, keeping aspect ratio', () => {
    expect(fitSize(4000, 3000, 2000)).toEqual({ width: 2000, height: 1500 });
    expect(fitSize(3000, 4000, 2000)).toEqual({ width: 1500, height: 2000 });
  });
  it('never returns zero', () => expect(fitSize(10000, 1, 100).height).toBe(1));
});

describe('captureFrame', () => {
  it('refuses a video that has no frame yet', async () => {
    const v = document.createElement('video');
    await expect(captureFrame(v)).rejects.toBeInstanceOf(CaptureError);
  });
});
