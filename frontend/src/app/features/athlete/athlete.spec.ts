import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from '../../app.routes';
import { AuthService } from '../../core/auth/auth';
import { provideTestAuth, testPassword } from '../../testing/auth-fixture';
import { provideTestAthletes } from '../../testing/athlete-fixture';
import { provideTestTraining, trainingSession } from '../../testing/training-fixture';
import { TrainingSessionApi } from '../../core/api/training-session-api';
import { TrainingChart } from './training-chart';
import { AthleteApi } from '../../core/api/athlete-api';
import { athleteProfile } from '../../testing/athlete-fixture';

function button(harness: RouterTestingHarness, label: string): HTMLButtonElement | undefined {
  return Array.from(harness.routeNativeElement!.querySelectorAll('button')).find(
    (element) => element.textContent?.trim() === label,
  );
}

describe('Athlete workspace', () => {
  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        provideTestAuth(),
        provideTestAthletes(),
        provideTestTraining(),
      ],
    });
  });

  it('shows restored high readings without announcing history as a new alert', async () => {
    await TestBed.inject(AuthService).login('athlete@example.test', testPassword);
    const api = TestBed.inject(TrainingSessionApi);
    const alert = {
      alertId: 1,
      athleteId: 2,
      sessionId: 21,
      measurementId: 1,
      thresholdBpm: 170,
      heartRateBpm: 184,
      recordedAt: trainingSession.asOf,
      createdAt: trainingSession.asOf,
    };
    vi.spyOn(api, 'current').mockResolvedValue(trainingSession);
    vi.spyOn(api, 'alerts').mockResolvedValue([alert]);
    vi.spyOn(api, 'measurements').mockResolvedValue([
      { ...alert, receivedAt: alert.createdAt, sampleId: 'a', speedMps: 1, distanceM: 5 },
    ]);
    const harness = await RouterTestingHarness.create('/athlete/training');
    await harness.fixture.whenStable();
    const panel = harness.routeNativeElement!.querySelector('app-training-alerts')!;
    expect(panel.textContent).toContain('Heart rate threshold exceeded');
    expect(panel.querySelector('[role=alert]')).toBeNull();
    expect(panel.querySelector('li')?.textContent).toContain('184 BPM');
  });

  it('protects the training route for guests and coaches', async () => {
    const harness = await RouterTestingHarness.create('/athlete/training');
    const router = TestBed.inject(Router);
    expect(router.url).toBe('/login?returnUrl=%2Fathlete%2Ftraining');

    await TestBed.inject(AuthService).login('coach@example.test', testPassword);
    await harness.navigateByUrl('/athlete/training');
    expect(router.url).toBe('/coach');
  });

  it('shares a session between routes and renders controls and the summary', async () => {
    await TestBed.inject(AuthService).login('athlete@example.test', testPassword);
    const harness = await RouterTestingHarness.create('/athlete/training');
    const api = TestBed.inject(TrainingSessionApi);
    const start = vi.spyOn(api, 'start');
    const transition = vi.spyOn(api, 'transition');
    await harness.fixture.whenStable();

    expect(harness.routeNativeElement?.textContent).toContain('No session');
    expect(button(harness, 'Pause')).toBeUndefined();
    const select = harness.routeNativeElement!.querySelector('select')!;
    expect(select.options.length).toBe(4);
    select.value = 'WALKING';
    select.dispatchEvent(new Event('change'));
    button(harness, 'Start')!.click();
    await harness.fixture.whenStable();
    expect(start).toHaveBeenCalledExactlyOnceWith(2, 'WALKING');

    await harness.navigateByUrl('/athlete');
    await harness.fixture.whenStable();
    expect(harness.routeNativeElement?.textContent).toContain('Jamie Taylor');
    expect(harness.routeNativeElement?.textContent).toContain('ACTIVE · WALKING');

    await harness.navigateByUrl('/athlete/training');
    await harness.fixture.whenStable();
    button(harness, 'Pause')!.click();
    await harness.fixture.whenStable();
    expect(button(harness, 'Resume')).toBeTruthy();
    expect(button(harness, 'Start')).toBeUndefined();

    button(harness, 'Resume')!.click();
    await harness.fixture.whenStable();
    expect(button(harness, 'Pause')).toBeTruthy();
    button(harness, 'Stop')!.click();
    await harness.fixture.whenStable();
    expect(transition.mock.calls).toEqual([
      [21, 'pause'],
      [21, 'resume'],
      [21, 'complete'],
    ]);
    expect(harness.routeNativeElement?.textContent).toContain('Session summary');
    expect(button(harness, 'Start')).toBeTruthy();
    expect(button(harness, 'Stop')).toBeUndefined();
  });

  it('hydrates a paused session with the backend duration and reads again when the tab becomes visible', async () => {
    const current = vi.spyOn(TestBed.inject(TrainingSessionApi), 'current');
    current.mockResolvedValueOnce({
      ...trainingSession,
      state: 'PAUSED',
      activeDurationMs: 65_000,
    });
    await TestBed.inject(AuthService).login('athlete@example.test', testPassword);
    const harness = await RouterTestingHarness.create('/athlete/training');
    await harness.fixture.whenStable();
    expect(button(harness, 'Resume')).toBeTruthy();
    expect(harness.routeNativeElement?.textContent).toContain('00:01:05');
    expect(harness.routeNativeElement?.textContent).toContain('No measurements yet');

    current.mockResolvedValueOnce({
      ...trainingSession,
      intensity: 'RUNNING',
      activeDurationMs: 75_000,
    });
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    try {
      document.dispatchEvent(new Event('visibilitychange'));
      await harness.fixture.whenStable();
      expect(button(harness, 'Pause')).toBeTruthy();
      expect(harness.routeNativeElement?.textContent).toContain('00:01:15');
      expect(harness.routeNativeElement?.textContent).toContain('ACTIVE · RUNNING');
    } finally {
      visibility.mockRestore();
    }
  });

  it('offers retry after a failed profile load', async () => {
    TestBed.overrideProvider(AthleteApi, {
      useValue: {
        self: (() => {
          let fail = true;
          return async () => {
            if (fail) {
              fail = false;
              throw new Error('Unavailable');
            }
            return athleteProfile;
          };
        })(),
      },
    });
    await TestBed.inject(AuthService).login('athlete@example.test', testPassword);
    const harness = await RouterTestingHarness.create('/athlete');
    await harness.fixture.whenStable();
    expect(harness.routeNativeElement?.querySelector('[role=alert]')?.textContent).toContain(
      'Could not load athlete profile',
    );
    button(harness, 'Try again')!.click();
    await harness.fixture.whenStable();
    expect(harness.routeNativeElement?.textContent).toContain('170 BPM');
  });
});

describe('TrainingChart', () => {
  it('shows an empty state and renders incoming measurements', () => {
    const fixture = TestBed.createComponent(TrainingChart);
    fixture.componentRef.setInput('label', 'Speed');
    fixture.componentRef.setInput('unit', 'km/h');
    fixture.componentRef.setInput('points', []);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('No measurements yet');

    fixture.componentRef.setInput('points', [
      { recordedAt: '2026-01-01T10:00:00Z', value: 4.5 },
      { recordedAt: '2026-01-01T10:00:02Z', value: 6 },
    ]);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('polyline').getAttribute('points')).toContain(
      '380,',
    );
    expect(fixture.nativeElement.textContent).toContain('Latest 6 km/h');
  });
});
