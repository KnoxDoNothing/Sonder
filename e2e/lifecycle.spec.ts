import { test, expect, type Page } from '@playwright/test';

test.use({
  permissions: ['camera'],
  launchOptions: {
    ...(process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {}),
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  },
});

const seed = (page: Page, state: Record<string, unknown> = {}) =>
  page.addInitScript((st) => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.setItem('wifeshot-settings', JSON.stringify({ state: { introSeen: true, cameraPrimed: true, ...st }, version: 0 }));
      sessionStorage.setItem('seeded', '1');
    }
  }, state);

const trackState = (page: Page) =>
  page.evaluate(() => (window as unknown as { __track?: MediaStreamTrack }).__track?.readyState ?? 'none');
const grabTrack = (page: Page) =>
  page.evaluate(() => {
    const v = document.querySelector('video') as HTMLVideoElement;
    (window as unknown as { __track: MediaStreamTrack }).__track = (v.srcObject as MediaStream).getVideoTracks()[0];
  });
const setHidden = (page: Page, hidden: boolean) =>
  page.evaluate((h) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);

test.describe('background / foreground (iOS app switching)', () => {
  test('hiding the page releases the camera; returning resumes it', async ({ page }) => {
    await seed(page);
    await page.goto('/camera');
    await expect(page.getByTestId('shutter')).toBeEnabled();
    await grabTrack(page);
    expect(await trackState(page)).toBe('live');

    await setHidden(page, true);
    await expect(page.getByText('相機已暫停')).toBeVisible();
    expect(await trackState(page)).toBe('ended');
    await expect(page.getByTestId('shutter')).toBeDisabled();

    await setHidden(page, false);
    await expect(page.getByTestId('shutter')).toBeEnabled();
    const fresh = await page.evaluate(() => {
      const v = document.querySelector('video') as HTMLVideoElement;
      return (v.srcObject as MediaStream).getVideoTracks()[0].readyState;
    });
    expect(fresh).toBe('live');
  });

  test('a countdown in progress is cancelled when the page is hidden (no photo taken in the background)', async ({ page }) => {
    await seed(page);
    await page.goto('/camera');
    await expect(page.getByTestId('shutter')).toBeEnabled();
    await page.getByRole('button', { name: /倒數/ }).click();
    await page.getByTestId('shutter').click();
    await expect(page.getByTestId('countdown')).toBeVisible();
    await setHidden(page, true);
    await expect(page.getByText('相機已暫停')).toBeVisible();
    await page.waitForTimeout(3500);
    await expect(page).toHaveURL(/\/camera$/);
    await setHidden(page, false);
    await expect(page.getByTestId('shutter')).toBeEnabled();
    await expect(page.getByTestId('countdown')).toHaveCount(0);
  });

  test('the OS ending the track (e.g. an incoming call) shows a recoverable paused state', async ({ page }) => {
    await seed(page);
    await page.goto('/camera');
    await expect(page.getByTestId('shutter')).toBeEnabled();
    await page.evaluate(() => {
      const v = document.querySelector('video') as HTMLVideoElement;
      const t = (v.srcObject as MediaStream).getVideoTracks()[0];
      t.stop();
      t.dispatchEvent(new Event('ended')); // stop() does not fire 'ended' by spec; the OS-initiated end does
    });
    await expect(page.getByText('相機已暫停')).toBeVisible();
    await page.getByRole('button', { name: '重新開啟' }).click();
    await expect(page.getByTestId('shutter')).toBeEnabled();
  });
});

test.describe('permission and device failures (getUserMedia stubbed to reject)', () => {
  const stub = (page: Page, name: string, succeedOnRetry = false) =>
    page.addInitScript(
      ({ name, succeedOnRetry }) => {
        const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
        let calls = 0;
        navigator.mediaDevices.getUserMedia = (c) => {
          calls++;
          if (succeedOnRetry && calls > 1) return real(c);
          return Promise.reject(Object.assign(new Error(name), { name }));
        };
      },
      { name, succeedOnRetry },
    );

  test('permission denied shows how to fix it in iOS settings, and retry works once allowed', async ({ page }) => {
    await seed(page);
    await stub(page, 'NotAllowedError', true);
    await page.goto('/camera');
    const alert = page.getByRole('alert');
    await expect(alert).toContainText('沒有相機權限');
    await expect(alert).toContainText('設定');
    await expect(page.getByTestId('shutter')).toBeDisabled();
    await page.getByRole('button', { name: '重試' }).click();
    await expect(page.getByTestId('shutter')).toBeEnabled();
  });

  test('camera in use by another app is reported distinctly', async ({ page }) => {
    await seed(page);
    await stub(page, 'NotReadableError');
    await page.goto('/camera');
    await expect(page.getByRole('alert')).toContainText('相機被其他程式使用中');
  });

  test('no camera device is reported distinctly', async ({ page }) => {
    await seed(page);
    await stub(page, 'NotFoundError');
    await page.goto('/camera');
    await expect(page.getByRole('alert')).toContainText('找不到相機');
  });

  test('failure does not leave a stuck "starting" state or a running stream', async ({ page }) => {
    await seed(page);
    await stub(page, 'NotAllowedError');
    await page.goto('/camera');
    await expect(page.getByRole('alert')).toBeVisible();
    expect(await page.evaluate(() => (document.querySelector('video') as HTMLVideoElement).srcObject)).toBeNull();
  });
});

test.describe('offline and PWA', () => {
  test('after the first load the app works offline, including pose images', async ({ page, context }) => {
    await seed(page);
    await page.goto('/');
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload(); // now controlled by the service worker
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

    await context.setOffline(true);
    await page.reload();
    await expect(page.getByRole('link', { name: '開始 AI 智慧拍照' })).toBeVisible();

    await page.goto('/guide'); // full navigation, served from the precache
    await expect(page.getByText(/63 種姿勢/)).toBeVisible();
    const img = page.locator('img[alt$="示意圖"]').first();
    await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth)).toBeGreaterThan(0);
  });

  test('a photo can be taken and saved while offline', async ({ page, context }) => {
    await seed(page);
    await page.goto('/');
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    await context.setOffline(true);
    await page.goto('/camera');
    await expect(page.getByTestId('shutter')).toBeEnabled();
    await page.getByTestId('shutter').click();
    await page.getByRole('button', { name: '儲存' }).click();
    await expect(page.getByText(/已存在這支手機裡/)).toBeVisible();
    await page.goto('/gallery');
    await expect(page.getByTestId('gallery-item')).toHaveCount(1);
  });

  test('iOS Safari (not installed) sees the Add-to-Home-Screen hint; dismissal sticks', async ({ page }) => {
    await seed(page, { cameraPrimed: false });
    await page.goto('/');
    await expect(page.getByText('加到主畫面，用起來更像 App')).toBeVisible();
    await page.getByRole('button', { name: '知道了' }).click();
    await expect(page.getByText('加到主畫面，用起來更像 App')).toHaveCount(0);
    await page.reload();
    await expect(page.getByText('加到主畫面，用起來更像 App')).toHaveCount(0);
  });

  test('settings shows real storage numbers and can delete all photos', async ({ page }) => {
    await seed(page);
    await page.goto('/camera');
    await expect(page.getByTestId('shutter')).toBeEnabled();
    await page.getByTestId('shutter').click();
    await page.getByRole('button', { name: '儲存' }).click();
    await expect(page.getByText(/已存在這支手機裡/)).toBeVisible();
    await page.goto('/settings');
    await expect(page.getByTestId('storage-status')).toContainText('1 張');
    page.once('dialog', (d) => d.accept());
    await page.getByRole('button', { name: '刪除所有照片' }).click();
    await expect(page.getByTestId('storage-status')).toContainText('0 張');
  });
});
