import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AthleteProfile } from '../../core/api/athlete-api';

@Component({
  selector: 'app-athlete-list',
  imports: [RouterLink],
  styleUrl: './coach.scss',
  template: `
    <ul class="athlete-list" aria-label="Assigned athletes">
      @for (athlete of rows(); track athlete.id) {
        <li class="card athlete-row">
          <h2>
            <a [routerLink]="['/coach/athletes', athlete.id]">{{ athlete.fullName }}</a>
          </h2>
          <dl class="facts">
            <div>
              <dt>Account</dt>
              <dd>
                <span class="status" [class.enabled]="athlete.enabled">{{
                  athlete.enabled ? 'Active' : 'Deactivated'
                }}</span>
              </dd>
            </div>
            @if (ongoingAthleteIds().includes(athlete.id)) {
              <div>
                <dt>Session</dt>
                <dd><span class="status ongoing">Training ongoing</span></dd>
              </div>
            }
          </dl>
          <a
            [routerLink]="['/coach/athletes', athlete.id, 'monitoring']"
            [attr.aria-label]="'Monitoring for ' + athlete.fullName"
            >Monitoring</a
          >
        </li>
      }
    </ul>
  `,
})
export class AthleteList {
  readonly ongoingAthleteIds = input.required<readonly number[]>();
  readonly rows = input.required<readonly AthleteProfile[]>();
}
