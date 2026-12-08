import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from '../../app.routes';
import { AuthService, DEMO_PASSWORD } from '../../core/auth/auth';
import { MockTrainingData } from './mock-training-data';
import { TrainingChart } from './training-chart';
import { TrainingSession } from './training-data';

function button(harness: RouterTestingHarness, label: string): HTMLButtonElement | undefined {
  return Array.from(harness.routeNativeElement!.querySelectorAll('button')).find(
    (element) => element.textContent?.trim() === label,
  );
}

describe('Athlete workspace', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [provideRouter(routes)] }));

  it('protects the training route for guests and coaches', async () => {
    const harness = await RouterTestingHarness.create('/athlete/training');
    const router = TestBed.inject(Router);
    expect(router.url).toBe('/login?returnUrl=%2Fathlete%2Ftraining');

    await TestBed.inject(AuthService).login('coach@example.test', DEMO_PASSWORD);
    await harness.navigateByUrl('/athlete/training');
    expect(router.url).toBe('/coach');
  });

  it('shares a session between routes and renders controls and the summary', async () => {
    await TestBed.inject(AuthService).login('athlete@example.test', DEMO_PASSWORD);
    const harness = await RouterTestingHarness.create('/athlete/training');
    const data = TestBed.inject(MockTrainingData);

    expect(harness.routeNativeElement?.textContent).toContain('No session');
    expect(button(harness, 'Pause')).toBeUndefined();
    const select = harness.routeNativeElement!.querySelector('select')!;
    expect(select.options.length).toBe(4);
    select.value = 'WALKING';
    select.dispatchEvent(new Event('change'));
    button(harness, 'Start')!.click();
    await harness.fixture.whenStable();
    const id = data.session()?.id;
    expect(data.session()?.intensity).toBe('WALKING');

    await harness.navigateByUrl('/athlete');
    await harness.fixture.whenStable();
    expect(harness.routeNativeElement?.textContent).toContain('Jamie Taylor');
    expect(harness.routeNativeElement?.textContent).toContain('ACTIVE · WALKING');
    expect(data.session()?.id).toBe(id);

    await harness.navigateByUrl('/athlete/training');
    button(harness, 'Pause')!.click();
    await harness.fixture.whenStable();
    expect(button(harness, 'Resume')).toBeTruthy();
    expect(button(harness, 'Start')).toBeUndefined();

    button(harness, 'Resume')!.click();
    await harness.fixture.whenStable();
    expect(data.session()?.state).toBe('ACTIVE');
    button(harness, 'Stop')!.click();
    await harness.fixture.whenStable();
    expect(data.session()?.id).toBe(id);
    expect(harness.routeNativeElement?.textContent).toContain('Session summary');
    expect(button(harness, 'Start')).toBeTruthy();
    expect(button(harness, 'Stop')).toBeUndefined();
  });

  it('offers retry after a failed profile load', async () => {
    TestBed.overrideProvider(MockTrainingData, {
      useValue: {
        session: signal<TrainingSession | null>(null),
        profile: (() => {
          let fail = true;
          return async () => {
            if (fail) {
              fail = false;
              throw new Error('Unavailable');
            }
            return { heartRateThresholdBpm: 170 };
          };
        })(),
      },
    });
    await TestBed.inject(AuthService).login('athlete@example.test', DEMO_PASSWORD);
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
