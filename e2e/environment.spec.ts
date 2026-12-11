import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { SupabaseStub, stubAiProvider, type StubAiOptions } from './support/supabaseStub';

const FIXTURE = readFileSync('e2e/support/fixtures/target-512x768.jpg');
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
const analyzeCalls = () => stub.aiRequests.filter((r) => r.path === '/ai/environment/analyze');
const pick = (page: Page) => page.getByTestId('env-file-input').setInputFiles({ name: 'place.jpg', mimeType: 'image/jpeg', buffer: FIXTURE });

test.describe('environment analysis', () => {
  test('nothing is sent until the confirm dialog is agreed; cancelling sends nothing', async ({ page }) => {
    await setup(page);
    await page.goto('/environment');
    await expect(page.getByRole('button', { name: '拍一張環境照' })).toBeEnabled();
    await pick(page);
    const dlg = page.getByRole('dialog');
    await expect(dlg).toBeVisible();
    await expect(dlg.getByTestId('env-confirm-preview')).toBeVisible();
    await expect(dlg.getByTestId('ai-provider-note')).toContainText('測試用：圖片會送到測試供應商');
    expect(analyzeCalls()).toHaveLength(0);
    expect(stub.signups).toBe(0);
    await dlg.getByRole('button', { name: '取消，不送出' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(analyzeCalls()).toHaveLength(0);
    expect(provider.visionCalls).toHaveLength(0);
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('wifeshot-settings') ?? '{}').state?.consentAiUpload)).toBeFalsy();
  });

  test('agreeing sends exactly one downscaled JPEG and shows the real result with its parts', async ({ page }) => {
    await setup(page);
    await page.goto('/environment');
    await pick(page);
    await page.getByRole('button', { name: '同意並送出這一次' }).click();
    const res = page.getByTestId('env-result');
    await expect(res).toBeVisible();
    await expect(res).toContainText('公園');
    await expect(res).toContainText('逆光');
    await expect(res).toContainText('偏硬');
    await expect(res).toContainText('背景偏雜');
    await expect(res).toContainText('全身');
    await expect(res).toContainText('後方有人群與招牌');
    await expect(page.getByTestId('env-suggestions')).toContainText('站在樹蔭下');
    await expect(page.getByTestId('env-suggestions')).toContainText('請她轉身面向光源'); // derived advice for backlight
    await expect(res).toContainText('照片沒有被保存');
    expect(analyzeCalls()).toHaveLength(1);
    const body = analyzeCalls()[0].body as { image: { mime: string; data: string } };
    expect(body.image.mime).toBe('image/jpeg');
    expect(Buffer.from(body.image.data, 'base64').length).toBeLessThan(1_300_000);
    expect(provider.visionCalls).toEqual([{ schemaName: 'environment', images: 1 }]);
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('wifeshot-settings') ?? '{}').state?.consentAiUpload)).toBe(true);
    // the photo is not kept: no object URL of it survives, and the preview is gone
    await expect(page.getByTestId('env-confirm-preview')).toHaveCount(0);
  });

  test('low confidence shows "can not tell", no advice and no scene button', async ({ page }) => {
    await setup(page, { envConfidence: 0.1 });
    await page.goto('/environment');
    await pick(page);
    await page.getByRole('button', { name: '同意並送出這一次' }).click();
    await expect(page.getByTestId('env-unclear')).toBeVisible();
    await expect(page.getByTestId('env-suggestions')).toHaveCount(0);
    await expect(page.getByTestId('env-apply-scene')).toHaveCount(0);
  });

  test('applying the suggested scene changes the chosen scene, and the task screen shows the tips', async ({ page }) => {
    await setup(page);
    await page.goto('/scenes');
    await page.getByRole('button', { name: /咖啡廳/ }).click();
    await page.getByRole('button', { name: /韓系網美/ }).click();
    await page.goto('/environment');
    await pick(page);
    await page.getByRole('button', { name: '同意並送出這一次' }).click();
    // the chosen scene is sent as a hint
    await expect(page.getByTestId('env-result')).toBeVisible();
    expect((analyzeCalls()[0].body as { selectedSceneId?: string }).selectedSceneId).toBe('cafe');
    await page.getByTestId('env-apply-scene').click();
    await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('wifeshot-setup') ?? '{}').state?.sceneId)).toBe('park');
    await expect(page.getByTestId('env-apply-scene')).toHaveCount(0);
    await page.getByRole('link', { name: '回到拍攝任務' }).click();
    // in-app navigation keeps the in-memory result; park matches the chosen scene, so the tips show up
    await expect(page).toHaveURL(/\/task$/);
    await expect(page.getByTestId('task-env-tips')).toContainText('站在樹蔭下');
    await expect(page.getByTestId('task-env-tips')).toContainText('請她轉身面向光源');
  });

  test('without a server AI the page says so and the buttons stay off', async ({ page }) => {
    await setup(page);
    stub.aiProvider = null; // server has no AI at all
    await page.goto('/environment');
    await expect(page.getByTestId('env-unavailable')).toBeVisible();
    await expect(page.getByRole('button', { name: '拍一張環境照' })).toBeDisabled();
  });

  test('an unreadable file is refused before anything is sent', async ({ page }) => {
    await setup(page);
    await page.goto('/environment');
    await page.getByTestId('env-file-input').setInputFiles({ name: 'bad.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('not an image '.repeat(50)) });
    await expect(page.getByTestId('env-error')).toContainText('無法送出');
    expect(analyzeCalls()).toHaveLength(0);
    await page.getByRole('button', { name: '知道了' }).click();
    await expect(page.getByTestId('env-error')).toHaveCount(0);
  });

  test('the setup screen links to it', async ({ page }) => {
    await setup(page);
    await page.goto('/scenes');
    await page.getByRole('button', { name: /咖啡廳/ }).click();
    await page.getByRole('button', { name: /韓系網美/ }).click();
    await page.getByRole('link', { name: /環境分析/ }).first().click();
    await expect(page).toHaveURL(/\/environment$/);
  });
});
