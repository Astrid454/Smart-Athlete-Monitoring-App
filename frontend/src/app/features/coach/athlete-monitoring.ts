import { DatePipe } from '@angular/common';
import { Component, computed, inject, resource } from '@angular/core';
import { RouterLink } from '@angular/router';
import { RouteFocus } from '../../shared/route-focus';
import { COACH_DATA } from './coach-data';
import { recentAlerts, routeAthleteId, signedInCoachId, trainingStatus } from './coach-view';
import { LoadState } from '../../shared/load-state';

@Component({
  imports: [DatePipe, RouterLink, RouteFocus, LoadState],
  styleUrl: './coach.scss',
  template: `
    <a routerLink="/coach/athletes">Back to athletes</a>
    <header class="page-header"><h1 appRouteFocus>Athlete monitoring</h1></header>
    <app-load-state
      subject="monitoring preview"
      [loading]="overview.isLoading()"
      [failed]="!!overview.error()"
      (retry)="overview.reload()"
    />
    @if (!overview.isLoading() && overview.hasValue()) {
      @if (preview(); as athlete) {
        <section class="card">
          <h2>{{ athlete.name }}</h2>
          <p class="muted">Demo preview · Sample data</p>
          <p>
            Training
            <span class="status" [class.training]="athlete.status === 'Active'">{{
              athlete.status
            }}</span>
          </p>
          <h2>Recent heart-rate alerts</h2>
          <ul class="activity-list">
            @for (alert of athlete.alerts; track alert.recordedAt) {
              <li>
                {{ alert.heartRateBpm }} bpm
                <time [attr.datetime]="alert.recordedAt">{{
                  alert.recordedAt | date: 'short'
                }}</time>
              </li>
            } @empty {
              <li class="muted">No alerts in the last 24 hours.</li>
            }
          </ul>
          <p><a [routerLink]="['/coach/athletes', athleteId()]">View athlete profile</a></p>
        </section>
      } @else {
        <p class="card">This athlete is unavailable.</p>
      }
    }
  `,
})
export class AthleteMonitoring {
  private readonly data = inject(COACH_DATA);
  private readonly coachId = signedInCoachId();
  readonly athleteId = routeAthleteId();
  readonly overview = resource({ loader: () => this.data.overview(this.coachId) });
  readonly preview = computed(() => {
    const overview = this.overview.value();
    const athlete = overview?.athletes.find(({ id }) => id === this.athleteId());
    if (!overview || !athlete) return null;
    return {
      name: athlete.fullName,
      status: trainingStatus(overview, athlete.id),
      alerts: recentAlerts(overview.alerts.filter((alert) => alert.athleteId === athlete.id)),
    };
  });
}
