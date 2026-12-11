import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { DemoMeasurement, mockMeasurement, sampleIntervalMs } from './mock-measurements';
import { TrainingSessionStore } from './training-session-store';

@Injectable()
export class DemoTrainingMeasurements {
  private readonly training = inject(TrainingSessionStore);
  private readonly sessionId = computed(() => this.training.session()?.id ?? null);
  private readonly active = computed(() => this.training.session()?.state === 'ACTIVE');
  private readonly buffer = signal<{
    sessionId: number;
    samples: readonly DemoMeasurement[];
  } | null>(null);

  readonly samples = computed(() => {
    const buffer = this.buffer();
    return buffer?.sessionId === this.sessionId() ? buffer.samples : [];
  });

  constructor() {
    effect((onCleanup) => {
      const sessionId = this.sessionId();
      if (untracked(this.buffer)?.sessionId !== sessionId) this.buffer.set(null);
      if (sessionId === null || !this.active()) return;
      const timer = setInterval(() => {
        const session = this.training.session();
        if (session?.id !== sessionId || session.state !== 'ACTIVE') return;
        const samples = this.samples();
        const next = mockMeasurement(session.intensity, Date.now(), sampleIntervalMs, samples);
        this.buffer.set({ sessionId, samples: [...samples, next] });
      }, sampleIntervalMs);
      onCleanup(() => clearInterval(timer));
    });
  }
}
