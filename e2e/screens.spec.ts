import { test } from '@playwright/test';

test('capture screenshots', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('wifeshot-settings', JSON.stringify({ state: { introSeen: true }, version: 0 })));
  await page.goto('/'); await page.screenshot({ path: '/tmp/s-home.png' });
  await page.goto('/scenes'); await page.screenshot({ path: '/tmp/s-scenes.png' });
  await page.getByRole('button', { name: /咖啡廳/ }).click();
  await page.getByRole('button', { name: /韓系網美/ }).click();
  await page.getByRole('link', { name: '產生拍攝計畫' }).click();
  await page.screenshot({ path: '/tmp/s-plan.png' });
  await page.getByRole('button', { name: '開始第一個任務' }).click();
  await page.screenshot({ path: '/tmp/s-coach.png' });
  await page.goto('/guide'); await page.screenshot({ path: '/tmp/s-guide.png' });
});
