import { test, expect } from '@playwright/test';

test.describe('OpenBot critical path', () => {
  test('auth screen renders', async ({ page }) => {
    test.skip(!process.env.E2E, 'Set E2E=1 with web+api running');
    await page.goto('/login');
    await expect(page.getByText('Sign in to OpenBot')).toBeVisible();
  });

  test('signup → home empty state', async ({ page }) => {
    test.skip(!process.env.E2E, 'Set E2E=1 with web+api running');
    const email = `e2e-${Date.now()}@openbot.dev`;
    await page.goto('/signup');
    await page.getByPlaceholder('Name').fill('E2E');
    await page.getByPlaceholder('Email').fill(email);
    await page.getByPlaceholder('Password').fill('correct-horse-battery');
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page.getByText('Control room')).toBeVisible({ timeout: 15_000 });
  });

  test('create agent wizard has no Memory/Schedule steps', async ({ page }) => {
    test.skip(!process.env.E2E, 'Set E2E=1 with authenticated session');
    await page.goto('/agents/new');
    await expect(page.getByText('Identity')).toBeVisible();
    await expect(page.getByText('Memory')).toHaveCount(0);
    await expect(page.getByText('Schedule')).toHaveCount(0);
  });
});
