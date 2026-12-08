import { InjectionToken, Signal } from '@angular/core';

export const intensities = ['RESTING', 'WALKING', 'JOGGING', 'RUNNING'] as const;
export type Intensity = (typeof intensities)[number];
export type SessionState = 'ACTIVE' | 'PAUSED' | 'COMPLETED';

export interface Measurement {
  readonly recordedAt: string;
  readonly heartRateBpm: number;
  readonly speedMps: number;
  readonly distanceMetres: number;
}

export interface TrainingSession {
  readonly id: number;
  readonly state: SessionState;
  readonly intensity: Intensity;
  readonly startedAt: string;
  readonly completedAt: string | null;
  readonly activeDurationMs: number;
  readonly measurements: readonly Measurement[];
}

export interface TrainingProfile {
  readonly heartRateThresholdBpm: number;
}

export interface TrainingData {
  readonly session: Signal<TrainingSession | null>;
  profile(): Promise<TrainingProfile>;
  start(intensity: Intensity): Promise<void>;
  pause(): Promise<void>;
  resume(): Promise<void>;
  complete(): Promise<void>;
  setIntensity(intensity: Intensity): Promise<void>;
}

export const TRAINING_DATA = new InjectionToken<TrainingData>('TRAINING_DATA');
