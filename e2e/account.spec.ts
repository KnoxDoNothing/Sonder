import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { SupabaseStub, stubAiProvider } from './support/supabaseStub';

const FIXTURE = readFileSync('e2e/support/fixtures/target-512x768.jpg');
let stub: SupabaseStub;

async function setup(page: Page) {
  stub = new SupabaseStub();
  stub.aiProvider = stubAiProvider({});
  await stub.install(page);
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.setItem('wifeshot-settings', JSON.stringify({ state: { introSeen: true, cameraPrimed: true }, version: 0 }));
      sessionStorage.setItem('seeded', '1');
    }
  });
}
/** Makes the app create its anonymous cloud identity the ordinary way: one confirmed environment analysis. */
async function becomeAnonymous(page: Page) {
  await page.goto('/environment');
  await page.getByTestId('env-file-input').setInputFiles({ name: 'p.jpg', mimeType: 'image/jpeg', buffer: FIXTURE });
  await page.getByRole('button', { name: '同意並送出這一次' }).click();
  await expect(page.getByTestId('env-result').or(page.getByTestId('env-error'))).toBeVisible();
}
const who = (page: Page) => page.getByTestId('account-who');
const signInViaDialog = async (page: Page) => {
  await page.getByTestId('google-sign-in').click();
  await page.getByRole('dialog').getByRole('button', { name: '前往 Google' }).click();
};
const storedUserId = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('wifeshot-auth') ?? 'null')?.user?.id ?? null);

test.describe('Google sign-in', () => {
  test('a guest sees the account box without any request to the cloud', async ({ page }) => {
    await setup(page);
    await page.goto('/privacy');
    await expect(who(page)).toContainText('訪客');
    await expect(page.getByTestId('google-sign-in')).toBeEnabled();
    await page.waitForTimeout(400);
    expect(stub.requests).toEqual([]);
    expect(stub.signups).toBe(0);
  });

  test('the dialog says what happens, including that it does NOT give Gemini/ChatGPT allowance; cancelling leaves the page', async ({ page }) => {
    await setup(page);
    await page.goto('/privacy');
    await expect(page.getByTestId('account-section')).toContainText('不會取得你在 Gemini 或 ChatGPT 的免費額度');
    await page.getByTestId('google-sign-in').click();
    const dlg = page.getByRole('dialog');
    await expect(dlg).toContainText('不會取得 Gemini 或 ChatGPT 的額度');
    await dlg.getByRole('button', { name: '取消' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(stub.requests).toEqual([]);
    await expect(page).toHaveURL(/\/privacy$/);
  });

  test('a guest signs in: goes to Google, comes back, shows the email, and the code is gone from the address bar', async ({ page }) => {
    await setup(page);
    await page.goto('/privacy');
    await signInViaDialog(page);
    await expect(who(page)).toContainText('Google：tester@example.com');
    await expect(page.getByTestId('account-notice')).toContainText('已用 Google 登入');
    await expect(page).toHaveURL(/\/privacy$/);
    expect(stub.signups).toBe(0); // no anonymous identity was needed on the way
    await expect(page.getByTestId('google-sign-in')).toHaveCount(0);
    // a reload keeps the account and does not try to exchange anything again
    await page.reload();
    await expect(who(page)).toContainText('Google：tester@example.com');
    await expect(page.getByTestId('account-notice')).toHaveCount(0);
  });

  test('an anonymous identity is UPGRADED in place: same user, its cloud data stays, no second sign-up', async ({ page }) => {
    await setup(page);
    await becomeAnonymous(page);
    expect(stub.signups).toBe(1);
    const before = await storedUserId(page);
    expect(before).toBeTruthy();
    await page.goto('/privacy');
    await expect(who(page)).toContainText('匿名身分');
    await page.getByTestId('google-sign-in').click();
    await expect(page.getByRole('dialog')).toContainText('升級成這個 Google 帳號');
    await page.getByRole('dialog').getByRole('button', { name: '前往 Google' }).click();
    await expect(who(page)).toContainText('Google：tester@example.com');
    expect(await storedUserId(page)).toBe(before);
    expect(stub.signups).toBe(1);
    expect(stub.users.get(before)).toMatchObject({ anonymous: false, email: 'tester@example.com' });
  });

  test('a Google account that is already linked elsewhere: explained, nothing changes, and "use it anyway" replaces the guest identity after a warning', async ({ page }) => {
    await setup(page);
    await becomeAnonymous(page);
    const anon = await storedUserId(page);
    stub.oauthMode = 'identity-exists';
    await page.goto('/privacy');
    await signInViaDialog(page);
    await expect(page.getByTestId('account-notice')).toContainText('已經綁定過另一個身分');
    await expect(who(page)).toContainText('匿名身分');
    expect(await storedUserId(page)).toBe(anon);
    // replace
    stub.oauthMode = 'ok';
    await page.getByRole('button', { name: '改用這個 Google 帳號…' }).click();
    await expect(page.getByRole('dialog')).toContainText('再也無法從任何裝置管理或刪除');
    await page.getByRole('dialog').getByRole('button', { name: '改用並前往 Google' }).click();
    await expect(who(page)).toContainText('Google：tester@example.com');
    expect(await storedUserId(page)).not.toBe(anon);
  });

  test('refusing at Google changes nothing and says so', async ({ page }) => {
    await setup(page);
    stub.oauthMode = 'denied';
    await page.goto('/privacy');
    await signInViaDialog(page);
    await expect(page.getByTestId('account-notice')).toContainText('取消了登入');
    await expect(who(page)).toContainText('訪客');
    await expect(page).toHaveURL(/\/privacy$/);
  });

  test('Google sign-in not switched on in the Supabase project: the app says what to switch on, and stays put', async ({ page }) => {
    await setup(page);
    await becomeAnonymous(page);
    stub.oauthMode = 'not-enabled';
    await page.goto('/privacy');
    await signInViaDialog(page);
    await expect(page.getByTestId('account-notice')).toContainText('Google 登入還沒在伺服器端設定好');
    await expect(page).toHaveURL(/\/privacy$/);
    await expect(who(page)).toContainText('匿名身分');
    expect(await page.evaluate(() => localStorage.getItem('wifeshot-oauth-pending'))).toBeNull();
  });

  test('signing out drops only the local session; the same Google account gets the same user back', async ({ page }) => {
    await setup(page);
    await becomeAnonymous(page);
    const uid = await storedUserId(page);
    await page.goto('/privacy');
    await signInViaDialog(page);
    await expect(who(page)).toContainText('Google');
    await page.getByRole('button', { name: '登出（只在這支手機）' }).click();
    await expect(who(page)).toContainText('訪客');
    expect(await storedUserId(page)).toBeNull();
    expect(stub.users.get(uid!)).toBeTruthy(); // the cloud account itself still exists
    await expect(page.getByTestId('account-notice')).toContainText('用同一個 Google 帳號再登入');
  });

  test('a server that requires sign-in refuses a guest identity with a clear message, and works after Google sign-in', async ({ page }) => {
    await setup(page);
    stub.requireSignIn = true;
    await page.goto('/environment');
    await page.getByTestId('env-file-input').setInputFiles({ name: 'p.jpg', mimeType: 'image/jpeg', buffer: FIXTURE });
    await page.getByRole('button', { name: '同意並送出這一次' }).click();
    await expect(page.getByTestId('env-error')).toContainText('先用 Google 帳號登入');
    // the account box says why
    await page.goto('/privacy');
    await expect(page.getByTestId('account-required')).toBeVisible();
    await signInViaDialog(page);
    await expect(who(page)).toContainText('Google');
    await expect(page.getByTestId('account-required')).toHaveCount(0);
    await page.goto('/environment');
    await page.getByTestId('env-file-input').setInputFiles({ name: 'p.jpg', mimeType: 'image/jpeg', buffer: FIXTURE });
    await page.getByRole('button', { name: '同意並送出這一次' }).click();
    await expect(page.getByTestId('env-result')).toBeVisible();
  });
});
