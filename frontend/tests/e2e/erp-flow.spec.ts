import { test, expect } from '@playwright/test';

test.describe('EnterpriseX End-to-End Browser Flow', () => {
  test('logs in as ERP Admin, views live dashboard KPIs, and navigates across modules', async ({ page }) => {
    await page.goto('/login', { waitUntil: 'networkidle' });
    await page.getByLabel(/email address/i).fill('admin@enterprisex.com');
    await page.getByLabel(/^password$/i).fill('Admin@123456');
    await page.getByRole('button', { name: /sign in/i }).click();

    await expect(page).toHaveURL(/\/dashboard/, { timeout: 15000 });
    await expect(page.getByText('Executive Dashboard')).toBeVisible({ timeout: 15000 });
    await expect(page.getByText('Sales Order Revenue')).toBeVisible({ timeout: 15000 });

    // Navigate to Finance & GL
    await page.getByRole('link', { name: 'Finance & GL' }).click();
    await expect(page).toHaveURL(/\/finance/, { timeout: 15000 });
    await expect(page.getByText('General Ledger Trial Balance')).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(/In Balance/i)).toBeVisible({ timeout: 15000 });

    // Navigate to Purchase Orders
    await page.getByRole('link', { name: 'Purchase Orders' }).click();
    await expect(page).toHaveURL(/\/procurement/, { timeout: 15000 });
    await expect(page.getByText('PO-SEED-001')).toBeVisible({ timeout: 15000 });
  });
});
