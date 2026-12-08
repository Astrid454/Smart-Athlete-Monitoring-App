import { computed, effect, inject, Injectable, signal } from '@angular/core';
import { AuthService, AuthUser } from '../../core/auth/auth';
import { mockMeasurement, sampleIntervalMs } from './mock-measurements';
import {
  intensities,
  Intensity,
  SessionState,
  TrainingData,
  TrainingSession,
} from './training-data';

@Injectable({ providedIn: 'root' })
export class MockTrainingData implements TrainingData {
  private readonly auth = inject(AuthService);
  private readonly stored = signal<TrainingSession | null>(null);
  private readonly owner = signal<AuthUser | null>(null);
  private activeSince = 0;
  private accumulatedMs = 0;
  private lastSampleAt = 0;
  private nextId = 1;

  readonly session = computed(() => (this.owner() === this.auth.user() ? this.stored() : null));
  private readonly activeId = computed(() => {
    const session = this.session();
    return session?.state === 'ACTIVE' ? session.id : null;
  });

  constructor() {
    effect((onCleanup) => {
      const sessionId = this.activeId();
      if (sessionId === null) return;

      const timer = setInterval(() => {
        const session = this.session();
        if (session?.id !== sessionId || session.state !== 'ACTIVE') return;
        const now = Date.now();
        const elapsedMs = now - this.lastSampleAt;
        const activeDurationMs = this.activeDuration(now);
        if (elapsedMs < sampleIntervalMs) {
          this.stored.set({ ...session, activeDurationMs });
          return;
        }

        this.lastSampleAt = now;
        this.stored.set({
          ...session,
          activeDurationMs,
          measurements: [
            ...session.measurements,
            mockMeasurement(session.intensity, now, elapsedMs, session.measurements),
          ],
        });
      }, 1_000);

      onCleanup(() => clearInterval(timer));
    });

    effect(() => {
      if (this.owner() && this.owner() !== this.auth.user()) {
        this.stored.set(null);
        this.owner.set(null);
      }
    });
  }

  async profile() {
    const user = this.requireAthlete();
    await new Promise<void>((resolve) => setTimeout(resolve, 180));
    if (this.auth.user() !== user) throw new Error('Athlete profile is unavailable.');
    return { heartRateThresholdBpm: 170 };
  }

  async start(intensity: Intensity): Promise<void> {
    const user = this.requireAthlete();
    this.requireIntensity(intensity);
    const current = this.session();

    if (current && current.state !== 'COMPLETED') {
      throw new Error('Finish the current session before starting another.');
    }

    const now = Date.now();
    this.accumulatedMs = 0;
    this.activeSince = now;
    this.lastSampleAt = now;
    this.owner.set(user);
    this.stored.set({
      id: this.nextId++,
      state: 'ACTIVE',
      intensity,
      startedAt: new Date(now).toISOString(),
      completedAt: null,
      activeDurationMs: 0,
      measurements: [],
    });
  }

  async pause(): Promise<void> {
    const session = this.requireSession('ACTIVE');
    this.accumulatedMs = this.activeDuration(Date.now());
    this.stored.set({ ...session, state: 'PAUSED', activeDurationMs: this.accumulatedMs });
  }

  async resume(): Promise<void> {
    const session = this.requireSession('PAUSED');
    this.activeSince = Date.now();
    this.lastSampleAt = this.activeSince;
    this.stored.set({ ...session, state: 'ACTIVE' });
  }

  async complete(): Promise<void> {
    const session = this.requireSession('ACTIVE', 'PAUSED');
    const now = Date.now();
    this.stored.set({
      ...session,
      state: 'COMPLETED',
      completedAt: new Date(now).toISOString(),
      activeDurationMs: session.state === 'ACTIVE' ? this.activeDuration(now) : this.accumulatedMs,
    });
  }

  async setIntensity(intensity: Intensity): Promise<void> {
    const session = this.requireSession('ACTIVE', 'PAUSED');
    this.requireIntensity(intensity);
    this.stored.set({ ...session, intensity });
  }

  private activeDuration(now: number): number {
    return this.accumulatedMs + Math.max(0, now - this.activeSince);
  }

  private requireAthlete(): AuthUser {
    const user = this.auth.user();
    if (user?.role !== 'ATHLETE') throw new Error('Sign in as an athlete to access training.');
    return user;
  }

  private requireSession(...states: SessionState[]): TrainingSession {
    this.requireAthlete();
    const session = this.session();
    if (!session || !states.includes(session.state)) {
      throw new Error('This action is unavailable for the current training session.');
    }
    return session;
  }

  private requireIntensity(intensity: Intensity): void {
    if (!intensities.includes(intensity)) throw new Error('Select a valid training intensity.');
  }
}
