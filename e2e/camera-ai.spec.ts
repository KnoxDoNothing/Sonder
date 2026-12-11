import { test, expect, type Page } from '@playwright/test';
import { SupabaseStub, stubAiProvider } from './support/supabaseStub';

test.use({
  permissions: ['camera'],
  launchOptions: {
    ...(process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {}),
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  },
});

const OFFICIAL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task';
/** NOT a real model: a zip-looking blob of a plausible size, enough to test downloading, validating and storing. */
const fakeModel = () => { const b = Buffer.alloc(700_000, 1); b.set([0x50, 0x4b, 0x03, 0x04]); return b; };
const CORS = { 'access-control-allow-origin': '*' };

let stub: SupabaseStub;
async function setup(page: Page) {
  stub = new SupabaseStub();
  stub.aiProvider = stubAiProvider({});
  await stub.install(page);
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.setItem('wifeshot-settings', JSON.stringify({ state: { introSeen: true, cameraPrimed: true, consentTargetGeneration: true }, version: 0 }));
      sessionStorage.setItem('seeded', '1');
    }
  });
}
async function toCamera(page: Page) {
  await page.goto('/scenes');
  await page.getByRole('button', { name: /咖啡廳/ }).click();
  await page.getByRole('button', { name: /韓系網美/ }).click();
  await page.getByRole('link', { name: '產生拍攝計畫' }).click();
  await page.getByRole('button', { name: '開始第一個任務' }).click();
  await expect(page.getByTestId('target-image')).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: '開始拍攝' }).click();
  await expect(page.getByTestId('shutter')).toBeEnabled();
}
const storedModelSize = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        const open = indexedDB.open('wifeshot');
        open.onerror = () => resolve(-1);
        open.onsuccess = () => {
          const db = open.result;
          if (!db.objectStoreNames.contains('poseModel')) return resolve(-2);
          const r = db.transaction('poseModel').objectStore('poseModel').get('lite');
          r.onsuccess = () => resolve(r.result ? (r.result.bytes as ArrayBuffer).byteLength : 0);
          r.onerror = () => resolve(-1);
        };
      }),
  );

test.describe('on-device pose model download', () => {
  test('nothing is downloaded until the button is pressed; then the official file is stored on the device and used', async ({ page }) => {
    await setup(page);
    const asked: string[] = [];
    await page.route(OFFICIAL, (route) => { asked.push(route.request().url()); return route.fulfill({ status: 200, contentType: 'application/octet-stream', headers: CORS, body: fakeModel() }); });
    await toCamera(page);
    const box = page.getByTestId('model-download');
    await expect(box).toBeVisible();
    await expect(box).toContainText('Google 會看到你的網路位址');
    await page.waitForTimeout(500);
    expect(asked).toEqual([]);
    expect(await storedModelSize(page)).toBe(0);

    await box.getByRole('button', { name: /下載姿勢模型/ }).click();
    await expect.poll(() => storedModelSize(page)).toBe(700_000);
    expect(asked).toEqual([OFFICIAL]);
    // the download is not a real model, so MediaPipe refuses it: the screen says the checks cannot run, and offers no endless retry loop
    await expect(page.getByTestId('live-commands')).toContainText(/無法執行姿勢檢查/);
    await expect(page.getByTestId('model-download')).toHaveCount(0);
  });

  test('a failed download is explained, nothing is stored, and the button stays', async ({ page }) => {
    await setup(page);
    await page.route(OFFICIAL, (route) => route.fulfill({ status: 403, headers: CORS, body: 'denied' }));
    await toCamera(page);
    await page.getByRole('button', { name: /下載姿勢模型/ }).click();
    await expect(page.getByTestId('model-error')).toContainText('下載失敗');
    expect(await storedModelSize(page)).toBe(0);
    await expect(page.getByRole('button', { name: /下載姿勢模型/ })).toBeEnabled();
  });

  test('a download that is not a model (an HTML page, a bad file) is refused and not stored', async ({ page }) => {
    await setup(page);
    await page.route(OFFICIAL, (route) => route.fulfill({ status: 200, contentType: 'application/octet-stream', headers: CORS, body: Buffer.alloc(800_000, 7) }));
    await toCamera(page);
    await page.getByRole('button', { name: /下載姿勢模型/ }).click();
    await expect(page.getByTestId('model-error')).toContainText('不是有效的模型');
    expect(await storedModelSize(page)).toBe(0);
  });

  test('a blocked network request is reported, not left spinning', async ({ page }) => {
    await setup(page);
    await page.route(OFFICIAL, (route) => route.abort('failed'));
    await toCamera(page);
    await page.getByRole('button', { name: /下載姿勢模型/ }).click();
    await expect(page.getByTestId('model-error')).toContainText('下載失敗');
    await expect(page.getByRole('button', { name: /下載姿勢模型/ })).toBeEnabled();
  });

  test('once stored, a later visit uses the stored copy and does not ask for the shipped file or the network', async ({ page }) => {
    await setup(page);
    await page.route(OFFICIAL, (route) => route.fulfill({ status: 200, contentType: 'application/octet-stream', headers: CORS, body: fakeModel() }));
    await toCamera(page);
    await page.getByRole('button', { name: /下載姿勢模型/ }).click();
    await expect.poll(() => storedModelSize(page)).toBe(700_000);
    const shippedAsked: string[] = [];
    page.on('request', (r) => { if (r.url().includes('/models/pose_landmarker_lite.task') || r.url().includes('storage.googleapis.com')) shippedAsked.push(r.url()); });
    await page.reload();
    await expect(page.getByTestId('shutter')).toBeEnabled({ timeout: 20_000 });
    await expect(page.getByTestId('live-commands')).toContainText(/無法執行姿勢檢查/);
    expect(shippedAsked).toEqual([]);
  });

  test('the auto-shutter switch exists, is off by default, and is disabled while the on-device checks are not running', async ({ page }) => {
    await setup(page);
    await toCamera(page);
    const sw = page.getByTestId('auto-shutter');
    await expect(sw).toHaveAttribute('aria-pressed', 'false');
    await expect(sw).toBeDisabled();
    await expect(page.getByTestId('ready-cue')).toHaveCount(0);
  });
});

test.describe('after saving a photo', () => {
  test('"next task" marks this task done and opens the next one; the last one goes back to the plan', async ({ page }) => {
    await setup(page);
    await toCamera(page);
    await page.getByTestId('shutter').click();
    await page.getByRole('button', { name: '儲存' }).click();
    await expect(page.getByRole('button', { name: /下一個任務（2 \/ \d+）/ })).toBeVisible();
    await expect(page.getByRole('link', { name: '這個任務再拍一張' })).toBeVisible();
    await page.getByRole('button', { name: /下一個任務/ }).click();
    await expect(page).toHaveURL(/\/task$/);
    const setup1 = await page.evaluate(() => JSON.parse(localStorage.getItem('wifeshot-setup') ?? '{}').state);
    expect(setup1.taskIndex).toBe(1);
    expect(setup1.confirmedTaskIds).toHaveLength(1);
    await expect(page.getByText(/任務 2 \/ /)).toBeVisible();
  });

  test('the last task of the plan says "done" and returns to the plan', async ({ page }) => {
    await setup(page);
    await toCamera(page);
    // jump to the last task, then shoot it
    await page.goto('/plan');
    const n = await page.getByRole('listitem').count();
    expect(n).toBeGreaterThan(1);
    await page.evaluate(() => {
      const s = JSON.parse(localStorage.getItem('wifeshot-setup') ?? '{}');
      s.state.taskIndex = 9;
      localStorage.setItem('wifeshot-setup', JSON.stringify(s));
    });
    await page.goto('/task');
    await expect(page.getByTestId('target-image')).toBeVisible({ timeout: 20_000 });
    await page.getByRole('button', { name: '開始拍攝' }).click();
    await expect(page.getByTestId('shutter')).toBeEnabled();
    await page.getByTestId('shutter').click();
    await page.getByRole('button', { name: '儲存' }).click();
    await page.getByRole('button', { name: '完成，回到拍攝計畫' }).click();
    await expect(page).toHaveURL(/\/plan$/);
  });
});

test.describe('pose diagnosis and same-origin model', () => {
  const MODEL_PATH = '**/models/pose_landmarker_lite.task';

  test('Settings diagnosis with no model: says the model is missing and does not pretend the engine ran', async ({ page }) => {
    await setup(page);
    await page.goto('/settings');
    await page.getByTestId('pose-diagnosis-run').click();
    const steps = page.getByTestId('pose-diagnosis-steps');
    await expect(steps).toBeVisible();
    await expect(steps.locator('[data-step="model"]')).toHaveAttribute('data-status', 'fail');
    await expect(steps.locator('[data-step="model"]')).toContainText('下載姿勢模型');
    await expect(steps.locator('[data-step="wasm"]')).toHaveAttribute('data-status', 'ok'); // the real MediaPipe .wasm is served by the build
    await expect(steps.locator('[data-step="engine"]')).toHaveAttribute('data-status', 'skipped');
  });

  test('a model served at the app\'s own address is used and kept on the device, without ever contacting Google', async ({ page }) => {
    await setup(page);
    const google: string[] = [];
    await page.route(OFFICIAL, (route) => { google.push(route.request().url()); return route.abort(); });
    await page.route(MODEL_PATH, (route) => route.fulfill({ status: 200, contentType: 'application/octet-stream', body: fakeModel() }));
    await page.goto('/settings');
    await page.getByTestId('pose-diagnosis-run').click();
    const steps = page.getByTestId('pose-diagnosis-steps');
    await expect(steps.locator('[data-step="model"]')).toHaveAttribute('data-status', 'ok');
    await expect(steps.locator('[data-step="model"]')).toContainText('從本站取得');
    // The real MediaPipe runtime now really tries to start with this (fake) model and says so: the failure is reported at the engine step.
    await expect(steps.locator('[data-step="engine"]')).toHaveAttribute('data-status', 'fail', { timeout: 30_000 });
    expect(await storedModelSize(page)).toBe(700_000);
    expect(google).toEqual([]);
  });

  test('the camera download button uses the app\'s own address before Google', async ({ page }) => {
    await setup(page);
    const google: string[] = [];
    await page.route(OFFICIAL, (route) => { google.push(route.request().url()); return route.abort(); });
    let own = 0;
    await page.route(MODEL_PATH, (route) => {
      own++;
      // first the page's own start-up check finds nothing; after the button, the app's address "serves" the file
      return own <= 1 ? route.fulfill({ status: 404, body: 'no' }) : route.fulfill({ status: 200, contentType: 'application/octet-stream', body: fakeModel() });
    });
    await toCamera(page);
    await page.getByRole('button', { name: /下載姿勢模型/ }).click();
    await expect.poll(() => storedModelSize(page)).toBe(700_000);
    expect(google).toEqual([]);
  });
});
