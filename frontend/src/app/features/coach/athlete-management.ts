import { Component, computed, inject, resource, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { RouteFocus } from '../../shared/route-focus';
import { AthleteList } from './athlete-list';
import { COACH_DATA } from './coach-data';
import { signedInCoachId, trainingStatus } from './coach-view';
import { DemoSports } from './demo-sports';
import { LoadState } from '../../shared/load-state';

@Component({
  imports: [AthleteList, LoadState, RouterLink, RouteFocus],
  templateUrl: './athlete-management.html',
  styleUrl: './coach.scss',
})
export class AthleteManagement {
  private readonly data = inject(COACH_DATA);
  private readonly sports = inject(DemoSports);
  private readonly coachId = signedInCoachId();
  readonly overview = resource({ loader: () => this.data.overview(this.coachId) });
  readonly search = signal('');
  readonly rows = computed(() => {
    const overview = this.overview.value();
    if (!overview) return [];
    const query = this.search().trim().toLowerCase();
    return overview.athletes
      .map((athlete) => ({
        athlete,
        sport: this.sports.get(athlete.id),
        training: trainingStatus(overview, athlete.id),
      }))
      .filter(
        ({ athlete, sport }) =>
          athlete.fullName.toLowerCase().includes(query) || sport.toLowerCase().includes(query),
      );
  });
}
