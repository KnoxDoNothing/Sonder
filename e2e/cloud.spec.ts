import { test, expect, type Page } from '@playwright/test';
import { SupabaseStub } from './support/supabaseStub';

test.use({
  permissions: ['camera'],
  launchOptions: {
    ...(process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {}),
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  },
});

let stub: SupabaseStub;
test.beforeEach(async ({ page }) => {
  stub = new SupabaseStub();
  await stub.install(page);
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.setItem('wifeshot-settings', JSON.stringify({ state: { introSeen: true, cameraPrimed: true }, version: 0 }));
      sessionStorage.setItem('seeded', '1');
    }
  });
});

async function shoot(page: Page) {
  await page.goto('/camera');
  await expect(page.getByTestId('shutter')).toBeEnabled();
  await page.getByTestId('shutter').click();
  await page.getByRole('button', { name: '儲存' }).click();
  await expect(page.getByText(/已存在這支手機裡/)).toBeVisible();
}

async function enableCloud(page: Page) {
  await page.goto('/privacy');
  await page.getByRole('switch', { name: /雲端備份/ }).click();
  await page.getByRole('button', { name: '同意並開啟' }).click();
  await expect(page.getByTestId('backup-status')).toBeVisible();
}

test.describe('guest: nothing leaves the device and the cloud library is never loaded', () => {
  test('a full guest session makes no request to the cloud host and never downloads the Supabase client', async ({ page }) => {
    const scripts: string[] = [];
    page.on('response', async (res) => {
      if (res.request().resourceType() === 'script') {
        const body = await res.text().catch(() => '');
        // "GoTrueClient" exists only inside the Supabase library chunk, never in the app's own code.
        if (body.includes('GoTrueClient')) scripts.push(res.url());
      }
    });
    await shoot(page);
    await page.goto('/gallery');
    await page.goto('/settings');
    await page.goto('/privacy'); // just viewing the screen: give its async loading time to (wrongly) hit the network
    await expect(page.getByRole('switch', { name: /雲端備份/ })).not.toBeChecked();
    await page.waitForTimeout(1200);
    await page.goto('/profile');
    await page.waitForTimeout(500);
    expect(stub.requests).toEqual([]);
    expect(scripts).toEqual([]);
    expect(await page.evaluate(() => localStorage.getItem('wifeshot-auth'))).toBeNull();
  });
});

test('control: the Supabase library chunk IS downloaded once the user enables cloud backup', async ({ page }) => {
  const scripts: string[] = [];
  page.on('response', async (res) => {
    if (res.request().resourceType() === 'script' && (await res.text().catch(() => '')).includes('GoTrueClient')) scripts.push(res.url());
  });
  await page.goto('/privacy');
  expect(scripts).toEqual([]);
  await page.getByRole('switch', { name: /雲端備份/ }).click();
  await page.getByRole('button', { name: '同意並開啟' }).click();
  await expect(page.getByTestId('backup-status')).toBeVisible();
  expect(scripts.length).toBeGreaterThanOrEqual(1);
});

test.describe('consent', () => {
  test('the consent dialog states the limits, and declining changes nothing', async ({ page }) => {
    await page.goto('/privacy');
    await page.getByRole('switch', { name: /雲端備份/ }).click();
    const dlg = page.getByRole('dialog', { name: '開啟雲端備份？' });
    await expect(dlg).toContainText('無法找回');
    await expect(dlg).toContainText('Email');
    await expect(dlg).toContainText('這個同意只管備份');
    await dlg.getByRole('button', { name: '不要' }).click();
    await expect(page.getByRole('switch', { name: /雲端備份/ })).not.toBeChecked();
    expect(stub.requests).toEqual([]);
    expect(await page.evaluate(() => localStorage.getItem('wifeshot-auth'))).toBeNull();
  });

  test('agreeing creates one anonymous identity and uploads nothing yet', async ({ page }) => {
    await shoot(page);
    await enableCloud(page);
    expect(stub.signups).toBe(1);
    expect(stub.count(/storage/)).toBe(0);
    expect(stub.rows.size).toBe(0);
    await expect(page.getByTestId('backup-status')).toContainText('尚未備份1 張');
  });

  test('the AI consent is separate: turning it on does not touch the cloud', async ({ page }) => {
    await page.goto('/privacy');
    await page.getByRole('switch', { name: /AI 分析/ }).click();
    await expect(page.getByRole('switch', { name: /AI 分析/ })).toBeChecked();
    expect(stub.requests).toEqual([]);
    await expect(page.getByRole('switch', { name: /雲端備份/ })).not.toBeChecked();
  });

  test('if creating the identity fails, consent is NOT recorded', async ({ page }) => {
    await page.route('https://stub.supabase.test/auth/v1/signup', (r) => r.abort('failed'));
    await page.goto('/privacy');
    await page.getByRole('switch', { name: /雲端備份/ }).click();
    await page.getByRole('button', { name: '同意並開啟' }).click();
    await expect(page.getByRole('alert')).toContainText('連不上網路');
    await expect(page.getByRole('switch', { name: /雲端備份/ })).not.toBeChecked();
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('wifeshot-settings')!).state.consentCloudBackup)).not.toBe(true);
  });
});

test.describe('backup', () => {
  test('backs up every photo into the user’s own folder; server-recorded size matches the saved file; badges update', async ({ page }) => {
    await shoot(page);
    await shoot(page);
    await enableCloud(page);
    await page.getByRole('button', { name: /立即備份/ }).click();
    await expect(page.getByRole('status')).toContainText('已備份 2 張');

    const uid = [...stub.users.keys()][0];
    expect(stub.userObjects(uid)).toHaveLength(2);
    expect(stub.rows.size).toBe(2);
    for (const r of stub.rows.values()) {
      expect(r.user_id).toBe(uid);
      expect(r.storage_path).toBe(`${uid}/${r.id}.jpg`);
      expect(stub.objects.get(r.storage_path)!.data.subarray(0, 3)).toEqual(Buffer.from([0xff, 0xd8, 0xff]));
      expect(r.byte_size).toBe(stub.objects.get(r.storage_path)!.data.length);
    }
    // Same bytes as the local copy.
    const local = await page.evaluate(
      () =>
        new Promise<number[]>((resolve) => {
          const o = indexedDB.open('wifeshot');
          o.onsuccess = () => {
            const tx = o.result.transaction('photos', 'readonly');
            const g = tx.objectStore('photos').getAll();
            tx.oncomplete = () => resolve(g.result.map((m: { byteSize: number }) => m.byteSize));
          };
        }),
    );
    expect([...stub.rows.values()].map((r) => r.byte_size).sort()).toEqual([...local].sort());

    await expect(page.getByTestId('backup-status')).toContainText('已備份2 張');
    expect(stub.profiles.get(uid)).toBeDefined();

    await page.goto('/gallery');
    await expect(page.getByTestId('badge-synced')).toHaveCount(2);
  });

  test('running backup again uploads nothing new', async ({ page }) => {
    await shoot(page);
    await enableCloud(page);
    await page.getByRole('button', { name: /立即備份/ }).click();
    await expect(page.getByRole('status')).toContainText('已備份 1 張');
    const before = stub.count(/\/storage\//, 'POST');
    await page.getByRole('button', { name: /立即備份/ }).click();
    await expect(page.getByRole('status')).toContainText('沒有需要備份的照片');
    expect(stub.count(/\/storage\//, 'POST')).toBe(before);
  });

  test('auto-backup uploads a newly saved photo without a button press, only when switched on', async ({ page }) => {
    await enableCloud(page);
    await shoot(page);
    await page.waitForTimeout(800);
    expect(stub.rows.size).toBe(0); // auto-backup is off by default

    await page.goto('/privacy');
    await page.getByRole('switch', { name: /新照片自動備份/ }).click();
    await shoot(page);
    await expect.poll(() => stub.rows.size).toBe(1);
  });

  test('a network failure marks the photo failed with a reason, and retry succeeds', async ({ page }) => {
    await shoot(page);
    await enableCloud(page);
    stub.failUploads = 1;
    await page.getByRole('button', { name: /立即備份/ }).click();
    await expect(page.getByRole('alert')).toContainText('連不上網路');
    expect(stub.rows.size).toBe(0);
    await page.goto('/gallery');
    await expect(page.getByTestId('badge-failed')).toHaveCount(1);
    await page.goto('/privacy');
    await page.getByRole('button', { name: /立即備份/ }).click();
    await expect(page.getByRole('status')).toContainText('已備份 1 張');
    expect(stub.rows.size).toBe(1);
  });

  test('withdrawing consent stops uploads; the data stays until the user deletes it', async ({ page }) => {
    await shoot(page);
    await enableCloud(page);
    await page.getByRole('button', { name: /立即備份/ }).click();
    await expect(page.getByRole('status')).toContainText('已備份 1 張');
    await page.getByRole('switch', { name: /雲端備份/ }).click();
    await expect(page.getByRole('switch', { name: /雲端備份/ })).not.toBeChecked();
    await expect(page.getByRole('button', { name: /立即備份/ })).toHaveCount(0);
    expect(stub.rows.size).toBe(1);
    await expect(page.getByRole('button', { name: '刪除所有雲端資料' })).toBeVisible(); // still deletable
  });
});

test.describe('deleting', () => {
  async function backedUpPhoto(page: Page) {
    await shoot(page);
    await enableCloud(page);
    await page.getByRole('button', { name: /立即備份/ }).click();
    await expect(page.getByRole('status')).toContainText('已備份 1 張');
    await page.goto('/gallery');
    await page.getByTestId('gallery-item').first().click();
    await expect(page.getByTestId('backup-state')).toHaveText('已備份');
  }

  test('delete only the cloud copy: server file and row go, the phone photo stays', async ({ page }) => {
    await backedUpPhoto(page);
    await page.getByRole('button', { name: '刪除雲端備份' }).click();
    await expect(page.getByTestId('backup-state')).toHaveText('只在這支手機');
    expect(stub.rows.size).toBe(0);
    expect(stub.objects.size).toBe(0);
    await expect(page.getByTestId('detail-image')).toBeVisible();
  });

  test('delete both: cloud first, then the phone', async ({ page }) => {
    await backedUpPhoto(page);
    await page.getByRole('button', { name: '刪除照片' }).click();
    await page.getByRole('dialog', { name: '這張照片也在雲端' }).getByRole('button', { name: '手機和雲端都刪除' }).click();
    await expect(page).toHaveURL(/\/gallery$/);
    expect(stub.rows.size).toBe(0);
    expect(stub.objects.size).toBe(0);
    await expect(page.getByText('還沒有照片')).toBeVisible();
  });

  test('delete only the phone copy keeps the cloud copy', async ({ page }) => {
    await backedUpPhoto(page);
    await page.getByRole('button', { name: '刪除照片' }).click();
    await page.getByRole('button', { name: '只刪手機上的' }).click();
    await expect(page).toHaveURL(/\/gallery$/);
    expect(stub.rows.size).toBe(1);
  });

  test('if the cloud delete fails, the local photo is kept and the user is told', async ({ page }) => {
    await backedUpPhoto(page);
    await page.route('https://stub.supabase.test/functions/v1/cloud/photos/**', (r) => r.abort('failed'));
    await page.getByRole('button', { name: '刪除照片' }).click();
    await page.getByRole('button', { name: '手機和雲端都刪除' }).click();
    await expect(page.getByText(/照片沒有被刪除/)).toBeVisible();
    await expect(page.getByTestId('detail-image')).toBeVisible();
    expect(stub.rows.size).toBe(1);
  });

  test('delete ALL cloud data: files, rows, profile and the anonymous identity are gone; local photos untouched', async ({ page }) => {
    await shoot(page);
    await shoot(page);
    await enableCloud(page);
    await page.getByRole('button', { name: /立即備份/ }).click();
    await expect(page.getByRole('status')).toContainText('已備份 2 張');
    expect(await page.evaluate(() => localStorage.getItem('wifeshot-auth'))).not.toBeNull();

    await page.getByRole('button', { name: '刪除所有雲端資料' }).click();
    await page.getByRole('dialog', { name: '刪除所有雲端資料？' }).getByRole('button', { name: '永久刪除雲端資料' }).click();
    await expect(page.getByRole('status')).toContainText('已刪除所有雲端資料');

    expect(stub.rows.size).toBe(0);
    expect(stub.objects.size).toBe(0);
    expect(stub.profiles.size).toBe(0);
    expect(stub.users.size).toBe(0);
    expect(await page.evaluate(() => localStorage.getItem('wifeshot-auth'))).toBeNull();
    await expect(page.getByRole('switch', { name: /雲端備份/ })).not.toBeChecked();
    await page.goto('/gallery');
    await expect(page.getByTestId('gallery-item')).toHaveCount(2);
    await expect(page.getByTestId('badge-synced')).toHaveCount(0);
  });

  test('re-enabling after a wipe creates a NEW identity and re-uploads (old backups are not assumed)', async ({ page }) => {
    await shoot(page);
    await enableCloud(page);
    await page.getByRole('button', { name: /立即備份/ }).click();
    await expect(page.getByRole('status')).toContainText('已備份 1 張');
    const first = [...stub.users.keys()][0];
    await page.getByRole('button', { name: '刪除所有雲端資料' }).click();
    await page.getByRole('button', { name: '永久刪除雲端資料' }).click();
    await expect(page.getByRole('status')).toContainText('已刪除所有雲端資料');
    await enableCloud(page);
    await page.getByRole('button', { name: /立即備份/ }).click();
    await expect(page.getByRole('status')).toContainText('已備份 1 張');
    const second = [...stub.users.keys()][0];
    expect(second).not.toBe(first);
    expect(stub.userObjects(second)).toHaveLength(1);
  });
});
