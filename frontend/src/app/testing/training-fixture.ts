import { TrainingWebSocket } from '../core/websocket/training-websocket';
import { Provider, signal } from '@angular/core';
import { TrainingSession, TrainingSessionApi } from '../core/api/training-session-api';

export const trainingSession: TrainingSession = {
  id: 21,
  athleteId: 2,
  state: 'ACTIVE',
  intensity: 'WALKING',
  startedAt: '2026-01-01T10:00:00Z',
  completedAt: null,
  thresholdBpm: 170,
  activeDurationMs: 0,
  asOf: '2026-01-01T10:00:00Z',
};

export function provideTestTraining(): Provider[] {
  let session = trainingSession;
  let started = false;
  const states = { pause: 'PAUSED', resume: 'ACTIVE', complete: 'COMPLETED' } as const;
  const api: Pick<
    TrainingSessionApi,
    'alerts' | 'measurements' | 'start' | 'current' | 'get' | 'transition' | 'setIntensity'
  > = {
    async alerts() {
      return [];
    },
    async measurements() {
      return [];
    },
    async current(athleteId) {
      return started && session.athleteId === athleteId && session.state !== 'COMPLETED'
        ? session
        : null;
    },
    async start(athleteId, intensity) {
      started = true;
      session = { ...trainingSession, athleteId, intensity };
      return session;
    },
    async get() {
      return session;
    },
    async transition(_id, command) {
      session = {
        ...session,
        state: states[command],
        completedAt: command === 'complete' ? session.asOf : null,
      };
      return session;
    },
    async setIntensity(_id, intensity) {
      session = { ...session, intensity };
      return session;
    },
  };
  return [
    { provide: TrainingSessionApi, useValue: api },
    {
      provide: TrainingWebSocket,
      useValue: { status: signal('Disconnected'), connect() {}, disconnect() {}, watch() {} },
    },
  ];
}
