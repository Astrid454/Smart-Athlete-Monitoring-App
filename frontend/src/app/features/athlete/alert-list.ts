import { DatePipe } from '@angular/common';
import { Component, input } from '@angular/core';
import { HeartRateAlert } from '../../core/api/training-session-api';

@Component({
  selector: 'app-alert-list',
  imports: [DatePipe],
  templateUrl: './alert-list.html',
  styleUrl: './training-alerts.scss',
})
export class AlertList {
  readonly timezone = input<string>();
  readonly alerts = input.required<readonly HeartRateAlert[]>();
}
