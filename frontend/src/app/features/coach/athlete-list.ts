import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AthleteProfile, TrainingStatus } from './coach-data';

export interface AthleteRow {
  readonly athlete: AthleteProfile;
  readonly sport: string;
  readonly training: TrainingStatus;
}

@Component({
  selector: 'app-athlete-list',
  imports: [RouterLink],
  styleUrl: './coach.scss',
  template: `
    <ul class="athlete-list" aria-label="Assigned athletes">
      @for (row of rows(); track row.athlete.id) {
        <li class="card athlete-row">
          <h2>
            <a [routerLink]="['/coach/athletes', row.athlete.id]">{{ row.athlete.fullName }}</a>
          </h2>
          <dl class="facts">
            <div>
              <dt>Sport (demo)</dt>
              <dd>{{ row.sport || 'Unspecified' }}</dd>
            </div>
            <div>
              <dt>Account</dt>
              <dd>
                <span class="status" [class.enabled]="row.athlete.enabled">{{
                  row.athlete.enabled ? 'Active' : 'Deactivated'
                }}</span>
              </dd>
            </div>
            <div>
              <dt>Training</dt>
              <dd>
                <span class="status" [class.training]="row.training === 'Active'">{{
                  row.training
                }}</span>
              </dd>
            </div>
          </dl>
          <a
            [routerLink]="['/coach/athletes', row.athlete.id, 'monitoring']"
            [attr.aria-label]="'Monitoring for ' + row.athlete.fullName"
            >Monitoring</a
          >
        </li>
      }
    </ul>
  `,
})
export class AthleteList {
  readonly rows = input.required<readonly AthleteRow[]>();
}
