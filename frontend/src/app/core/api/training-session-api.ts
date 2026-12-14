import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API_BASE_URL } from './api-config';
import { httpStatus } from './api-error';

export const intensities = ['RESTING', 'WALKING', 'JOGGING', 'RUNNING'] as const;
export type Intensity = (typeof intensities)[number];
export type SessionState = 'ACTIVE' | 'PAUSED' | 'COMPLETED';
export type TrainingCommand = 'start' | 'pause' | 'resume' | 'complete';

export interface TrainingSession {
  readonly id: number;
  readonly athleteId: number;
  readonly state: SessionState;
  readonly intensity: Intensity;
  readonly startedAt: string;
  readonly completedAt: string | null;
  readonly thresholdBpm: number;
  readonly activeDurationMs: number;
  readonly asOf: string;
}

export interface HeartRateAlert {
  readonly alertId: number;
  readonly athleteId: number;
  readonly sessionId: number;
  readonly measurementId: number;
  readonly heartRateBpm: number;
  readonly thresholdBpm: number;
  readonly recordedAt: string;
  readonly createdAt: string;
}

export interface Measurement {
  readonly measurementId: number;
  readonly sampleId: string;
  readonly sessionId: number;
  readonly athleteId: number;
  readonly recordedAt: string;
  readonly receivedAt: string;
  readonly heartRateBpm: number;
  readonly speedMps: number;
  readonly distanceM: number;
}

export interface SessionDetailsResponse {
  session: TrainingSession;
  distanceM: number | null;
  averageHr: number | null;
  maximumHr: number | null;
  averageSpeedMps: number | null;
  points: Measurement[];
  alerts: HeartRateAlert[];
}

@Injectable({ providedIn: 'root' })
export class TrainingSessionApi {
  private readonly http = inject(HttpClient);
  private readonly base = inject(API_BASE_URL);
  private readonly options = { timeout: 10_000 };

  start(athleteId: number, intensity: Intensity): Promise<TrainingSession> {
    return firstValueFrom(
      this.http.post<TrainingSession>(this.athleteSessions(athleteId), { intensity }, this.options),
    );
  }

  async current(athleteId: number): Promise<TrainingSession | null> {
    try {
      return await firstValueFrom(
        this.http.get<TrainingSession>(this.athleteSessions(athleteId) + '/current', this.options),
      );
    } catch (error) {
      if (httpStatus(error) === 404) return null;
      throw error;
    }
  }

  get(sessionId: number): Promise<TrainingSession> {
    return firstValueFrom(this.http.get<TrainingSession>(this.session(sessionId), this.options));
  }

  alerts(athleteId: number): Promise<HeartRateAlert[]> {
    return firstValueFrom(
      this.http.get<HeartRateAlert[]>(
        this.base + '/athletes/' + athleteId + '/alerts',
        this.options,
      ),
    );
  }

  measurements(sessionId: number): Promise<Measurement[]> {
    return firstValueFrom(
      this.http.get<Measurement[]>(this.session(sessionId) + '/measurements', {
        ...this.options,
        params: { limit: 60 },
      }),
    );
  }

  transition(
    sessionId: number,
    command: Exclude<TrainingCommand, 'start'>,
  ): Promise<TrainingSession> {
    return firstValueFrom(
      this.http.post<TrainingSession>(this.session(sessionId) + '/' + command, null, this.options),
    );
  }

  setIntensity(sessionId: number, intensity: Intensity): Promise<TrainingSession> {
    return firstValueFrom(
      this.http.put<TrainingSession>(
        this.session(sessionId) + '/intensity',
        { intensity },
        this.options,
      ),
    );
  }

  history(athleteId: number, page: number, from: string, to: string) {
    const params = { page, ...(from && { from }), ...(to && { to }) };
    return firstValueFrom(
      this.http.get<{ sessions: TrainingSession[]; hasNext: boolean }>(
        this.athleteSessions(athleteId) + '/history',
        { ...this.options, params },
      ),
    );
  }

  details(athleteId: number, sessionId: number) {
    return firstValueFrom(
      this.http.get<SessionDetailsResponse>(
        this.athleteSessions(athleteId) + '/history/' + sessionId,
        this.options,
      ),
    );
  }

  private athleteSessions(athleteId: number): string {
    return this.base + '/athletes/' + athleteId + '/sessions';
  }

  private session(sessionId: number): string {
    return this.base + '/training-sessions/' + sessionId;
  }
}
