import { Component, computed, inject, resource } from '@angular/core';
import { AthleteApi } from '../../core/api/athlete-api';
import { apiErrorMessage } from '../../core/api/api-error';
import { LoadState } from '../../shared/load-state';
import { RouteFocus } from '../../shared/route-focus';
import { TrainingSessionPanel } from './training-session-panel';

@Component({
  imports: [LoadState, RouteFocus, TrainingSessionPanel],
  templateUrl: './my-training.html',
  styleUrl: './athlete.scss',
})
export class MyTraining {
  private readonly athletes = inject(AthleteApi);
  readonly profile = resource({ loader: () => this.athletes.self() });
  readonly error = computed(() =>
    apiErrorMessage(this.profile.error(), 'Could not load athlete profile. Please try again.'),
  );
}
