import { randomUUID } from 'node:crypto';
import { expect, test as base, type Page } from '@playwright/test';

export const coach = 'coach@sam.example.test';
const password = process.env['SAM_E2E_PASSWORD'] ?? '';
if (!password || !process.env['SAM_E2E_KEY']) throw new Error('Use scripts/run-frontend-e2e.ps1');

export const userData = () => ({
  fullName: 'Test Runner',
  email: randomUUID() + '@example.test',
  password,
  heartRateThresholdBpm: 170,
});

type Athlete = { id: number; email: string; fullName: string };
export const test = base.extend<{
  headers: { Authorization: string };
  athlete: Athlete;
  player: Page;
}>({
  headers: async ({ request }, use) => {
    const login = await request.post('/api/auth/login', { data: { email: coach, password } });
    expect(login.status()).toBe(200);
    await use({ Authorization: 'Bearer ' + (await login.json()).accessToken });
  },
  athlete: async ({ request, headers }, use) => {
    const response = await request.post('/api/athletes', { headers, data: userData() });
    expect(response.ok()).toBeTruthy();
    await use(await response.json());
  },
  player: async ({ browser, baseURL }, use) => {
    const context = await browser.newContext({ baseURL });
    try {
      await use(await context.newPage());
    } finally {
      await context.close();
    }
  },
});

export async function signIn(page: Page, email: string, path = '/login') {
  await page.goto(path);
  await page.getByLabel('Email address').fill(email);
  await page.locator('#password').fill(password);
  await page.getByRole('button', { name: /Sign in/ }).click();
  await expect(page.getByRole('button', { name: /Sign out/ })).toBeAttached();
}

export const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
export const state = (page: Page) => page.locator('.session-status');
export const metric = (page: Page, label: string) =>
  page
    .locator('app-metric-card')
    .filter({ has: page.getByText(label, { exact: true }) })
    .locator('dd');

export async function openPair(page: Page, player: Page, athlete: Athlete) {
  await Promise.all([
    signIn(page, coach, '/coach/athletes/' + athlete.id + '/monitoring'),
    signIn(player, athlete.email, '/athlete/training'),
  ]);
  for (const p of [page, player]) {
    await expect(p.getByText('Connected', { exact: true })).toBeVisible();
    await expect(state(p)).toHaveText('No session');
  }
}

export async function start(page: Page) {
  await page.getByLabel('Training intensity').selectOption('RUNNING');
  await button(page, 'Start').click();
  await expect(state(page)).toContainText('ACTIVE');
}
