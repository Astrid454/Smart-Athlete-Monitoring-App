import { expect } from '@playwright/test';
import { test, coach, signIn, button, userData } from './fixtures';

test('guests, role guards, session restoration and logout', async ({ page, athlete }) => {
  await page.goto('/coach/athletes');
  await expect(page).toHaveURL(/\/login\?returnUrl=/);
  await page.getByLabel('Email address').fill(coach);
  await page.locator('#password').fill('incorrect-password');
  await page.getByRole('button', { name: /Sign in/ }).click();
  await expect(page.getByRole('alert')).toContainText('Invalid email or password');
  for (const [email, home, foreign] of [
    [coach, '/coach', '/athlete/training'],
    [athlete.email, '/athlete', '/coach/athletes'],
  ]) {
    await signIn(page, email);
    await expect(page).toHaveURL(home);
    await page.reload();
    await expect(page.getByRole('heading', { name: /dashboard/i })).toBeVisible();
    await page.goto(foreign);
    await expect(page).toHaveURL(home);
    await page.getByRole('button', { name: /Sign out/ }).click();
    await expect(page).toHaveURL(/\/login/);
    await page.goto(home);
    await expect(page).toHaveURL(/\/login\?returnUrl=/);
  }
});

test('coach creates, edits and deactivates an athlete and revokes the existing login', async ({
  page,
  player,
}) => {
  const data = userData();
  await signIn(page, coach);
  await expect(page.getByRole('heading', { name: 'Assigned athletes' })).toBeVisible();
  await expect(page.getByText(/Demo data|Monitoring example|Sample athlete/i)).toHaveCount(0);
  await page.getByRole('link', { name: 'Manage athletes' }).click();
  await page.getByRole('link', { name: 'Add athlete' }).click();
  const save = button(page, 'Save athlete');
  await save.click();
  await expect(page.getByText('Enter a name of up to 150 characters.')).toBeVisible();
  await page.getByLabel('Full name').fill(data.fullName);
  await page.getByLabel('Email', { exact: true }).fill(data.email);
  await page.getByLabel('Initial password').fill(data.password);
  await page.getByLabel(/Heart-rate threshold/).fill('170');
  await save.click();
  await page.getByRole('link', { name: 'Edit athlete' }).click();
  await page.getByLabel('Full name').fill('Updated Runner');
  await page.getByLabel(/Heart-rate threshold/).fill('165');
  await save.click();
  await expect(page.getByText('165 bpm', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Updated Runner' })).toBeVisible();
  await signIn(player, data.email);
  await expect(player.getByText(/threshold.*165 BPM/)).toBeVisible();
  await button(page, 'Deactivate account').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(button(page, 'Deactivate account')).toBeFocused();
  await button(page, 'Deactivate account').click();
  await button(page, 'Confirm deactivation').click();
  await expect(page.getByText('Deactivated', { exact: true })).toBeVisible();
  await player.reload();
  await expect(player).toHaveURL(/\/login/);
});
