import { DatePipe } from '@angular/common';
import { Component, computed, inject, resource } from '@angular/core';
import { RouterLink } from '@angular/router';
import { RouteFocus } from '../../shared/route-focus';
import { COACH_DATA } from './coach-data';
import { recentAlerts, signedInCoachId } from './coach-view';
import { LoadState } from '../../shared/load-state';
import { SummaryCard } from './summary-card';

@Component({
  imports: [DatePipe, RouterLink, RouteFocus, LoadState, SummaryCard],
  templateUrl: './coach-dashboard.html',
  styleUrl: './coach.scss',
})
export class CoachDashboard {
  private readonly data = inject(COACH_DATA);
  private readonly coachId = signedInCoachId();
  readonly overview = resource({ loader: () => this.data.overview(this.coachId) });
  readonly enabledCount = computed(
    () => this.overview.value()?.athletes.filter((athlete) => athlete.enabled).length ?? 0,
  );
  readonly activeSessions = computed(() => {
    const overview = this.overview.value();
    return (
      overview?.athletes.filter((athlete) =>
        overview.sessions.some(
          (session) => session.athleteId === athlete.id && session.status === 'Active',
        ),
      ) ?? []
    );
  });
  readonly alerts = computed(() => {
    const overview = this.overview.value();
    if (!overview) return [];
    const names = new Map(overview.athletes.map((athlete) => [athlete.id, athlete.fullName]));
    return recentAlerts(overview.alerts).map((alert) => ({
      ...alert,
      name: names.get(alert.athleteId),
    }));
  });
}
