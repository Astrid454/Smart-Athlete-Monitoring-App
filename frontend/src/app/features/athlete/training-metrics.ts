import { DecimalPipe } from '@angular/common';
import { Component, computed, input } from '@angular/core';
import { DemoMeasurement } from './mock-measurements';

export function formatDuration(ms: number): string {
  const seconds = Math.floor(ms / 1_000);
  return [Math.floor(seconds / 3_600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((part) => String(part).padStart(2, '0'))
    .join(':');
}

@Component({
  selector: 'app-metric-card',
  template: `
    <div class="card">
      <dt>{{ label() }}</dt>
      <dd>
        {{ value() ?? 'No data' }}
        @if (value() !== null && unit()) {
          <small>{{ unit() }}</small>
        }
      </dd>
    </div>
  `,
  styles: `
    .card {
      height: 100%;
      padding: 1rem;
    }
    dt {
      color: var(--muted);
    }
    dd {
      margin: 0.25rem 0 0;
      font-size: clamp(1.2rem, 3vw, 1.8rem);
      font-weight: 700;
    }
    small {
      font-size: 0.85rem;
      font-weight: 500;
    }
  `,
})
export class MetricCard {
  readonly label = input.required<string>();
  readonly value = input.required<string | number | null>();
  readonly unit = input('');
}

@Component({
  selector: 'app-training-metrics',
  imports: [DecimalPipe, MetricCard],
  template: `
    <dl>
      <app-metric-card
        label="Simulated heart rate"
        [value]="latest()?.heartRateBpm ?? null"
        unit="BPM"
      />
      <app-metric-card label="Simulated speed" [value]="speedKmh() | number: '1.1-1'" unit="km/h" />
      <app-metric-card
        label="Simulated distance"
        [value]="distanceKm() | number: '1.2-3'"
        unit="km"
      />
      <app-metric-card label="Active duration" [value]="duration()" />
    </dl>
  `,
  styles: `
    dl {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 9rem), 1fr));
      gap: 0.75rem;
      margin: 0;
    }
  `,
})
export class TrainingMetrics {
  readonly samples = input.required<readonly DemoMeasurement[]>();
  readonly durationMs = input.required<number | null>();
  readonly latest = computed(() => this.samples().at(-1));
  readonly speedKmh = computed(() => {
    const latest = this.latest();
    return latest ? latest.speedMps * 3.6 : null;
  });
  readonly distanceKm = computed(() => {
    const latest = this.latest();
    return latest ? latest.distanceMetres / 1_000 : null;
  });
  readonly duration = computed(() => {
    const ms = this.durationMs();
    return ms === null ? null : formatDuration(ms);
  });
}
