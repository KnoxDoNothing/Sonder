import { test, expect, type Page } from '@playwright/test';
import { SupabaseStub, stubAiProvider, type StubAiOptions } from './support/supabaseStub';

test.use({
  permissions: ['camera'],
  launchOptions: {
    ...(process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {}),
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  },
});

let stub: SupabaseStub;
let provider: ReturnType<typeof stubAiProvider>;

async function setup(page: Page, ai: StubAiOptions | null = {}, settings: Record<string, unknown> = {}) {
  stub = new SupabaseStub();
  provider = stubAiProvider(ai ?? {});
  stub.aiProvider = ai === null ? null : provider;
  await stub.install(page);
  await page.addInitScript((extra) => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.setItem('wifeshot-settings', JSON.stringify({ state: { introSeen: true, cameraPrimed: true, ...extra }, version: 0 }));
      sessionStorage.setItem('seeded', '1');
    }
  }, settings);
}

/** scene → style → plan → first task screen */
async function toTask(page: Page) {
  await page.goto('/scenes');
  await page.getByRole('button', { name: /咖啡廳/ }).click();
  await page.getByRole('button', { name: /韓系網美/ }).click();
  await page.getByRole('link', { name: '產生拍攝計畫' }).click();
  await page.getByRole('button', { name: '開始第一個任務' }).click();
  await expect(page).toHaveURL(/\/task$/);
}

async function readyTask(page: Page) {
  await toTask(page);
  await page.getByRole('button', { name: '允許並產生目標照片' }).click();
  await expect(page.getByTestId('target-image')).toBeVisible();
}

const decoded = (page: Page, testId: string) =>
  page.getByTestId(testId).evaluate((el) => (el as HTMLImageElement).complete && (el as HTMLImageElement).naturalWidth > 0);

test.describe('target photo on the task screen', () => {
  test('nothing is requested until the user allows it; allowing fetches ONE real image, sending only attribute codes', async ({ page }) => {
    await setup(page);
    await toTask(page);
    await expect(page.getByTestId('target-consent')).toBeVisible();
    await expect(page.getByRole('button', { name: '開始拍攝' })).toBeDisabled();
    await page.waitForTimeout(600);
    expect(stub.aiRequests).toEqual([]);
    expect(stub.signups).toBe(0);

    await page.getByRole('button', { name: '允許並產生目標照片' }).click();
    await expect(page.getByTestId('target-image')).toBeVisible();
    expect(await decoded(page, 'target-image')).toBe(true);
    await expect(page.getByTestId('target-source')).toContainText('AI 生成');
    await expect(page.getByRole('button', { name: '開始拍攝' })).toBeEnabled();

    const posts = stub.aiRequests.filter((r) => r.path === '/ai/target');
    expect(posts.length).toBeGreaterThanOrEqual(1);
    for (const r of posts) {
      expect(Object.keys(r.body as object)).toEqual(['attrs']); // no image, no free text
      expect(JSON.stringify(r.body)).not.toMatch(/data|base64/);
    }
    expect(provider.imageCalls).toBe(1);
    expect(stub.aiRequests.some((r) => r.path.includes('compare') || r.path.includes('environment'))).toBe(false);
  });

  test('the target photo can be enlarged and zoomed', async ({ page }) => {
    await setup(page);
    await readyTask(page);
    await page.getByRole('button', { name: '放大目標照片' }).click();
    const viewer = page.getByTestId('image-viewer');
    await expect(viewer).toBeVisible();
    await expect(page.getByTestId('viewer-image')).toHaveAttribute('data-scale', '1.00');
    await page.getByRole('button', { name: '放大', exact: true }).click();
    await expect(page.getByTestId('viewer-image')).toHaveAttribute('data-scale', '1.50');
    await page.getByRole('button', { name: '關閉放大檢視' }).click();
    await expect(viewer).toHaveCount(0);
  });

  test('a second visit reuses the device copy and does not generate again', async ({ page }) => {
    await setup(page);
    await readyTask(page);
    expect(provider.imageCalls).toBe(1);
    await page.reload();
    await expect(page.getByTestId('target-image')).toBeVisible();
    expect(provider.imageCalls).toBe(1);
  });

  test('different tasks ask for different target photos (no shared image)', async ({ page }) => {
    await setup(page);
    await readyTask(page);
    const firstSrc = await page.getByTestId('target-image').getAttribute('src');
    await page.getByRole('button', { name: '下一個任務' }).click();
    await expect.poll(() => provider.imageCalls).toBe(2);
    await expect(page.getByTestId('target-image')).toBeVisible();
    const bodies = stub.aiRequests.filter((r) => r.path === '/ai/target').map((r) => JSON.stringify(r.body));
    expect(new Set(bodies).size).toBeGreaterThanOrEqual(2); // a different pose/angle was requested
    expect(await page.getByTestId('target-image').getAttribute('src')).not.toBe(firstSrc);
  });

  test('when generation fails: an honest error, shooting stays blocked, retry works', async ({ page }) => {
    await setup(page, { failImage: true });
    await toTask(page);
    await page.getByRole('button', { name: '允許並產生目標照片' }).click();
    const failed = page.getByTestId('target-failed');
    await expect(failed).toBeVisible();
    await expect(failed).toContainText('沒有目標照片，就不能開始');
    await expect(page.getByRole('button', { name: '開始拍攝' })).toBeDisabled();
    await expect(page.getByTestId('target-image')).toHaveCount(0);

    // The server recovers; retry produces a real image. No fake image was shown in between.
    provider.imageCalls = 0;
    stub.aiProvider = stubAiProvider();
    stub.targetRows.clear();
    await failed.getByRole('button', { name: '重試' }).click();
    await expect(page.getByTestId('target-image')).toBeVisible();
    await expect(page.getByRole('button', { name: '開始拍攝' })).toBeEnabled();
  });

  test('server without an AI key says so and offers no fake picture', async ({ page }) => {
    await setup(page, null, { consentTargetGeneration: true });
    await toTask(page);
    await expect(page.getByTestId('target-failed')).toContainText('還沒有連上 AI 服務');
    await expect(page.getByTestId('target-image')).toHaveCount(0);
    await expect(page.getByRole('button', { name: '開始拍攝' })).toBeDisabled();
  });

  test('a picture that fails to load is reported, and shooting stays blocked', async ({ page }) => {
    await setup(page);
    await page.route('**/storage/v1/object/public/targets/**', (r) => r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'image/jpeg', body: 'x'.repeat(5000) }));
    await toTask(page);
    await page.getByRole('button', { name: '允許並產生目標照片' }).click();
    await expect(page.getByTestId('target-failed')).toContainText('取得的圖片不能用');
    await expect(page.getByRole('button', { name: '開始拍攝' })).toBeDisabled();
  });
});

test.describe('camera with the target photo', () => {
  async function toCamera(page: Page) {
    await readyTask(page);
    await page.getByRole('button', { name: '開始拍攝' }).click();
    await expect(page).toHaveURL(/\/camera$/);
    await expect(page.getByTestId('shutter')).toBeEnabled();
  }

  test('target, live camera and suggestions are on screen together; the four layouts all work', async ({ page }) => {
    await setup(page);
    await toCamera(page);
    await expect(page.getByTestId('camera-gate')).toHaveCount(0);

    // default on iPhone: floating window over the live picture
    await expect(page.getByTestId('reference-float')).toBeVisible();
    await expect(page.getByTestId('camera-video')).toBeVisible();

    await page.getByTestId('reference-mode-top-bottom').click();
    const img = page.getByTestId('reference-image');
    await expect(img).toBeVisible();
    const [a, v] = await Promise.all([img.boundingBox(), page.getByTestId('camera-video').boundingBox()]);
    expect(a!.y + a!.height).toBeLessThanOrEqual(v!.y + 1); // target is ABOVE the live picture, not on top of it
    expect(await decoded(page, 'reference-image')).toBe(true);

    await page.getByTestId('reference-mode-side-by-side').click();
    const [a2, v2] = await Promise.all([page.getByTestId('reference-image').boundingBox(), page.getByTestId('camera-video').boundingBox()]);
    expect(a2!.x + a2!.width).toBeLessThanOrEqual(v2!.x + 1); // target is LEFT of the live picture

    await page.getByTestId('reference-mode-overlay').click();
    await expect(page.getByTestId('reference-overlay')).toBeVisible();
    const slider = page.getByTestId('overlay-opacity');
    await slider.fill('70');
    await expect.poll(() => page.getByTestId('reference-overlay').evaluate((el) => Number(getComputedStyle(el).opacity))).toBeCloseTo(0.7, 1);
    await slider.fill('30');
    await expect.poll(() => page.getByTestId('reference-overlay').evaluate((el) => Number(getComputedStyle(el).opacity))).toBeCloseTo(0.3, 1);

    await page.getByTestId('reference-mode-float').click();
    await expect(page.getByTestId('reference-float')).toBeVisible();
    await expect(page.getByTestId('reference-overlay')).toHaveCount(0);
    // the chosen layout is remembered
    await page.getByTestId('reference-mode-top-bottom').click();
    await page.reload();
    await expect(page.getByTestId('reference-mode-top-bottom')).toHaveAttribute('aria-pressed', 'true');
  });

  test('the target in the camera can be enlarged', async ({ page }) => {
    await setup(page);
    await toCamera(page);
    await page.getByTestId('reference-float').click();
    await expect(page.getByTestId('image-viewer')).toBeVisible();
    await page.getByRole('button', { name: '關閉放大檢視' }).click();
    await expect(page.getByTestId('image-viewer')).toHaveCount(0);
  });

  test('without a pose model the live check says so instead of inventing commands', async ({ page }) => {
    await setup(page);
    await toCamera(page);
    await expect(page.getByTestId('live-commands')).toContainText(/尚未安裝姿勢模型|無法執行姿勢檢查|載入裝置端檢查/);
    await expect(page.getByTestId('live-commands').locator('li, ol > *')).toHaveCount(0);
  });

  test('AI deep check: cancel sends nothing; confirm sends exactly one request with the two shown images', async ({ page }) => {
    await setup(page);
    await toCamera(page);
    const beforeCalls = () => stub.aiRequests.filter((r) => r.path === '/ai/compare').length;
    expect(beforeCalls()).toBe(0);

    await page.getByTestId('ai-deep-check').click();
    const dlg = page.getByRole('dialog', { name: '送出這兩張圖給 AI 分析？' });
    await expect(dlg).toBeVisible();
    await expect(dlg.getByAltText('將送出的目標照片')).toBeVisible();
    await expect(dlg.getByAltText('將送出的現場畫面')).toBeVisible();
    await dlg.getByRole('button', { name: '取消，不送出' }).click();
    await expect(dlg).toHaveCount(0);
    await page.waitForTimeout(500);
    expect(beforeCalls()).toBe(0);
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('wifeshot-settings')!).state.consentAiUpload ?? false)).toBe(false);

    await page.getByTestId('ai-deep-check').click();
    await page.getByRole('button', { name: '同意並送出這一次' }).click();
    await expect(page.getByTestId('ai-result')).toBeVisible();
    await expect(page.getByTestId('ai-result')).toContainText('老婆往左半步');
    expect(beforeCalls()).toBe(1);
    const body = stub.aiRequests.find((r) => r.path === '/ai/compare')!.body as { mode: string; target: unknown; actual: unknown; context: Record<string, unknown> };
    expect(body.mode).toBe('live');
    expect(body.target).toBeTruthy();
    expect(body.actual).toBeTruthy();
    expect(provider.visionCalls.at(-1)).toEqual({ schemaName: 'live_compare', images: 2 });
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('wifeshot-settings')!).state.consentAiUpload)).toBe(true);

    // no continuous upload: nothing more arrives while the camera keeps running
    await page.waitForTimeout(1500);
    expect(beforeCalls()).toBe(1);

    // every later check asks again
    await page.getByRole('button', { name: '關閉 AI 建議' }).click();
    await page.getByTestId('ai-deep-check').click();
    await expect(page.getByRole('dialog', { name: '送出這兩張圖給 AI 分析？' })).toBeVisible();
    expect(beforeCalls()).toBe(1);
  });

  test('demo-mode server: the answer is labelled as a sample', async ({ page }) => {
    await setup(page, { name: 'mock' });
    await toCamera(page);
    await page.getByTestId('ai-deep-check').click();
    await page.getByRole('button', { name: '同意並送出這一次' }).click();
    await expect(page.getByTestId('ai-result')).toBeVisible();
    await expect(page.getByTestId('mock-banner')).toBeVisible();
  });

  test('after the shot: compare with the target, get a verdict, reach AI Beauty Studio', async ({ page }) => {
    await setup(page);
    await toCamera(page);
    await page.getByTestId('shutter').click();
    await expect(page).toHaveURL(/\/preview$/);
    const section = page.getByTestId('compare-section');
    await expect(section).toBeVisible();
    await expect(page.getByTestId('compare-target')).toBeVisible();
    await expect(page.getByTestId('compare-actual')).toBeVisible();
    expect(stub.aiRequests.filter((r) => r.path === '/ai/compare')).toHaveLength(0);

    await page.getByRole('button', { name: 'AI 比較這張照片' }).click();
    await page.getByRole('button', { name: '同意並送出這一次' }).click();
    await expect(page.getByTestId('verdict-card')).toBeVisible();
    await expect(page.getByTestId('verdict')).toHaveText('修一下會更好');
    await expect(page.getByTestId('retouch-suggestions')).toContainText('臉部略暗');
    await expect(page.getByTestId('mock-banner')).toHaveCount(0);
    const compareReqs = stub.aiRequests.filter((r) => r.path === '/ai/compare');
    expect(compareReqs).toHaveLength(1);
    expect((compareReqs[0].body as { mode: string }).mode).toBe('result');

    await page.getByRole('button', { name: '前往 AI Beauty Studio' }).click();
    await expect(page).toHaveURL(/\/beauty$/);
    await expect(page.getByTestId('beauty-pending')).toContainText('還沒完成');
    await expect(page.getByTestId('beauty-suggestions')).toContainText('臉部略暗');
  });

  test('the photo can still be saved after comparing', async ({ page }) => {
    await setup(page);
    await toCamera(page);
    await page.getByTestId('shutter').click();
    await page.getByRole('button', { name: 'AI 比較這張照片' }).click();
    await page.getByRole('button', { name: '同意並送出這一次' }).click();
    await expect(page.getByTestId('verdict-card')).toBeVisible();
    await page.getByRole('button', { name: '儲存' }).click();
    await expect(page.getByText(/已存在這支手機裡/)).toBeVisible();
    await expect(page.getByTestId('compare-actual')).toBeVisible();
  });
});

test('a guest who never agrees makes no AI or sign-up request through the whole task flow', async ({ page }) => {
  await setup(page);
  await toTask(page);
  await page.getByRole('link', { name: '看逐步指導' }).click();
  await page.getByRole('link', { name: '開啟相機拍這張' }).click();
  await page.getByRole('button', { name: '自由拍攝（不對照目標）' }).click();
  await expect(page.getByTestId('shutter')).toBeEnabled();
  await page.getByTestId('shutter').click();
  await expect(page).toHaveURL(/\/preview$/);
  await page.goto('/beauty');
  await page.waitForTimeout(500);
  expect(stub.aiRequests).toEqual([]);
  expect(stub.requests).toEqual([]);
  expect(stub.signups).toBe(0);
});
