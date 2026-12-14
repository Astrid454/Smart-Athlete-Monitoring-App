import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, inject, resource } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TrainingSessionApi } from '../../core/api/training-session-api';
import { LoadState } from '../../shared/load-state';
import { RouteFocus } from '../../shared/route-focus';
import { AlertList } from '../athlete/alert-list';
import { TrainingChart } from '../athlete/training-chart';
import { formatDuration, MetricCard } from '../athlete/training-metrics';
import { historyRoute } from './history-route';

@Component({
  imports: [
    RouterLink,
    DatePipe,
    DecimalPipe,
    LoadState,
    RouteFocus,
    AlertList,
    TrainingChart,
    MetricCard,
  ],
  templateUrl: './session-details.html',
  styleUrl: './history.scss',
})
export class SessionDetails {
  private readonly api = inject(TrainingSessionApi);
  private readonly context = historyRoute();
  readonly formatDuration = formatDuration;
  readonly details = resource({
    params: () => ({ athlete: this.context.athleteId(), id: this.context.sessionId() }),
    loader: async ({ params }) => {
      const data = await this.api.details(params.athlete, params.id);
      return {
        ...data,
        heart: data.points.map((p) => ({ recordedAt: p.recordedAt, value: p.heartRateBpm })),
        speed: data.points.map((p) => ({ recordedAt: p.recordedAt, value: p.speedMps * 3.6 })),
      };
    },
  });
}
