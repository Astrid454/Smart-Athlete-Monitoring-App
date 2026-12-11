import { Intensity } from '../../core/api/training-session-api';

export interface DemoMeasurement {
  readonly recordedAt: string;
  readonly heartRateBpm: number;
  readonly speedMps: number;
  readonly distanceMetres: number;
}

export const sampleIntervalMs = 2_000;

const targets: Record<Intensity, { bpm: number; speed: number }> = {
  RESTING: { bpm: 72, speed: 0 },
  WALKING: { bpm: 95, speed: 1.4 },
  JOGGING: { bpm: 130, speed: 2.8 },
  RUNNING: { bpm: 162, speed: 4.2 },
};

export function mockMeasurement(
  intensity: Intensity,
  now: number,
  elapsedMs: number,
  samples: readonly DemoMeasurement[],
): DemoMeasurement {
  const target = targets[intensity];
  const variation = Math.sin(samples.length * 0.8);
  const speedMps = target.speed * (1 + 0.06 * variation);
  const distanceMetres = (samples.at(-1)?.distanceMetres ?? 0) + speedMps * (elapsedMs / 1_000);

  return {
    recordedAt: new Date(now).toISOString(),
    heartRateBpm: Math.round(target.bpm + 4 * variation),
    speedMps,
    distanceMetres,
  };
}
