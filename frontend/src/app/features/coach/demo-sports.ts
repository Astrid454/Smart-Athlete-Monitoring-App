import { Injectable, signal } from '@angular/core';

// Optional presentation data for the demo. This map can be removed in SAM-10.
@Injectable({ providedIn: 'root' })
export class DemoSports {
  private readonly sports = signal<ReadonlyMap<number, string>>(
    new Map([
      [2, 'Running'],
      [3, 'Cycling'],
      [4, 'Swimming'],
    ]),
  );

  get(athleteId: number): string {
    return this.sports().get(athleteId) ?? '';
  }

  set(athleteId: number, sport: string): void {
    this.sports.update((current) => new Map(current).set(athleteId, sport.trim()));
  }
}
