import {
  Component,
  computed,
  DOCUMENT,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { AuthService } from '../../core/auth/auth';
import { AthleteProfile } from '../../core/api/athlete-api';
import { Intensity, TrainingCommand } from '../../core/api/training-session-api';
import { LoadState } from '../../shared/load-state';
import { SessionSummary } from './session-summary';
import { TrainingAlerts } from './training-alerts';
import { TrainingChart } from './training-chart';
import { IntensitySelector, TrainingControls } from './training-controls';
import { TrainingMetrics } from './training-metrics';
import { TrainingSessionStore } from './training-session-store';

@Component({
  selector: 'app-training-session-panel',
  imports: [
    IntensitySelector,
    LoadState,
    SessionSummary,
    TrainingAlerts,
    TrainingChart,
    TrainingControls,
    TrainingMetrics,
  ],
  templateUrl: './training-session-panel.html',
  styleUrl: './athlete.scss',
  host: { '(document:visibilitychange)': 'refreshVisible()' },
})
export class TrainingSessionPanel {
  private readonly auth = inject(AuthService);
  private readonly document = inject(DOCUMENT);
  readonly training = inject(TrainingSessionStore);
  readonly athlete = input.required<AthleteProfile>();
  readonly overview = input(false);
  private readonly initialIntensity = signal<Intensity>('RESTING');
  private readonly clock = signal(0);
  readonly session = this.training.session;
  readonly state = computed(() => this.session()?.state ?? null);
  readonly busy = computed(() => this.training.loading() || this.training.updating());
  readonly durationMs = computed(() => this.training.durationAt(this.clock()));
  readonly intensity = computed(() => {
    const session = this.session();
    return session && session.state !== 'COMPLETED' ? session.intensity : this.initialIntensity();
  });
  readonly samples = this.training.samples;

  readonly heartRate = computed(() =>
    this.samples().map(({ recordedAt, heartRateBpm }) => ({
      recordedAt,
      value: heartRateBpm,
    })),
  );
  readonly speed = computed(() =>
    this.samples().map(({ recordedAt, speedMps }) => ({ recordedAt, value: speedMps * 3.6 })),
  );

  constructor() {
    effect((onCleanup) => {
      const athlete = this.athlete();
      this.initialIntensity.set('RESTING');
      onCleanup(() => this.training.close());
      untracked(() => void this.training.open(athlete));
    });
    effect(() => {
      if (!this.auth.user()) untracked(() => this.training.close());
    });
    effect((onCleanup) => {
      if (this.state() !== 'ACTIVE') return;
      this.clock.set(performance.now());
      const timer = setInterval(() => this.clock.set(performance.now()), 250);
      onCleanup(() => clearInterval(timer));
    });
  }

  refreshVisible(): void {
    if (this.document.visibilityState === 'visible') void this.training.refresh();
  }

  control(command: TrainingCommand): void {
    void this.training.control(command, this.initialIntensity());
  }

  selectIntensity(intensity: Intensity): void {
    if (this.busy() || !this.training.ready() || !this.training.canTrain()) return;
    if (this.state() === null || this.state() === 'COMPLETED') {
      this.initialIntensity.set(intensity);
      return;
    }
    void this.training.setIntensity(intensity);
  }
}
