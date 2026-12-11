import { test, expect, type Page } from '@playwright/test';

// A real MediaStream from Chromium's synthetic video device (not a static image).
test.use({
  permissions: ['camera'],
  launchOptions: {
    ...(process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {}),
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  },
});

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.setItem('wifeshot-settings', JSON.stringify({ state: { introSeen: true, cameraPrimed: false }, version: 0 }));
      sessionStorage.setItem('seeded', '1');
    }
  });
});

const liveTracks = (page: Page) =>
  page.evaluate(() => {
    const v = document.querySelector('video') as HTMLVideoElement | null;
    const s = v?.srcObject as MediaStream | null | undefined;
    return s ? s.getTracks().filter((t) => t.readyState === 'live').length : 0;
  });

async function openCamera(page: Page) {
  await page.goto('/camera');
  await page.getByRole('button', { name: '開啟相機' }).click();
  await expect(page.getByTestId('shutter')).toBeEnabled();
}

test('opens a real camera stream with video frames', async ({ page }) => {
  await openCamera(page);
  const info = await page.evaluate(() => {
    const v = document.querySelector('video') as HTMLVideoElement;
    return { w: v.videoWidth, h: v.videoHeight, ready: v.readyState, hasStream: v.srcObject instanceof MediaStream };
  });
  expect(info.hasStream).toBe(true);
  expect(info.w).toBeGreaterThan(0);
  expect(info.ready).toBeGreaterThanOrEqual(2);
  expect(await liveTracks(page)).toBe(1);
});

for (const [label, size] of [['width-limited (portrait screen)', { width: 390, height: 844 }], ['height-limited (short, wide screen)', { width: 900, height: 400 }]] as const) {
test(`the grid overlays exactly the picture that will be saved: ${label}`, async ({ page }) => {
  await page.setViewportSize(size);
  await openCamera(page);
  const m = await page.evaluate(() => {
    const v = document.querySelector('video') as HTMLVideoElement;
    const g = document.querySelector('[data-testid="camera-grid"]')!.getBoundingClientRect();
    return { vw: v.videoWidth, vh: v.videoHeight, gw: g.width, gh: g.height, gl: g.left, gr: g.right, gt: g.top, gb: g.bottom, W: innerWidth, H: innerHeight };
  });
  expect(Math.abs(m.gw / m.gh - m.vw / m.vh)).toBeLessThan(0.02);
  expect(m.gl).toBeGreaterThanOrEqual(-0.5);
  expect(m.gr).toBeLessThanOrEqual(m.W + 0.5);
  expect(m.gt).toBeGreaterThanOrEqual(-0.5);
  expect(m.gb).toBeLessThanOrEqual(m.H + 0.5);
});
}

test('grid toggles, and the timer cycles', async ({ page }) => {
  await openCamera(page);
  await expect(page.getByTestId('camera-grid')).toBeVisible();
  await page.getByRole('button', { name: '九宮格' }).click();
  await expect(page.getByTestId('camera-grid')).toHaveCount(0);
  await page.getByRole('button', { name: /倒數/ }).click();
  await expect(page.getByRole('button', { name: '倒數 3 秒' })).toBeVisible();
});

test('capture → preview → save → appears in gallery → detail shows the image → delete', async ({ page }) => {
  await openCamera(page);
  await page.getByTestId('shutter').click();
  await expect(page).toHaveURL(/\/preview$/);
  const img = page.getByTestId('preview-image');
  await expect(img).toBeVisible();
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth)).toBeGreaterThan(0);

  // Leaving for the preview must have released the camera.
  expect(await page.evaluate(() => document.querySelectorAll('video').length)).toBe(0);

  await page.getByRole('button', { name: '儲存' }).click();
  await expect(page.getByText(/已存在這支手機裡/)).toBeVisible();

  await page.getByRole('link', { name: '看我的美照' }).click();
  await expect(page.getByTestId('gallery-item')).toHaveCount(1);
  await page.getByTestId('gallery-item').click();
  const detail = page.getByTestId('detail-image');
  await expect.poll(() => detail.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth)).toBeGreaterThan(0);

  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: '刪除照片' }).click();
  await expect(page).toHaveURL(/\/gallery$/);
  await expect(page.getByText('還沒有照片')).toBeVisible();
});

test('saved photo is a valid JPEG with the stream resolution, and persists across reload', async ({ page }) => {
  await openCamera(page);
  const stream = await page.evaluate(() => {
    const v = document.querySelector('video') as HTMLVideoElement;
    return { w: v.videoWidth, h: v.videoHeight };
  });
  await page.getByTestId('shutter').click();
  await page.getByRole('button', { name: '儲存' }).click();
  await expect(page.getByText(/已存在這支手機裡/)).toBeVisible();

  const stored = await page.evaluate(
    () =>
      new Promise<{ head: number[]; width: number; height: number; size: number }>((resolve, reject) => {
        const open = indexedDB.open('wifeshot');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction(['photos', 'photoData'], 'readonly');
          const meta = tx.objectStore('photos').getAll();
          const data = tx.objectStore('photoData').getAll();
          tx.oncomplete = () => {
            const m = meta.result[0];
            const d = new Uint8Array(data.result[0].data);
            resolve({ head: Array.from(d.slice(0, 3)), width: m.width, height: m.height, size: d.length });
          };
        };
      }),
  );
  expect(stored.head).toEqual([0xff, 0xd8, 0xff]); // JPEG magic number
  expect(stored.width).toBe(stream.w);
  expect(stored.height).toBe(stream.h);
  expect(stored.size).toBeGreaterThan(1000);

  await page.reload();
  await page.goto('/gallery');
  await expect(page.getByTestId('gallery-item')).toHaveCount(1);
});

test('switching camera releases the old stream (never two live tracks)', async ({ page }) => {
  await openCamera(page);
  await page.getByRole('button', { name: '切換前後鏡頭' }).click();
  await expect(page.getByRole('button', { name: '切換前後鏡頭' })).toContainText('前鏡頭');
  await expect(page.getByTestId('shutter')).toBeEnabled();
  expect(await liveTracks(page)).toBe(1);
  // Front preview is mirrored; the saved image must not be.
  expect(await page.getByTestId('camera-video').evaluate((el) => getComputedStyle(el).transform)).toBe('matrix(-1, 0, 0, 1, 0, 0)');
  await page.getByRole('button', { name: '切換前後鏡頭' }).click();
  await expect(page.getByRole('button', { name: '切換前後鏡頭' })).toContainText('後鏡頭');
  await expect(page.getByTestId('shutter')).toBeEnabled();
  expect(await liveTracks(page)).toBe(1);
});

test('camera tracks are actually ended when leaving the page (no leaked stream)', async ({ page }) => {
  await openCamera(page);
  // Keep a handle on the real track so we can inspect it after the page is gone.
  await page.evaluate(() => {
    const v = document.querySelector('video') as HTMLVideoElement;
    (window as unknown as { __track: MediaStreamTrack }).__track = (v.srcObject as MediaStream).getVideoTracks()[0];
  });
  expect(await page.evaluate(() => (window as unknown as { __track: MediaStreamTrack }).__track.readyState)).toBe('live');
  await page.getByRole('button', { name: '離開相機' }).click();
  await expect(page.getByTestId('camera-studio')).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { __track: MediaStreamTrack }).__track.readyState)).toBe('ended');
});

test('exit button goes home when the app was launched directly into the camera', async ({ page }) => {
  await openCamera(page);
  await page.getByRole('button', { name: '離開相機' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('link', { name: '開始 AI 智慧拍照' })).toBeVisible();
});

test('countdown takes the photo after the timer, and can be cancelled', async ({ page }) => {
  await openCamera(page);
  await page.getByRole('button', { name: /倒數/ }).click(); // 3s
  await page.getByTestId('shutter').click();
  await expect(page.getByTestId('countdown')).toBeVisible();
  await page.getByTestId('shutter').click(); // cancel
  await expect(page.getByTestId('countdown')).toHaveCount(0);
  await page.waitForTimeout(3500);
  await expect(page).toHaveURL(/\/camera$/); // cancelled: no photo taken

  await page.getByTestId('shutter').click();
  await expect(page).toHaveURL(/\/preview$/, { timeout: 6000 });
});

test('reloading the preview page does not show a phantom photo', async ({ page }) => {
  await openCamera(page);
  await page.getByTestId('shutter').click();
  await expect(page).toHaveURL(/\/preview$/);
  await page.reload();
  await expect(page).toHaveURL(/\/camera$/);
});

test('coach overlay shows one instruction at a time and advances on tap', async ({ page }) => {
  await page.goto('/scenes');
  await page.getByRole('button', { name: /咖啡廳/ }).click();
  await page.getByRole('button', { name: /韓系網美/ }).click();
  await page.getByRole('link', { name: '產生拍攝計畫' }).click();
  await page.getByRole('button', { name: '開始第一個任務' }).click();
  await page.getByRole('link', { name: '看逐步指導' }).click();
  await page.getByRole('link', { name: '開啟相機拍這張' }).click();
  // No target photo exists for this guest, so the formal flow is gated; the person may still shoot freely.
  await expect(page.getByTestId('camera-gate')).toBeVisible();
  await expect(page.getByTestId('shutter')).toBeDisabled();
  await page.getByRole('button', { name: '自由拍攝（不對照目標）' }).click();
  await page.getByRole('button', { name: '開啟相機' }).click();
  const hint = page.getByRole('button', { name: '下一則提示' });
  await expect(hint).toBeVisible();
  const first = await hint.innerText();
  expect(first).toContain('任務 1/10');
  await hint.click();
  expect(await hint.innerText()).not.toBe(first);
  await expect(page.getByRole('button', { name: '下一則提示' })).toHaveCount(1);
});

test('second visit starts the camera directly after the first explicit open', async ({ page }) => {
  await openCamera(page);
  await page.getByRole('button', { name: '離開相機' }).click();
  await page.goto('/camera');
  await expect(page.getByTestId('shutter')).toBeEnabled();
});
