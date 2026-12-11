import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TrainingSession, TrainingSessionApi } from '../../core/api/training-session-api';
import { AuthService } from '../../core/auth/auth';
import { athleteProfile, provideTestAthletes } from '../../testing/athlete-fixture';
import { provideTestAuth, testPassword } from '../../testing/auth-fixture';
import { provideTestTraining, trainingSession } from '../../testing/training-fixture';
import { DemoTrainingMeasurements } from './demo-training-measurements';
import { TrainingSessionStore } from './training-session-store';

describe('TrainingSessionStore', () => {
  let store: TrainingSessionStore;
  let api: TrainingSessionApi;
  let auth: AuthService;

  beforeEach(async () => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideTestAuth(),
        provideTestAthletes(),
        provideTestTraining(),
        TrainingSessionStore,
        DemoTrainingMeasurements,
      ],
    });
    auth = TestBed.inject(AuthService);
    await auth.login('athlete@example.test', testPassword);
    api = TestBed.inject(TrainingSessionApi);
    store = TestBed.inject(TrainingSessionStore);
  });

  it('blocks invalid commands and deduplicates all mutations while a command is pending', async () => {
    await store.open(athleteProfile);
    let finish!: (value: TrainingSession) => void;
    const start = vi.spyOn(api, 'start').mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const transition = vi.spyOn(api, 'transition');
    await store.control('pause', 'RESTING');
    const pending = store.control('start', 'WALKING');
    expect(store.updating()).toBe(true);
    await store.control('start', 'RUNNING');
    expect(start).toHaveBeenCalledExactlyOnceWith(2, 'WALKING');
    expect(transition).not.toHaveBeenCalled();
    finish(trainingSession);
    await pending;
    await store.control('start', 'RUNNING');
    await store.control('resume', 'RESTING');
    expect(start).toHaveBeenCalledTimes(1);
    expect(transition).not.toHaveBeenCalled();
    expect(store.session()).toEqual(trainingSession);
  });

  it('reconciles a conflict and an ambiguous completion without resending either command', async () => {
    const paused = { ...trainingSession, state: 'PAUSED', activeDurationMs: 65_000 } as const;
    const completed = { ...paused, state: 'COMPLETED', completedAt: paused.asOf } as const;
    const current = vi
      .spyOn(api, 'current')
      .mockResolvedValueOnce(trainingSession)
      .mockResolvedValueOnce(paused)
      .mockResolvedValueOnce(null);
    const transition = vi
      .spyOn(api, 'transition')
      .mockRejectedValueOnce(new HttpErrorResponse({ status: 409 }))
      .mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
    const get = vi.spyOn(api, 'get').mockResolvedValueOnce(completed);
    await store.open(athleteProfile);
    await store.control('pause', 'WALKING');
    expect(store.session()).toEqual(paused);
    expect(store.durationAt(performance.now() + 10_000)).toBe(65_000);
    expect(store.commandError()).toContain('conflicts');
    await store.control('complete', 'WALKING');
    expect(store.session()).toEqual(completed);
    expect(store.commandError()).toContain('Could not confirm');
    expect(get).toHaveBeenCalledExactlyOnceWith(21);
    expect(transition.mock.calls).toEqual([
      [21, 'pause'],
      [21, 'complete'],
    ]);
    expect(current).toHaveBeenCalledTimes(3);
  });

  it('blocks commands after failed reconciliation until a refresh succeeds', async () => {
    const current = vi
      .spyOn(api, 'current')
      .mockResolvedValueOnce(trainingSession)
      .mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }))
      .mockResolvedValueOnce(trainingSession);
    const transition = vi
      .spyOn(api, 'transition')
      .mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
    await store.open(athleteProfile);
    await store.control('pause', 'WALKING');
    expect(store.ready()).toBe(false);
    expect(store.loadError()).toContain('Could not reach');
    await store.control('pause', 'WALKING');
    expect(transition).toHaveBeenCalledTimes(1);
    await store.refresh();
    expect(current).toHaveBeenCalledTimes(3);
    expect(store.ready()).toBe(true);
  });

  it('discards a response from the previous authenticated context', async () => {
    let finish!: (value: TrainingSession) => void;
    const current = vi.spyOn(api, 'current').mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const pending = store.open(athleteProfile);
    auth.logout();
    await auth.login('coach@example.test', testPassword);
    await store.open({ ...athleteProfile, id: 3 });
    finish(trainingSession);
    await pending;
    expect(store.session()).toBeNull();
    expect(current.mock.calls).toEqual([[2], [3]]);
    expect(store.ready()).toBe(true);
  });

  it('extrapolates active duration locally and keeps demo samples outside the session', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    try {
      const demo = TestBed.inject(DemoTrainingMeasurements);
      const now = vi.spyOn(performance, 'now').mockReturnValue(100);
      const current = vi
        .spyOn(api, 'current')
        .mockResolvedValue({ ...trainingSession, activeDurationMs: 1_000 });
      await store.open(athleteProfile);
      TestBed.tick();
      expect(store.durationAt(600)).toBe(1_500);
      vi.advanceTimersByTime(2_000);
      expect(demo.samples()).toHaveLength(1);
      expect(store.session()).not.toHaveProperty('measurements');
      current.mockResolvedValue({ ...trainingSession, state: 'PAUSED', activeDurationMs: 3_000 });
      await store.refresh();
      TestBed.tick();
      vi.advanceTimersByTime(10_000);
      expect(demo.samples()).toHaveLength(1);
      expect(store.durationAt(20_000)).toBe(3_000);
      now.mockRestore();
    } finally {
      vi.useRealTimers();
    }
  });
});
