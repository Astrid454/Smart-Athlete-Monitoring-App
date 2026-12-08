import { Component, computed, inject, signal } from '@angular/core';
import { RouteFocus } from '../../shared/route-focus';
import { SessionSummary } from './session-summary';
import { TrainingChart } from './training-chart';
import { IntensitySelector, TrainingCommand, TrainingControls } from './training-controls';
import { Intensity, TRAINING_DATA } from './training-data';
import { TrainingMetrics } from './training-metrics';

@Component({
  imports: [
    IntensitySelector,
    RouteFocus,
    SessionSummary,
    TrainingChart,
    TrainingControls,
    TrainingMetrics,
  ],
  templateUrl: './my-training.html',
  styleUrl: './athlete.scss',
})
export class MyTraining {
  private readonly data = inject(TRAINING_DATA);
  private readonly initialIntensity = signal<Intensity>('RESTING');
  readonly session = this.data.session;
  readonly state = computed(() => this.session()?.state ?? null);
  readonly intensity = computed(() => {
    const session = this.session();
    return session && session.state !== 'COMPLETED' ? session.intensity : this.initialIntensity();
  });
  readonly busy = signal(false);
  readonly error = signal('');
  private readonly samples = computed(() => this.session()?.measurements.slice(-60) ?? []);
  readonly heartRate = computed(() =>
    this.samples().map(({ recordedAt, heartRateBpm }) => ({ recordedAt, value: heartRateBpm })),
  );
  readonly speed = computed(() =>
    this.samples().map(({ recordedAt, speedMps }) => ({ recordedAt, value: speedMps * 3.6 })),
  );

  control(command: TrainingCommand): Promise<void> {
    return this.run(() =>
      command === 'start' ? this.data.start(this.initialIntensity()) : this.data[command](),
    );
  }

  selectIntensity(intensity: Intensity): void {
    if (this.state() === null || this.state() === 'COMPLETED') {
      this.initialIntensity.set(intensity);
      this.error.set('');
      return;
    }
    void this.run(() => this.data.setIntensity(intensity));
  }

  private async run(action: () => Promise<void>): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');

    try {
      await action();
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : 'Training action failed. Try again.');
    } finally {
      this.busy.set(false);
    }
  }
}
