import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { SupabaseStub, stubAiProvider, type StubAiOptions } from './support/supabaseStub';

test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

const FIXTURE = readFileSync('e2e/support/fixtures/target-512x768.jpg');
const PNG_1X1 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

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

async function toPlan(page: Page) {
  await page.goto('/scenes');
  await page.getByRole('button', { name: /咖啡廳/ }).click();
  await page.getByRole('button', { name: /韓系網美/ }).click();
  await page.getByRole('link', { name: '產生拍攝計畫' }).click();
}
async function toTargets(page: Page) {
  await toPlan(page);
  await page.getByRole('link', { name: /管理範例照片/ }).click();
  await expect(page).toHaveURL(/\/targets$/);
  await expect(page.getByTestId('target-row').first()).toBeVisible();
  // the device-only lookup has finished once no row says "查看中"
  await expect(page.getByTestId('row-status').filter({ hasText: '查看中' })).toHaveCount(0);
}
const rows = (page: Page) => page.getByTestId('target-row');
const readyCount = (page: Page) => page.locator('[data-testid="target-row"][data-status="ready"]').count();

test.describe('sample photos page', () => {
  test('opening the page only looks on this device: no identity, no generation, only the public status check', async ({ page }) => {
    await setup(page);
    await toTargets(page);
    expect(await rows(page).count()).toBe(10);
    expect(await readyCount(page)).toBe(0);
    await expect(page.getByTestId('provider-line')).toContainText('Cloudflare');
    await expect(page.getByTestId('provider-line')).toContainText('測試用：只送出姿勢代號');
    await expect(page.getByTestId('batch-consent')).toBeVisible();
    await expect(page.getByTestId('batch-start')).toBeDisabled();
    expect(stub.aiRequests.map((r) => r.path)).toEqual(['/ai/status']);
    expect(stub.signups).toBe(0);
    expect(provider.imageCalls).toBe(0);
  });

  test('even when generation is already allowed, merely opening the page generates nothing', async ({ page }) => {
    await setup(page, {}, { consentTargetGeneration: true });
    await toTargets(page);
    await page.waitForTimeout(800);
    expect(provider.imageCalls).toBe(0);
    expect(stub.aiRequests.filter((r) => r.path === '/ai/target')).toEqual([]);
    expect(await readyCount(page)).toBe(0);
    await expect(page.getByTestId('batch-start')).toBeEnabled();
  });

  test('after allowing, "generate the missing ones" fills every task with a real picture, one request each', async ({ page }) => {
    test.setTimeout(120_000);
    await setup(page);
    await toTargets(page);
    await page.getByRole('button', { name: '允許', exact: true }).click();
    const start = page.getByTestId('batch-start');
    await expect(start).toBeEnabled();
    await expect(start).toContainText('產生缺少的 10 張');
    await start.click();
    await expect(page.getByTestId('batch-progress')).toBeVisible();
    await expect(page.getByTestId('batch-summary')).toBeVisible({ timeout: 90_000 });
    await expect(page.getByTestId('batch-summary')).toContainText('已產生 10 張');
    expect(await readyCount(page)).toBe(10);
    await expect(page.getByTestId('batch-start')).toContainText('全部任務都有範例照片了');
    await expect(page.getByTestId('batch-start')).toBeDisabled();
    // every row shows a decoded picture
    const imgs = page.getByTestId('row-image');
    expect(await imgs.count()).toBe(10);
    for (let i = 0; i < 10; i++) expect(await imgs.nth(i).evaluate((el) => (el as HTMLImageElement).complete && (el as HTMLImageElement).naturalWidth > 0)).toBe(true);
    const posts = stub.aiRequests.filter((r) => r.path === '/ai/target');
    expect(posts).toHaveLength(10);
    for (const r of posts) expect(Object.keys(r.body as object)).toEqual(['attrs']);
  });

  test('a used-up free allowance stops the batch with an honest message and keeps what was made', async ({ page }) => {
    test.setTimeout(120_000);
    await setup(page, { quotaAfter: 2 });
    await toTargets(page);
    await page.getByRole('button', { name: '允許', exact: true }).click();
    await page.getByTestId('batch-start').click();
    const summary = page.getByTestId('batch-summary');
    await expect(summary).toBeVisible({ timeout: 90_000 });
    await expect(summary).toContainText('額度用完了');
    await expect(summary).toContainText('已產生 2 張');
    expect(await readyCount(page)).toBe(2);
    await expect(page.getByTestId('batch-start')).toContainText('產生缺少的 8 張'); // can be run again tomorrow
    expect(stub.aiRequests.filter((r) => r.path === '/ai/target').length).toBe(3); // stopped at the first quota error
  });

  test('a single task can be generated on its own, and cancelling a batch stops it', async ({ page }) => {
    test.setTimeout(90_000);
    await setup(page, { imageDelayMs: 600 }, { consentTargetGeneration: true });
    await toTargets(page);
    await rows(page).nth(1).getByRole('button', { name: 'AI 產生' }).click();
    await expect(rows(page).nth(1)).toHaveAttribute('data-status', 'ready', { timeout: 15_000 });
    expect(await readyCount(page)).toBe(1);
    expect(provider.imageCalls).toBe(1);

    await page.getByTestId('batch-start').click();
    await expect(page.getByTestId('batch-progress')).toBeVisible();
    await page.getByRole('button', { name: '取消' }).click();
    await expect(page.getByTestId('batch-summary')).toContainText('已取消', { timeout: 15_000 });
    expect(provider.imageCalls).toBeLessThan(10);
  });

  test('without a server image source the page says so, AI buttons stay off, and import still works', async ({ page }) => {
    await setup(page, null, { consentTargetGeneration: true });
    await toTargets(page);
    await expect(page.getByTestId('provider-line')).toContainText('沒有設定圖片來源');
    await expect(page.getByTestId('batch-start')).toBeDisabled();
    await expect(rows(page).first().getByRole('button', { name: 'AI 產生' })).toBeDisabled();
    await rows(page).first().getByTestId('import-input').setInputFiles({ name: 'mine.jpg', mimeType: 'image/jpeg', buffer: FIXTURE });
    await expect(rows(page).first()).toHaveAttribute('data-status', 'ready');
  });

  test('copy prompt: the text is built from the pose codes, links open Gemini and ChatGPT, and it really copies', async ({ page }) => {
    await setup(page);
    await toTargets(page);
    await rows(page).first().getByRole('button', { name: '複製提示詞' }).click();
    const dlg = page.getByRole('dialog');
    await expect(dlg).toBeVisible();
    const text = await dlg.getByTestId('prompt-text').inputValue();
    expect(text).toContain('One adult woman');
    expect(text).toContain('cafe');
    expect(text).toContain('Portrait orientation');
    await expect(dlg.getByRole('link', { name: 'Gemini' })).toHaveAttribute('href', 'https://gemini.google.com/app');
    await expect(dlg.getByRole('link', { name: 'ChatGPT' })).toHaveAttribute('href', 'https://chatgpt.com/');
    for (const l of await dlg.getByRole('link').all()) expect(await l.getAttribute('rel')).toContain('noopener');
    await dlg.getByRole('button', { name: '複製提示詞' }).click();
    await expect(dlg.getByRole('button', { name: '已複製 ✓' })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(text);
    // different tasks have different prompts
    await dlg.getByRole('button', { name: '關閉' }).click();
    await rows(page).nth(3).getByRole('button', { name: '複製提示詞' }).click();
    expect(await page.getByRole('dialog').getByTestId('prompt-text').inputValue()).not.toBe(text);
    expect(stub.aiRequests.filter((r) => r.path !== '/ai/status')).toEqual([]); // copying sends nothing
  });

  test('importing your own photo: it becomes THE target for that task, stays on the device, survives a reload and can be removed', async ({ page }) => {
    await setup(page); // note: generation is NOT allowed here
    await toTargets(page);
    const first = rows(page).first();
    await first.getByTestId('import-input').setInputFiles({ name: 'mine.jpg', mimeType: 'image/jpeg', buffer: FIXTURE });
    await expect(first).toHaveAttribute('data-status', 'ready');
    await expect(first).toHaveAttribute('data-source', 'user-imported');
    await expect(first.getByTestId('row-status')).toContainText('你自己匯入的照片');
    expect(await first.getByTestId('row-image').evaluate((el) => (el as HTMLImageElement).naturalWidth > 0)).toBe(true);
    expect(await readyCount(page)).toBe(1);
    expect(stub.aiRequests.filter((r) => r.path !== '/ai/status')).toEqual([]); // nothing uploaded, nothing generated

    // on the task screen it is the target, and shooting is allowed without any AI consent
    await page.goto('/task');
    await expect(page.getByTestId('target-source')).toContainText('你自己匯入的照片');
    await expect(page.getByRole('button', { name: '開始拍攝' })).toBeEnabled();

    // survives a reload
    await page.goto('/targets');
    await expect(rows(page).first()).toHaveAttribute('data-source', 'user-imported');
    // a different task did not get it
    await expect(rows(page).nth(1)).toHaveAttribute('data-status', 'missing');

    // replace / remove
    await rows(page).first().getByRole('button', { name: '移除匯入的照片' }).click();
    await expect(rows(page).first()).toHaveAttribute('data-status', 'missing');
    await page.goto('/task');
    await expect(page.getByRole('button', { name: '開始拍攝' })).toBeDisabled();
  });

  test('a bad file is refused with the reason, and nothing is stored', async ({ page }) => {
    await setup(page);
    await toTargets(page);
    const first = rows(page).first();
    const input = first.getByTestId('import-input');
    await input.setInputFiles({ name: 'a.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') });
    await expect(first.getByTestId('import-problem')).toContainText('只能匯入 JPEG、PNG 或 WebP');
    await input.setInputFiles({ name: 'tiny.png', mimeType: 'image/png', buffer: PNG_1X1 });
    await expect(first.getByTestId('import-problem')).toContainText('圖片太小');
    await input.setInputFiles({ name: 'broken.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('not really a jpeg '.repeat(100)) });
    await expect(first.getByTestId('import-problem')).toContainText('不是可以顯示的圖片');
    await expect(first).toHaveAttribute('data-status', 'missing');
    // a good file afterwards clears the message
    await input.setInputFiles({ name: 'ok.jpg', mimeType: 'image/jpeg', buffer: FIXTURE });
    await expect(first).toHaveAttribute('data-status', 'ready');
    await expect(first.getByTestId('import-problem')).toHaveCount(0);
  });

  test('a picture in a row can be enlarged', async ({ page }) => {
    await setup(page, {}, { consentTargetGeneration: true });
    await toTargets(page);
    await rows(page).first().getByRole('button', { name: 'AI 產生' }).click();
    await expect(rows(page).first()).toHaveAttribute('data-status', 'ready', { timeout: 15_000 });
    await rows(page).first().getByRole('button', { name: /放大「.*」的範例照片/ }).click();
    await expect(page.getByTestId('image-viewer')).toBeVisible();
    await page.getByRole('button', { name: '關閉放大檢視' }).click();
    await expect(page.getByTestId('image-viewer')).toHaveCount(0);
  });

  test('reachable from the plan and from the task screen; without a chosen scene it goes to scene selection', async ({ page }) => {
    await setup(page);
    await page.goto('/targets');
    await expect(page).toHaveURL(/\/scenes$/);
    await toPlan(page);
    await page.getByRole('button', { name: '開始第一個任務' }).click();
    await page.getByTestId('to-targets').click();
    await expect(page).toHaveURL(/\/targets$/);
  });

  test('a generation failure on the task screen offers the "import your own" route', async ({ page }) => {
    await setup(page, { failImage: true });
    await toPlan(page);
    await page.getByRole('button', { name: '開始第一個任務' }).click();
    await page.getByRole('button', { name: '允許並產生目標照片' }).click();
    await expect(page.getByTestId('target-failed')).toBeVisible();
    await page.getByTestId('target-failed').getByRole('link', { name: /改用自己的照片/ }).click();
    await expect(page).toHaveURL(/\/targets$/);
  });

  test('Settings counts the imported photos and can delete them; "clear all local data" removes them too', async ({ page }) => {
    await setup(page);
    await toTargets(page);
    await rows(page).nth(0).getByTestId('import-input').setInputFiles({ name: 'a.jpg', mimeType: 'image/jpeg', buffer: FIXTURE });
    await expect(rows(page).nth(0)).toHaveAttribute('data-status', 'ready');
    await rows(page).nth(1).getByTestId('import-input').setInputFiles({ name: 'b.jpg', mimeType: 'image/jpeg', buffer: FIXTURE });
    await expect(rows(page).nth(1)).toHaveAttribute('data-status', 'ready');
    page.on('dialog', (d) => void d.accept());
    await page.goto('/settings');
    await expect(page.getByTestId('imported-count')).toHaveText('2 張');
    await page.getByRole('button', { name: '刪除我匯入的範例照片' }).click();
    await expect(page.getByTestId('imported-count')).toHaveText('0 張');
    // back on the page nothing is left
    await toPlan(page);
    await page.getByRole('link', { name: /管理範例照片/ }).click();
    await expect(page.getByTestId('row-status').filter({ hasText: '查看中' })).toHaveCount(0);
    expect(await readyCount(page)).toBe(0);
    // again, but via "clear everything"
    await rows(page).nth(0).getByTestId('import-input').setInputFiles({ name: 'a.jpg', mimeType: 'image/jpeg', buffer: FIXTURE });
    await expect(rows(page).nth(0)).toHaveAttribute('data-status', 'ready');
    await page.goto('/settings');
    await expect(page.getByTestId('imported-count')).toHaveText('1 張');
    await page.getByRole('button', { name: '清除所有本機資料' }).click();
    await expect(page.getByTestId('imported-count')).toHaveText('0 張');
  });
});
