import { Component, inject, resource } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth';
import { LoadState } from '../../shared/load-state';
import { RouteFocus } from '../../shared/route-focus';
import { TRAINING_DATA } from './training-data';
import { TrainingMetrics } from './training-metrics';

@Component({
  imports: [RouterLink, LoadState, RouteFocus, TrainingMetrics],
  templateUrl: './athlete-dashboard.html',
  styleUrl: './athlete.scss',
})
export class AthleteDashboard {
  private readonly data = inject(TRAINING_DATA);
  readonly user = inject(AuthService).user;
  readonly profile = resource({ loader: () => this.data.profile() });
  readonly session = this.data.session;
}
