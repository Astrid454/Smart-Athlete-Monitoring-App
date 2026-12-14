import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { expect } from '@playwright/test';
import { test, openPair, button, start, state, metric } from './fixtures';

test('real Java readings, threshold warning and persisted details for both roles', async ({
  page,
  player,
  athlete,
  headers,
  request,
}) => {
  await openPair(page, player, athlete);
  const prefix = '-Dathlete.' + athlete.id + '.';
  const simulator = spawn(
    'java',
    [
      prefix + 'scenario=HIGH_HEART_RATE',
      prefix + 'seed=1001',
      prefix + 'high-heart-rate.delay-seconds=4',
      '-jar',
      '../simulator/target/simulator.jar',
      '--connected',
    ],
    {
      windowsHide: true,
      stdio: 'ignore',
      env: {
        ...process.env,
        SIMULATOR_BASE_URL: 'http://127.0.0.1:8081',
        SIMULATOR_API_KEY: process.env['SAM_E2E_KEY'],
      },
    },
  );
  try {
    await once(simulator, 'spawn');
    await start(page);
    await expect(state(player)).toContainText('RUNNING');
    for (const view of [player, page]) {
      await expect(view.getByText('Heart rate threshold exceeded')).toBeVisible({ timeout: 35000 });
      await expect(state(view)).toContainText('ACTIVE');
      await expect(metric(view, 'Heart rate')).toHaveText(/1[78]\d BPM/);
      await expect(metric(view, 'Speed')).toHaveText(/\d+\.\d km\/h/);
      await expect(metric(view, 'Distance')).toHaveText(/0\.\d*[1-9]\d* km/);
      await expect(metric(view, 'Active duration')).toHaveText(/^\s*(?!00:00:00)\d+:\d\d:\d\d\s*$/);
      await expect(view.locator('app-training-chart polyline[points*=" "]')).toHaveCount(2);
    }
    const completed = page.waitForResponse(
      (r) => r.url().endsWith('/complete') && r.request().method() === 'POST',
    );
    await button(page, 'Stop').click();
    const { id } = await (await completed).json();
    await expect(state(player)).toContainText('COMPLETED');
    const response = await request.get('/api/athletes/' + athlete.id + '/sessions/history/' + id, {
      headers,
    });
    expect(response.ok()).toBeTruthy();
    const details = await response.json();
    expect(details.alerts).toHaveLength(1);
    expect(details.points.length).toBeGreaterThan(1);
    for (const [view, path] of [
      [page, '/coach/athletes/' + athlete.id],
      [player, '/athlete'],
    ] as const) {
      await view.goto(path + '/history/' + id);
      await expect(metric(view, 'Average Speed')).toHaveText(
        (details.averageSpeedMps * 3.6).toLocaleString('en-US', {
          minimumFractionDigits: 1,
          maximumFractionDigits: 2,
        }) + ' km/h',
      );
      await expect(metric(view, 'Maximum HR')).toHaveText(details.maximumHr + ' BPM');
      await expect(metric(view, 'Average HR')).toHaveText(
        details.averageHr.toLocaleString('en-US', { maximumFractionDigits: 1 }) + ' BPM',
      );
      await expect(metric(view, 'Total Distance')).toHaveText(
        (details.distanceM / 1000).toLocaleString('en-US', {
          minimumFractionDigits: 2,
          maximumFractionDigits: 3,
        }) + ' km',
      );
      await expect(view.locator('app-training-chart polyline')).toHaveCount(2);
      await expect(
        view.locator('app-training-chart').first().locator('svg text').last(),
      ).toHaveText(details.points.at(-1).recordedAt.slice(11, 19));
      await expect(view.locator('app-alert-list li')).toHaveCount(1);
      await expect(view.locator('app-alert-list li')).toContainText('Threshold 170 BPM');
      await expect(view.locator('app-alert-list time')).toContainText(
        details.alerts[0].recordedAt.slice(11, 19) + ' UTC',
      );
    }
  } finally {
    if (simulator.pid && simulator.exitCode === null && simulator.signalCode === null) {
      const exited = once(simulator, 'exit');
      simulator.kill();
      await exited;
    }
  }
});
