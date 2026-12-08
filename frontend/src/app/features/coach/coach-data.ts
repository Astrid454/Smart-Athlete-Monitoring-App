import { InjectionToken } from '@angular/core';

export interface AthleteProfile {
  readonly id: number;
  readonly coachId: number;
  readonly fullName: string;
  readonly email: string;
  readonly heartRateThresholdBpm: number;
  readonly enabled: boolean;
}

export type TrainingStatus = 'Active' | 'Paused' | 'No session';

export interface AthleteActivity {
  readonly athleteId: number;
  readonly status: 'Active' | 'Paused';
}

export interface AthleteAlert {
  readonly athleteId: number;
  readonly recordedAt: string;
  readonly heartRateBpm: number;
}

export interface CoachOverview {
  readonly athletes: readonly AthleteProfile[];
  readonly sessions: readonly AthleteActivity[];
  readonly alerts: readonly AthleteAlert[];
}

export type AthleteChanges = Pick<AthleteProfile, 'fullName' | 'email' | 'heartRateThresholdBpm'>;

export interface CoachData {
  overview(coachId: number): Promise<CoachOverview>;
  profile(coachId: number, athleteId: number): Promise<AthleteProfile | null>;
  create(
    coachId: number,
    changes: AthleteChanges,
    initialPassword: string,
  ): Promise<AthleteProfile>;
  update(coachId: number, athleteId: number, changes: AthleteChanges): Promise<AthleteProfile>;
  deactivate(coachId: number, athleteId: number): Promise<AthleteProfile>;
}

export class AthleteEmailTaken extends Error {}

export const COACH_DATA = new InjectionToken<CoachData>('COACH_DATA');
