import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TrainingSession, TrainingSessionApi } from '../../core/api/training-session-api';
import { AuthService } from '../../core/auth/auth';
import { athleteProfile, provideTestAthletes } from '../../testing/athlete-fixture';
import { provideTestAuth, testPassword } from '../../testing/auth-fixture';
import { provideTestTraining, trainingSession } from '../../testing/training-fixture';
import { TrainingWebSocket } from '../../core/websocket/training-websocket';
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

  it('interpolates active time and freezes it on a live pause, ignoring an older resume', async () => {
    const connect = vi.spyOn(TestBed.inject(TrainingWebSocket), 'connect');
    const now = vi.spyOn(performance, 'now').mockReturnValue(100);
    await store.open(athleteProfile);
    const update = connect.mock.calls[0][1];
    update(trainingSession);
    expect(store.durationAt(600)).toBe(500);
    update({
      ...trainingSession,
      state: 'PAUSED',
      activeDurationMs: 3000,
      asOf: '2026-01-01T10:00:03Z',
    });
    update(trainingSession);
    expect(store.durationAt(20000)).toBe(3000);
    now.mockRestore();
  });

  it('keeps Pause and Resume events when an older or tied REST snapshot arrives late', async () => {
    const connect = vi.spyOn(TestBed.inject(TrainingWebSocket), 'connect');
    const current = vi.spyOn(api, 'current').mockResolvedValueOnce(trainingSession);
    await store.open(athleteProfile);
    const update = connect.mock.calls[0][1];
    const paused: TrainingSession = {
      ...trainingSession,
      state: 'PAUSED',
      activeDurationMs: 3000,
      asOf: '2026-01-01T10:00:03.000002Z',
    };
    const resumed = { ...paused, state: 'ACTIVE' as const, asOf: '2026-01-01T10:00:08Z' };
    for (const event of [paused, resumed]) {
      let finish!: (snapshot: TrainingSession) => void;
      current.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
      const recovery = store.refresh();
      update(event);
      finish(
        event === paused
          ? { ...trainingSession, asOf: '2026-01-01T10:00:03.000001Z' }
          : { ...paused, asOf: '2026-01-01T10:00:08.000Z' },
      );
      await recovery;
      expect(store.session()).toEqual(event);
    }
  });

  it('merges reconnect data with live samples, isolates sessions and cleans up', async () => {
    const live = TestBed.inject(TrainingWebSocket);
    const connect = vi.spyOn(live, 'connect');
    const current = vi.spyOn(api, 'current').mockResolvedValue(trainingSession);
    await store.open(athleteProfile);
    const [, update, receive, reconnect] = connect.mock.calls[0];
    const sample = {
      sessionId: 21,
      athleteId: 2,
      sampleId: 'a',
      measurementId: 1,
      recordedAt: trainingSession.asOf,
      receivedAt: trainingSession.asOf,
      heartRateBpm: 120,
      speedMps: 2,
      distanceM: 3,
    };
    vi.spyOn(api, 'measurements').mockResolvedValueOnce([sample]);
    reconnect();
    receive({ ...sample, sampleId: 'b', measurementId: 2, recordedAt: '2026-01-01T10:00:02Z' });
    receive({ ...sample, athleteId: 3, sampleId: 'c' });
    await vi.waitFor(() => expect(store.samples()).toHaveLength(2));
    receive(sample);
    expect(store.samples().map((s) => s.sampleId)).toEqual(['a', 'b']);
    expect(current).toHaveBeenCalledTimes(2);
    update({ ...trainingSession, id: 22 });
    receive(sample);
    expect(store.samples()).toEqual([]);
    const disconnect = vi.spyOn(live, 'disconnect');
    store.close();
    update(trainingSession);
    expect(store.session()).toBeNull();
    expect(disconnect).toHaveBeenCalledOnce();
  });

  it('keeps only the latest 60 points and ignores a late REST result after switching athletes', async () => {
    auth.logout();
    await auth.login('coach@example.test', testPassword);
    const connect = vi.spyOn(TestBed.inject(TrainingWebSocket), 'connect');
    vi.spyOn(api, 'current')
      .mockResolvedValueOnce(trainingSession)
      .mockResolvedValueOnce({ ...trainingSession, id: 22, athleteId: 3 });
    let resolve!: (samples: Awaited<ReturnType<TrainingSessionApi['measurements']>>) => void;
    vi.spyOn(api, 'measurements').mockReturnValueOnce(
      new Promise((done) => {
        resolve = done;
      }),
    );
    await store.open(athleteProfile);
    const sample = {
      sessionId: 21,
      athleteId: 2,
      sampleId: 'a',
      measurementId: 1,
      recordedAt: trainingSession.asOf,
      receivedAt: trainingSession.asOf,
      heartRateBpm: 120,
      speedMps: 2,
      distanceM: 3,
    };
    const receive = connect.mock.calls[0][2];
    for (let i = 61; i > 0; i--) receive({ ...sample, sampleId: String(i), measurementId: i });
    expect(store.samples()).toHaveLength(60);
    expect(store.samples()[0].measurementId).toBe(2);
    await store.open({ ...athleteProfile, id: 3 });
    resolve([sample]);
    receive(sample);
    await Promise.resolve();
    expect(store.samples()).toEqual([]);
    expect(store.session()?.id).toBe(22);
  });

  it('merges live and restored alerts, clears the warning on recovery and ignores late alerts', async () => {
    const connect = vi.spyOn(TestBed.inject(TrainingWebSocket), 'connect');
    vi.spyOn(api, 'current').mockResolvedValue(trainingSession);
    await store.open(athleteProfile);
    const [, update, receive, reconnect, notify] = connect.mock.calls[0];
    const alert = {
      alertId: 1,
      athleteId: 2,
      sessionId: 21,
      measurementId: 1,
      thresholdBpm: 170,
      heartRateBpm: 175,
      recordedAt: trainingSession.asOf,
      createdAt: trainingSession.asOf,
    };
    notify(alert);
    notify(alert);
    notify({ ...alert, athleteId: 3, alertId: 3 });
    expect(store.warning()).toMatchObject({ bpm: 175, live: true });
    const sample = {
      ...alert,
      sampleId: 'a',
      speedMps: 2,
      distanceM: 3,
      receivedAt: alert.createdAt,
    };
    receive(sample);
    vi.spyOn(api, 'alerts').mockResolvedValue([alert]);
    reconnect();
    await vi.waitFor(() => expect(store.loading()).toBe(false));
    expect(store.alerts()).toEqual([alert]);
    receive({
      ...sample,
      sampleId: 'b',
      measurementId: 2,
      recordedAt: '2026-01-01T10:00:02Z',
      heartRateBpm: 170,
    });
    notify({ ...alert, alertId: 2 });
    expect(store.warning()).toBeNull();
    expect(store.alerts()).toHaveLength(2);
    update({ ...trainingSession, state: 'COMPLETED' });
    expect(store.warning()).toBeNull();
    store.close();
    notify(alert);
    expect(store.alerts()).toEqual([]);
  });
});
