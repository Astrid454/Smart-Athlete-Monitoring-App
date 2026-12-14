import { expect } from '@playwright/test';
import { test, button, signIn, coach } from './fixtures';

test('completed history, Load more, UTC filters and authorized return to details', async ({
  page,
  player,
  athlete,
  request,
  headers,
}) => {
  const path = '/api/athletes/' + athlete.id + '/sessions';
  const sessions: { id: number; startedAt: string }[] = [];
  for (let i = 0; i < 11; i++) {
    const response = await request.post(path, { headers, data: { intensity: 'RESTING' } });
    expect(response.status()).toBe(201);
    const session = await response.json();
    sessions.push(session);
    const stop = await request.post('/api/training-sessions/' + session.id + '/complete', {
      headers,
    });
    expect(stop.status()).toBe(200);
  }
  const oldest = sessions[0];
  const day = oldest.startedAt.slice(0, 10);
  await signIn(page, athlete.email, '/athlete/history');
  const rows = page.locator('.session');
  await expect(rows).toHaveCount(10);
  await button(page, 'Load more').click();
  await expect(rows).toHaveCount(11);
  await expect(rows.first()).toContainText('#' + sessions[10].id);
  await expect(rows.last()).toContainText('#' + oldest.id);
  await expect(button(page, 'Load more')).toHaveCount(0);
  await page.getByLabel('To (UTC)').fill('2000-01-01');
  await button(page, 'Apply filters').click();
  await expect(page.getByText('No completed sessions found.')).toBeVisible();
  await page.getByLabel('To (UTC)').fill(day);
  await page.getByLabel('From (UTC)').fill(day);
  await button(page, 'Apply filters').click();
  await expect(rows).toHaveCount(
    Math.min(10, sessions.filter((s) => s.startedAt.startsWith(day)).length),
  );
  await rows.first().click();
  await expect(page.getByText('No data', { exact: true })).toHaveCount(4);
  await page.getByRole('link', { name: 'Back to Training History' }).click();
  await expect(page.getByLabel('From (UTC)')).toHaveValue(day);
  const details = '/coach/athletes/' + athlete.id + '/history/' + oldest.id + '?from=' + day;
  await signIn(player, coach, details);
  await expect(player).toHaveURL(details);
  await expect(player.getByText('No data', { exact: true })).toHaveCount(4);
});

test('responsive history, accessible keyboard menu and focus', async ({ page, athlete }) => {
  await signIn(page, athlete.email, '/athlete/history');
  await expect(page.getByText('No completed sessions found.')).toBeVisible();
  for (const width of [1440, 768, 360]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(page.getByLabel('From (UTC)')).toBeInViewport();
    await expect(button(page, 'Apply filters')).toBeInViewport();
    expect(
      await page
        .locator('main')
        .evaluate(
          (el) =>
            el.scrollWidth <= el.clientWidth && document.documentElement.scrollWidth <= innerWidth,
        ),
    ).toBe(true);
  }
  const menu = button(page, 'Menu');
  await menu.focus();
  await page.keyboard.press('Enter');
  await expect(menu).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Tab');
  const first = page.getByRole('link', { name: /My dashboard/ });
  await expect(first).toBeFocused();
  await expect(first).toHaveCSS('outline-style', 'solid');
  await page.keyboard.press('Escape');
  await expect(menu).toBeFocused();
  await expect(menu).toHaveAttribute('aria-expanded', 'false');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Back to profile' })).toBeFocused();
  await page.goto('/athlete/training');
  await expect(button(page, 'Start')).toBeVisible();
  await expect(page.getByLabel('Training intensity')).toBeVisible();
  expect(
    await page
      .locator('main')
      .evaluate(
        (el) =>
          el.scrollWidth <= el.clientWidth && document.documentElement.scrollWidth <= innerWidth,
      ),
  ).toBe(true);
});
