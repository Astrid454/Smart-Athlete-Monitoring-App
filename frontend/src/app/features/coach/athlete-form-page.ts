import { Component, computed, inject, resource } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { RouteFocus } from '../../shared/route-focus';
import { AthleteForm } from './athlete-form';
import { AthleteApi } from '../../core/api/athlete-api';
import { apiErrorMessage } from '../../core/api/api-error';
import { routeAthleteId } from './coach-view';
import { LoadState } from '../../shared/load-state';

@Component({
  imports: [AthleteForm, LoadState, RouterLink, RouteFocus],
  styleUrl: './coach.scss',
  template: `
    <a [routerLink]="['/coach/athletes']"> Back to athletes </a>
    <header class="page-header">
      <h1 appRouteFocus>{{ isEditing() ? 'Edit athlete' : 'Add athlete' }}</h1>
    </header>
    @if (!isEditing()) {
      <app-athlete-form [profile]="null" (saved)="showProfile($event, true)" />
    } @else {
      <app-load-state
        subject="athlete profile"
        [loading]="profile.isLoading()"
        [failed]="!!profile.error()"
        [message]="error()"
        (retry)="profile.reload()"
      />
      @if (!profile.isLoading() && profile.hasValue()) {
        @if (profile.value(); as athlete) {
          <app-athlete-form [profile]="athlete" (saved)="showProfile($event, false)" />
        } @else {
          <p class="card">This athlete is unavailable.</p>
        }
      }
    }
  `,
})
export class AthleteFormPage {
  private readonly router = inject(Router);
  private readonly data = inject(AthleteApi);
  readonly athleteId = routeAthleteId();
  readonly isEditing = computed(() => this.athleteId() !== null);
  readonly profile = resource({
    params: () => this.athleteId() ?? undefined,
    loader: ({ params }) => this.data.profile(params),
  });
  readonly error = computed(() =>
    apiErrorMessage(this.profile.error(), 'Could not load the athlete profile. Please try again.'),
  );

  showProfile(id: number, created: boolean): void {
    void this.router.navigate(['/coach/athletes', id], { state: { athleteSaved: id, created } });
  }
}
