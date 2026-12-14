import { expect, type WebSocketRoute } from '@playwright/test';
import { test, signIn, openPair, button, start, state, metric } from './fixtures';

test('athlete controls a session across reload and navigation', async ({ page, athlete }) => {
  await signIn(page, athlete.email, '/athlete/training');
  await start(page);
  await page.getByLabel('Training intensity').selectOption('WALKING');
  await expect(state(page)).toContainText('WALKING');
  await expect(metric(page, 'Active duration')).toHaveText(/^\s*(?!00:00:00)\d+:\d\d:\d\d\s*$/);
  await button(page, 'Pause').click();
  await expect(state(page)).toContainText('PAUSED');
  const frozen = await metric(page, 'Active duration').innerText();
  await page.reload();
  await expect(state(page)).toContainText('PAUSED');
  await expect(metric(page, 'Active duration')).toHaveText(frozen);
  await button(page, 'Resume').click();
  await expect(state(page)).toContainText('ACTIVE');
  await button(page, 'Stop').click();
  await expect(page.getByRole('heading', { name: 'Session summary' })).toBeVisible();
  await page.getByRole('link', { name: 'Training History' }).click();
  await expect(page.locator('.session')).toHaveCount(1);
});

test('coach and athlete synchronize commands without reload', async ({ page, player, athlete }) => {
  await openPair(page, player, athlete);
  await start(page);
  await expect(state(player)).toContainText('RUNNING');
  await button(page, 'Pause').click();
  await expect(state(player)).toContainText('PAUSED');
  await button(page, 'Resume').click();
  await expect(state(player)).toContainText('ACTIVE');
  await player.getByLabel('Training intensity').selectOption('JOGGING');
  await expect(state(page)).toContainText('JOGGING');
  await button(page, 'Stop').click();
  await expect(state(player)).toContainText('COMPLETED');
});

test('a disconnected athlete catches up and receives new STOMP events', async ({
  page,
  player,
  athlete,
}) => {
  let socket: WebSocketRoute | undefined;
  let offline = false;
  await player.routeWebSocket('**/ws', (route) => {
    if (offline) {
      void route.close();
      return;
    }
    socket = route;
    route.connectToServer();
  });
  await openPair(page, player, athlete);
  await start(page);
  await expect(state(player)).toContainText('ACTIVE');
  offline = true;
  await socket!.close();
  await expect(player.getByText('Reconnecting', { exact: true })).toBeVisible();
  await button(page, 'Pause').click();
  await expect(state(page)).toContainText('PAUSED');
  await expect(state(player)).toContainText('ACTIVE');
  offline = false;
  await expect(player.getByText('Connected', { exact: true })).toBeVisible({ timeout: 20000 });
  await expect(state(player)).toContainText('PAUSED');
  await button(page, 'Resume').click();
  await expect(state(player)).toContainText('ACTIVE');
  await button(page, 'Stop').click();
  await expect(state(player)).toContainText('COMPLETED');
});
