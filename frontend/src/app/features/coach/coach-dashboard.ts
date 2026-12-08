import { Component, computed, inject, resource } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AthleteApi } from '../../core/api/athlete-api';
import { apiErrorMessage } from '../../core/api/api-error';
import { LoadState } from '../../shared/load-state';
import { RouteFocus } from '../../shared/route-focus';
import { SummaryCard } from './summary-card';
import { monitoringPreview } from './monitoring-preview';

@Component({
  imports: [RouterLink, RouteFocus, LoadState, SummaryCard],
  templateUrl: './coach-dashboard.html',
  styleUrl: './coach.scss',
})
export class CoachDashboard {
  private readonly api = inject(AthleteApi);
  readonly overview = resource({
    loader: async () => {
      const [enabled, disabled] = await Promise.all([
        this.api.list(0, 1, true),
        this.api.list(0, 1, false),
      ]);
      return { enabled: enabled.totalElements, disabled: disabled.totalElements };
    },
  });
  readonly error = computed(() =>
    apiErrorMessage(this.overview.error(), 'Could not load the dashboard. Please try again.'),
  );
  readonly preview = monitoringPreview;
}
