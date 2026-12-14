import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { vi } from 'vitest';
import { AuthService } from '../../core/auth/auth';
import { TrainingSessionApi } from '../../core/api/training-session-api';
import { trainingSession } from '../../testing/training-fixture';
import { SessionDetails } from './session-details';
import { TrainingHistory } from './training-history';

describe('Training history', () => {
  const session = { ...trainingSession, state: 'COMPLETED', activeDurationMs: 65000 };
  const history = vi.fn();
  const details = vi.fn();
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'coach/athletes/:id/history', component: TrainingHistory },
          { path: 'athlete/history', component: TrainingHistory },
          { path: 'athlete/history/:sessionId', component: SessionDetails },
          { path: 'coach/athletes/:id/history/:sessionId', component: SessionDetails },
        ]),
        { provide: AuthService, useValue: { user: () => ({ id: 2 }) } },
        { provide: TrainingSessionApi, useValue: { history, details } },
      ],
    });
  });

  it.each([
    { path: '/athlete/history', id: 2 },
    { path: '/coach/athletes/8/history', id: 8 },
  ])('appends sessions and resets on filter changes at $path', async ({ path, id }) => {
    const sessions = Array.from({ length: 10 }, (_, i) => ({ ...session, id: 21 - i }));
    history
      .mockResolvedValueOnce({ sessions, hasNext: true })
      .mockResolvedValueOnce({ sessions: [{ ...session, id: 11 }], hasNext: false })
      .mockResolvedValueOnce({ sessions: [], hasNext: false });
    const harness = await RouterTestingHarness.create(path + '?from=2026-01-01&to=2026-02-01');
    await harness.fixture.whenStable();
    harness.detectChanges();
    const page = harness.routeNativeElement!;
    expect(history).toHaveBeenLastCalledWith(id, 0, '2026-01-01', '2026-02-01');
    expect(page.querySelector('.session')?.getAttribute('href')).toBe(
      path + '/21?from=2026-01-01&to=2026-02-01',
    );
    expect(page.querySelectorAll('.session')).toHaveLength(10);
    expect(page.querySelector('nav')).toBeNull();
    page.querySelector<HTMLButtonElement>('.load-more')!.click();
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(history).toHaveBeenLastCalledWith(id, 1, '2026-01-01', '2026-02-01');
    const rows = page.querySelectorAll('.session');
    expect(rows).toHaveLength(11);
    expect(rows[0].textContent).toContain('#21');
    expect(rows[10].textContent).toContain('#11');
    expect(page.querySelector('.load-more')).toBeNull();
    page.querySelector('input')!.value = '2026-01-20';
    page.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(history).toHaveBeenLastCalledWith(id, 0, '2026-01-20', '2026-02-01');
    expect(page.querySelectorAll('.session')).toHaveLength(0);
    expect(page.textContent).toContain('No completed sessions');
  });

  it('renders missing values and the stored duration for a coach', async () => {
    details.mockResolvedValue({
      session,
      points: [],
      alerts: [],
      averageHr: null,
      maximumHr: null,
      distanceM: null,
      averageSpeedMps: null,
    });
    const harness = await RouterTestingHarness.create('/coach/athletes/8/history/21');
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(details).toHaveBeenCalledWith(8, 21);
    const page = harness.routeNativeElement!;
    expect(page.textContent).toContain('00:01:05');
    expect(page.querySelector('dl')!.textContent.match(/No data/g)).toHaveLength(4);
    expect(page.querySelector('svg')).toBeNull();
  });

  it('plots both metrics and retains real zero values', async () => {
    details.mockResolvedValue({
      session,
      points: [{ recordedAt: session.startedAt, heartRateBpm: 89, speedMps: 0 }],
      alerts: [],
      averageHr: 89,
      maximumHr: 89,
      distanceM: 0,
      averageSpeedMps: 0,
    });
    const harness = await RouterTestingHarness.create('/athlete/history/21');
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(harness.routeNativeElement!.querySelectorAll('svg')).toHaveLength(2);
    expect(harness.routeNativeElement!.textContent).not.toContain('No data');
  });
});
