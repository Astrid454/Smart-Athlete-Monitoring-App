import { Component, computed, inject, resource } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AthleteApi } from '../../core/api/athlete-api';
import { apiErrorMessage } from '../../core/api/api-error';
import { LoadState } from '../../shared/load-state';
import { RouteFocus } from '../../shared/route-focus';
import { TrainingSessionPanel } from './training-session-panel';

@Component({
  imports: [RouterLink, LoadState, RouteFocus, TrainingSessionPanel],
  templateUrl: './athlete-dashboard.html',
  styleUrl: './athlete.scss',
})
export class AthleteDashboard {
  private readonly api = inject(AthleteApi);
  readonly profile = resource({ loader: () => this.api.self() });
  readonly error = computed(() =>
    apiErrorMessage(this.profile.error(), 'Could not load athlete profile. Please try again.'),
  );
}
