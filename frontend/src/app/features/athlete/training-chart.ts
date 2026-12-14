import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, computed, input } from '@angular/core';

export interface ChartPoint {
  readonly recordedAt: string;
  readonly value: number;
}

@Component({
  selector: 'app-training-chart',
  imports: [DatePipe, DecimalPipe],
  template: `
    <figure class="card">
      <figcaption>{{ label() }} ({{ unit() }}) {{ timezone() }}</figcaption>
      @if (plot(); as chart) {
        <svg viewBox="0 0 400 180" aria-hidden="true">
          <path d="M48 18V142H380 M48 80H380" class="grid-lines" />
          <text x="42" y="23" text-anchor="end">{{ chart.max }}</text>
          <text x="42" y="146" text-anchor="end">0</text>
          <polyline [attr.points]="chart.line" />
          <circle [attr.cx]="chart.lastX" [attr.cy]="chart.lastY" r="4" />
          <text x="48" y="170">{{ chart.first.recordedAt | date: 'HH:mm:ss' : timezone() }}</text>
          @if (chart.first !== chart.last) {
            <text x="380" y="170" text-anchor="end">
              {{ chart.last.recordedAt | date: 'HH:mm:ss' : timezone() }}
            </text>
          }
        </svg>
        <p class="muted">
          Latest {{ chart.last.value | number: '1.0-1' }} {{ unit() }} · Range
          {{ chart.minValue | number: '1.0-1' }}–{{ chart.maxValue | number: '1.0-1' }} {{ unit() }}
        </p>
      } @else {
        <p class="muted">No measurements yet.</p>
      }
    </figure>
  `,
  styles: `
    figure {
      height: 100%;
      margin: 0;
      padding: 1rem;
      min-width: 0;
    }
    figcaption {
      font-weight: 700;
    }
    p {
      margin: 0.5rem 0 0;
    }
    svg {
      display: block;
      width: 100%;
      margin-top: 0.75rem;
    }
    .grid-lines {
      fill: none;
      stroke: var(--muted);
      opacity: 0.5;
    }
    text {
      fill: var(--text);
      font-size: 15px;
    }
    polyline {
      fill: none;
      stroke: var(--chart-color, var(--secondary));
      stroke-width: 2.5;
      stroke-linejoin: round;
    }
    circle {
      fill: var(--chart-color, var(--secondary));
    }
  `,
})
export class TrainingChart {
  readonly timezone = input<string>();
  readonly label = input.required<string>();
  readonly unit = input.required<string>();
  readonly points = input.required<readonly ChartPoint[]>();

  readonly plot = computed(() => {
    const points = this.points();
    const first = points[0];
    const last = points.at(-1);
    if (!first || !last) return null;

    const values = points.map((point) => point.value);
    const minValue = Math.min(...values);
    const maxValue = Math.max(...values);
    const max = Math.max(10, Math.ceil(maxValue / 10) * 10);
    const start = Date.parse(first.recordedAt);
    const span = Math.max(1, Date.parse(last.recordedAt) - start);
    const coordinates = points.map(({ recordedAt, value }) => ({
      x: 48 + ((Date.parse(recordedAt) - start) / span) * 332,
      y: 142 - (value / max) * 124,
    }));
    const lastPoint = coordinates[coordinates.length - 1];

    return {
      first,
      last,
      max,
      minValue,
      maxValue,
      lastX: lastPoint.x,
      lastY: lastPoint.y,
      line: coordinates.map(({ x, y }) => x + ',' + y).join(' '),
    };
  });
}
