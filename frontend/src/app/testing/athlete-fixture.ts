import { Provider } from '@angular/core';
import {
  AthleteApi,
  AthleteChanges,
  AthleteEmailTaken,
  AthleteProfile,
} from '../core/api/athlete-api';
import { athlete } from './auth-fixture';

export const athleteProfile: AthleteProfile = {
  id: athlete.id,
  email: athlete.email,
  fullName: athlete.fullName,
  coachId: 1,
  enabled: true,
  heartRateThresholdBpm: 170,
  createdAt: '2026-01-01T10:00:00Z',
};

export function provideTestAthletes(): Provider {
  const profiles: AthleteProfile[] = [
    athleteProfile,
    { ...athleteProfile, id: 3, fullName: 'Riley Chen', email: 'riley@example.test' },
    {
      ...athleteProfile,
      id: 4,
      fullName: 'Morgan Diaz',
      email: 'morgan@example.test',
      enabled: false,
    },
  ];

  function normalize(changes: AthleteChanges, id?: number): AthleteChanges {
    const email = changes.email.toLowerCase();
    if (profiles.some((profile) => profile.email === email && profile.id !== id)) {
      throw new AthleteEmailTaken();
    }
    return { ...changes, email };
  }

  return {
    provide: AthleteApi,
    useValue: {
      async list(page = 0, size = 20, enabled?: boolean) {
        const results = profiles.filter(
          (profile) => enabled === undefined || profile.enabled === enabled,
        );
        return {
          content: results.slice(page * size, (page + 1) * size),
          page,
          size,
          totalElements: results.length,
          ongoingAthleteIds: [],
          totalPages: Math.ceil(results.length / size),
        };
      },
      async profile(id: number) {
        return profiles.find((profile) => profile.id === id) ?? null;
      },
      async self() {
        return athleteProfile;
      },
      async create(changes: AthleteChanges) {
        const profile = { ...athleteProfile, ...normalize(changes), id: profiles.length + 2 };
        profiles.push(profile);
        return profile;
      },
      async update(id: number, changes: AthleteChanges) {
        const index = profiles.findIndex((profile) => profile.id === id);
        const profile = { ...profiles[index], ...normalize(changes, id) };
        profiles[index] = profile;
        return profile;
      },
      async deactivate(id: number) {
        const index = profiles.findIndex((profile) => profile.id === id);
        profiles[index] = { ...profiles[index], enabled: false };
      },
    },
  };
}
