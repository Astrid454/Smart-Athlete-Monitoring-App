import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, computed, input } from '@angular/core';
import { formatDuration } from './training-metrics';
import { TrainingSession } from '../../core/api/training-session-api';
import { Measurement } from '../../core/api/training-session-api';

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
          <dt>Distance</dt>
          <dd>
            @if (distanceKm() !== null) {
              {{ distanceKm() | number: '1.2-3' }} km
            } @else {
              No data
            }
          </dd>
        </div>
        <div>
          <dt>Average HR (last {{ samples().length }} readings)</dt>
          <dd>
            {{ heartRate()?.average ?? 'No data' }}
            @if (heartRate()) {
              BPM
            }
          </dd>
        </div>
        <div>
          <dt>Peak HR (last {{ samples().length }} readings)</dt>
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
  readonly samples = input.required<readonly Measurement[]>();
  readonly duration = computed(() => formatDuration(this.session().activeDurationMs));
  readonly distanceKm = computed(() => {
    const latest = this.samples().at(-1);
    return latest ? latest.distanceM / 1_000 : null;
  });
  readonly heartRate = computed(() => {
    const samples = this.samples();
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
