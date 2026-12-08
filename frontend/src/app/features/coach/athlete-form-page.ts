import { Component, computed, inject, resource } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { RouteFocus } from '../../shared/route-focus';
import { AthleteForm } from './athlete-form';
import { COACH_DATA } from './coach-data';
import { routeAthleteId, signedInCoachId } from './coach-view';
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
  private readonly data = inject(COACH_DATA);
  private readonly coachId = signedInCoachId();
  readonly athleteId = routeAthleteId();
  readonly isEditing = computed(() => this.athleteId() !== null);
  readonly profile = resource({
    params: () => this.athleteId() ?? undefined,
    loader: ({ params }) => this.data.profile(this.coachId, params),
  });

  showProfile(id: number, created: boolean): void {
    void this.router.navigate(['/coach/athletes', id], { state: { athleteSaved: id, created } });
  }
}
