import { test, expect } from '@playwright/test';

const ROUTES = ['/', '/guide', '/scenes', '/styles', '/environment', '/task', '/targets', '/beauty', '/camera', '/composition', '/preview', '/gallery', '/analysis', '/compare', '/share', '/profile', '/settings', '/privacy'];

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('wifeshot-settings', JSON.stringify({ state: { introSeen: true, consentAiUpload: false, consentCloudBackup: false }, version: 0 })));
});

test('first launch shows intro without asking for an account', async ({ page, context }) => {
  await context.clearCookies();
  await page.addInitScript(() => localStorage.removeItem('wifeshot-settings'));
  await page.goto('/');
  await expect(page.getByRole('dialog', { name: '歡迎使用 WifeShot' })).toBeVisible();
  // No account UI: no inputs and no sign-in/sign-up controls.
  await expect(page.getByRole('textbox')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /登入|註冊|Sign/ })).toHaveCount(0);
  await expect(page.getByRole('link', { name: /登入|註冊|Sign/ })).toHaveCount(0);
  await page.getByRole('button', { name: '開始使用' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('guest flow: scene → style → setup → plan → coach steps', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: '開始 AI 智慧拍照' }).click();
  await page.getByRole('button', { name: /咖啡廳/ }).click();
  await page.getByRole('button', { name: /韓系網美/ }).click();
  await expect(page.getByText('確認拍攝設定')).toBeVisible();
  await page.getByRole('link', { name: '產生拍攝計畫' }).click();
  await expect(page.getByRole('heading', { name: '咖啡廳・韓系網美' })).toBeVisible();
  await expect(page.locator('ul li button')).toHaveCount(10);
  await page.getByRole('button', { name: '開始第一個任務' }).click();
  // The task screen comes first. A guest has not allowed target-photo generation and the library is empty,
  // so shooting is blocked here and nothing was requested from any server.
  await expect(page).toHaveURL(/\/task$/);
  await expect(page.getByTestId('target-consent')).toBeVisible();
  await expect(page.getByRole('button', { name: '開始拍攝' })).toBeDisabled();
  await expect(page.getByTestId('start-blocked')).toBeVisible();
  await page.getByRole('link', { name: '看逐步指導' }).click();
  await expect(page.getByText('第 1 步，共')).toBeVisible();
  const total = Number((await page.getByText(/第 1 步，共 \d+ 步/).textContent())!.match(/共 (\d+)/)![1]);
  for (let i = 0; i < total - 1; i++) await page.getByRole('button', { name: '好了，下一步' }).click();
  await expect(page.getByRole('button', { name: /指導完成，下一個任務/ })).toBeVisible();
  await page.getByRole('button', { name: /指導完成，下一個任務/ }).click();
  await expect(page.getByText('第 1 步，共')).toBeVisible();
});

test('primary buttons have readable label colour (regression: unlayered CSS overrode utilities)', async ({ page }) => {
  await page.goto('/scenes');
  await page.getByRole('button', { name: /咖啡廳/ }).click();
  await page.getByRole('button', { name: /韓系網美/ }).click();
  await page.getByRole('link', { name: '產生拍攝計畫' }).click();
  await page.getByRole('button', { name: '開始第一個任務' }).click();
  await page.getByRole('link', { name: '看逐步指導' }).click();
  const btn = page.getByRole('button', { name: '好了，下一步' });
  await expect(btn).toBeVisible();
  const { color, bg } = await btn.evaluate((el) => ({ color: getComputedStyle(el).color, bg: getComputedStyle(el).backgroundColor }));
  expect(color).not.toBe(bg);
  expect(color).toBe('rgb(250, 245, 236)');
});

test('pose library filters and opens details', async ({ page }) => {
  await page.goto('/guide');
  await expect(page.getByText(/6\d 種姿勢/)).toBeVisible();
  await page.getByRole('button', { name: '回眸', exact: true }).click();
  await expect(page.getByText('7 種姿勢')).toBeVisible();
  await page.getByRole('button', { name: /經典回眸/ }).click();
  await expect(page.getByRole('dialog', { name: '經典回眸' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('every page renders, and the pages that are not built yet say so', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  for (const r of ROUTES) {
    await page.goto(r);
    await expect(page.locator('main')).not.toBeEmpty();
  }
  for (const r of ['/composition', '/analysis', '/compare']) {
    await page.goto(r);
    await expect(page.getByText('這個功能還沒完成')).toBeVisible();
  }
  expect(errors).toEqual([]);
});

test('profile preferences persist across reload', async ({ page }) => {
  await page.goto('/profile');
  await page.getByPlaceholder('例如：寶貝').fill('小花');
  await page.getByRole('button', { name: '日系清新' }).click();
  await page.reload();
  await expect(page.getByPlaceholder('例如：寶貝')).toHaveValue('小花');
  await expect(page.getByRole('button', { name: '日系清新' })).toHaveAttribute('aria-pressed', 'true');
});

test('plan redirects to scene selection when nothing is chosen', async ({ page }) => {
  await page.goto('/plan');
  await expect(page).toHaveURL(/\/scenes$/);
});

test('manifest and service worker are served', async ({ page, request }) => {
  const res = await request.get('/manifest.webmanifest');
  expect(res.ok()).toBe(true);
  const m = await res.json();
  expect(m.display).toBe('standalone');
  expect(m.lang).toBe('zh-Hant');
  await page.goto('/');
  expect((await request.get('/sw.js')).ok()).toBe(true);
});
