import { AlertList } from './alert-list';
import { DatePipe } from '@angular/common';
import { Component, inject, input } from '@angular/core';
import { TrainingSessionStore } from './training-session-store';

@Component({
  selector: 'app-training-alerts',
  imports: [DatePipe, AlertList],
  templateUrl: './training-alerts.html',
  styleUrl: './training-alerts.scss',
})
export class TrainingAlerts {
  readonly training = inject(TrainingSessionStore);
  readonly overview = input(false);
}
