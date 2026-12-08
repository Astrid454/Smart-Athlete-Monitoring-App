import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, computed, input } from '@angular/core';
import { formatDuration } from './training-metrics';
import { TrainingSession } from './training-data';

@Component({
  selector: 'app-session-summary',
  imports: [DatePipe, DecimalPipe],
  template: `
    <section class="card">
      <h2>Session summary</h2>
      <p class="muted">Completed {{ session().completedAt | date: 'medium' }}</p>
      <dl>
        <div>
          <dt>Active duration</dt>
          <dd>{{ duration() }}</dd>
        </div>
        <div>
          <dt>Total distance</dt>
          <dd>{{ distanceKm() | number: '1.2-3' }} km</dd>
        </div>
        <div>
          <dt>Average heart rate</dt>
          <dd>
            {{ heartRate()?.average ?? 'No data' }}
            @if (heartRate()) {
              BPM
            }
          </dd>
        </div>
        <div>
          <dt>Peak heart rate</dt>
          <dd>
            {{ heartRate()?.peak ?? 'No data' }}
            @if (heartRate()) {
              BPM
            }
          </dd>
        </div>
      </dl>
    </section>
  `,
  styles: `
    dl {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 9rem), 1fr));
      gap: 1rem;
      margin-bottom: 0;
    }
    dt {
      color: var(--muted);
    }
    dd {
      margin: 0;
      font-weight: 700;
    }
  `,
})
export class SessionSummary {
  readonly session = input.required<TrainingSession>();
  readonly duration = computed(() => formatDuration(this.session().activeDurationMs));
  readonly distanceKm = computed(
    () => (this.session().measurements.at(-1)?.distanceMetres ?? 0) / 1_000,
  );
  readonly heartRate = computed(() => {
    const samples = this.session().measurements;
    if (!samples.length) return null;

    let total = 0;
    let peak = 0;
    for (const sample of samples) {
      total += sample.heartRateBpm;
      peak = Math.max(peak, sample.heartRateBpm);
    }
    return { average: Math.round(total / samples.length), peak };
  });
}
