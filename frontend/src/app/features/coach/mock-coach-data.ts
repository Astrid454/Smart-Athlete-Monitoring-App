import { Injectable } from '@angular/core';
import { AthleteEmailTaken } from './coach-data';
import type {
  AthleteActivity,
  AthleteAlert,
  AthleteChanges,
  AthleteProfile,
  CoachData,
  CoachOverview,
} from './coach-data';

@Injectable({ providedIn: 'root' })
export class MockCoachData implements CoachData {
  private nextId = 20;
  private profiles: AthleteProfile[] = [
    {
      id: 2,
      coachId: 1,
      fullName: 'Jamie Taylor',
      email: 'athlete@example.test',
      heartRateThresholdBpm: 170,
      enabled: true,
    },
    {
      id: 3,
      coachId: 1,
      fullName: 'Riley Chen',
      email: 'riley@example.test',
      heartRateThresholdBpm: 175,
      enabled: true,
    },
    {
      id: 4,
      coachId: 1,
      fullName: 'Morgan Diaz',
      email: 'morgan@example.test',
      heartRateThresholdBpm: 165,
      enabled: false,
    },
    {
      id: 12,
      coachId: 11,
      fullName: 'Sam Patel',
      email: 'sam@example.test',
      heartRateThresholdBpm: 180,
      enabled: true,
    },
  ];
  private readonly sessions: AthleteActivity[] = [
    { athleteId: 2, status: 'Active' },
    { athleteId: 3, status: 'Paused' },
    { athleteId: 12, status: 'Active' },
  ];
  private readonly alerts: AthleteAlert[] = [
    {
      athleteId: 2,
      recordedAt: new Date(Date.now() - 12 * 60_000).toISOString(),
      heartRateBpm: 179,
    },
    {
      athleteId: 3,
      recordedAt: new Date(Date.now() - 95 * 60_000).toISOString(),
      heartRateBpm: 181,
    },
  ];

  async overview(coachId: number): Promise<CoachOverview> {
    await this.delay();
    const athletes = this.profiles.filter((athlete) => athlete.coachId === coachId);
    const ids = new Set(athletes.map((athlete) => athlete.id));
    return {
      athletes,
      sessions: this.sessions.filter((session) => ids.has(session.athleteId)),
      alerts: this.alerts.filter((alert) => ids.has(alert.athleteId)),
    };
  }

  async profile(coachId: number, athleteId: number): Promise<AthleteProfile | null> {
    await this.delay();
    return this.find(coachId, athleteId) ?? null;
  }

  async create(coachId: number, changes: AthleteChanges): Promise<AthleteProfile> {
    await this.delay();
    const athlete = { ...this.normalized(changes), id: this.nextId++, coachId, enabled: true };
    this.profiles.push(athlete);
    return athlete;
  }

  async update(
    coachId: number,
    athleteId: number,
    changes: AthleteChanges,
  ): Promise<AthleteProfile> {
    await this.delay();
    return this.replace(coachId, athleteId, this.normalized(changes, athleteId));
  }

  async deactivate(coachId: number, athleteId: number): Promise<AthleteProfile> {
    await this.delay();
    return this.replace(coachId, athleteId, { enabled: false });
  }

  private find(coachId: number, athleteId: number): AthleteProfile | undefined {
    return this.profiles.find((athlete) => athlete.coachId === coachId && athlete.id === athleteId);
  }

  private replace(
    coachId: number,
    athleteId: number,
    changes: Partial<AthleteProfile>,
  ): AthleteProfile {
    const current = this.find(coachId, athleteId);
    if (!current) throw new Error('Athlete is unavailable.');
    const updated = { ...current, ...changes };
    this.profiles[this.profiles.indexOf(current)] = updated;
    return updated;
  }

  private normalized(changes: AthleteChanges, athleteId?: number): AthleteChanges {
    const email = changes.email.trim().toLowerCase();
    if (
      email === 'coach@example.test' ||
      this.profiles.some((athlete) => athlete.id !== athleteId && athlete.email === email)
    ) {
      throw new AthleteEmailTaken();
    }
    return { ...changes, email, fullName: changes.fullName.trim() };
  }

  private delay(): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, 180));
  }
}
