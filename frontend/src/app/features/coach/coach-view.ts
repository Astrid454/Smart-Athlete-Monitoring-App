import { inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { map } from 'rxjs';
import { AuthService } from '../../core/auth/auth';
import { AthleteAlert, CoachOverview, TrainingStatus } from './coach-data';

export function signedInCoachId(): number {
  const user = inject(AuthService).user();
  if (user?.role !== 'COACH') throw new Error('Coach access is required.');
  return user.id;
}

export function routeAthleteId() {
  const route = inject(ActivatedRoute);
  return toSignal(
    route.paramMap.pipe(
      map((params) => {
        const id = params.get('id');
        return id === null ? null : /^\d+$/.test(id) ? Number(id) : NaN;
      }),
    ),
    {
      requireSync: true,
    },
  );
}

export function trainingStatus(overview: CoachOverview, athleteId: number): TrainingStatus {
  return (
    overview.sessions.find((session) => session.athleteId === athleteId)?.status ?? 'No session'
  );
}

export function recentAlerts(alerts: readonly AthleteAlert[]): AthleteAlert[] {
  const now = Date.now();
  const yesterday = now - 24 * 60 * 60_000;
  return alerts
    .filter((alert) => {
      const time = Date.parse(alert.recordedAt);
      return time >= yesterday && time <= now;
    })
    .sort((first, second) => Date.parse(second.recordedAt) - Date.parse(first.recordedAt));
}
