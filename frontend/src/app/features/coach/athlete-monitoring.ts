import { Component, computed, inject, resource } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AthleteApi } from '../../core/api/athlete-api';
import { apiErrorMessage } from '../../core/api/api-error';
import { LoadState } from '../../shared/load-state';
import { RouteFocus } from '../../shared/route-focus';
import { TrainingSessionPanel } from '../athlete/training-session-panel';
import { TrainingSessionStore } from '../athlete/training-session-store';
import { routeAthleteId } from './coach-view';

@Component({
  imports: [RouterLink, RouteFocus, LoadState, TrainingSessionPanel],
  providers: [TrainingSessionStore],
  styleUrl: './coach.scss',
  template: `
    <a routerLink="/coach/athletes">Back to athletes</a>
    <header class="page-header"><h1 appRouteFocus>Athlete monitoring</h1></header>
    <app-load-state
      subject="athlete profile"
      [loading]="profile.isLoading()"
      [failed]="!!profile.error()"
      [message]="error()"
      (retry)="profile.reload()"
    />
    @if (profile.hasValue()) {
      @if (profile.value(); as athlete) {
        <div class="monitoring-sections">
          <section class="card">
            <h2>{{ athlete.fullName }}</h2>
            <a [routerLink]="['/coach/athletes', athlete.id]">View athlete profile</a>
          </section>
          @if (athlete.id === athleteId()) {
            <app-training-session-panel [athlete]="athlete" />
          }
        </div>
      } @else {
        <p class="card">This athlete is unavailable.</p>
      }
    }
  `,
})
export class AthleteMonitoring {
  private readonly api = inject(AthleteApi);
  readonly athleteId = routeAthleteId();
  readonly profile = resource({
    params: () => this.athleteId(),
    loader: ({ params }) => (params === null ? Promise.resolve(null) : this.api.profile(params)),
  });
  readonly error = computed(() =>
    apiErrorMessage(this.profile.error(), 'Could not load the athlete profile. Please try again.'),
  );
}
