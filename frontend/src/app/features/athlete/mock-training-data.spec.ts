import { provideRouter } from '@angular/router';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { AuthService } from '../../core/auth/auth';
import { provideTestAuth, testPassword } from '../../testing/auth-fixture';
import { MockTrainingData } from './mock-training-data';

describe('MockTrainingData', () => {
  let data: MockTrainingData;
  let auth: AuthService;

  beforeEach(async () => {
    sessionStorage.clear();
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideTestAuth()] });
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T10:00:00Z'));
    auth = TestBed.inject(AuthService);
    await auth.login('athlete@example.test', testPassword);
    data = TestBed.inject(MockTrainingData);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
  });

  it('starts empty and rejects commands outside the lifecycle', async () => {
    expect(data.session()).toBeNull();
    await expect(data.pause()).rejects.toThrow();
    await expect(data.resume()).rejects.toThrow();
    await expect(data.complete()).rejects.toThrow();
    await expect(data.setIntensity('RUNNING')).rejects.toThrow();

    await data.start('WALKING');
    await expect(data.start('RUNNING')).rejects.toThrow();
    await expect(data.resume()).rejects.toThrow();
    await data.pause();
    await expect(data.pause()).rejects.toThrow();
    await expect(data.start('RUNNING')).rejects.toThrow();
    await data.complete();
    await expect(data.resume()).rejects.toThrow();
    await expect(data.complete()).rejects.toThrow();
    await expect(data.setIntensity('RUNNING')).rejects.toThrow();

    const completedId = data.session()?.id;
    await data.start('JOGGING');
    expect(data.session()).toMatchObject({
      state: 'ACTIVE',
      measurements: [],
      activeDurationMs: 0,
    });
    expect(data.session()?.id).not.toBe(completedId);
  });

  it('samples while active, excludes paused time and continues the same session', async () => {
    await data.start('RESTING');
    TestBed.tick();
    const id = data.session()?.id;
    vi.advanceTimersByTime(2_500);

    expect(data.session()?.measurements[0]).toMatchObject({
      speedMps: 0,
      distanceMetres: 0,
      heartRateBpm: 72,
    });

    await data.pause();
    TestBed.tick();
    vi.advanceTimersByTime(9_000);
    expect(data.session()).toMatchObject({ state: 'PAUSED', activeDurationMs: 2_500 });
    expect(data.session()?.measurements).toHaveLength(1);

    await data.setIntensity('RUNNING');
    await data.resume();
    TestBed.tick();
    vi.advanceTimersByTime(3_100);
    expect(data.session()?.measurements).toHaveLength(2);
    expect(data.session()?.measurements.at(-1)?.distanceMetres).toBeGreaterThan(0);
    expect(data.session()?.measurements.at(-1)?.heartRateBpm).toBeGreaterThan(72);

    await data.complete();
    TestBed.tick();
    vi.advanceTimersByTime(4_000);
    expect(data.session()).toMatchObject({ id, state: 'COMPLETED', activeDurationMs: 5_600 });
    expect(data.session()?.measurements).toHaveLength(2);
  });

  it('freezes duration when stopped from pause and clears state on sign-out', async () => {
    await data.start('WALKING');
    TestBed.tick();
    vi.advanceTimersByTime(300);
    await data.pause();
    vi.advanceTimersByTime(4_000);
    await data.complete();

    expect(data.session()).toMatchObject({ activeDurationMs: 300, state: 'COMPLETED' });
    auth.logout();
    TestBed.tick();
    expect(data.session()).toBeNull();
    await expect(data.start('WALKING')).rejects.toThrow();
    await auth.login('athlete@example.test', testPassword);
    expect(data.session()).toBeNull();
  });
});
