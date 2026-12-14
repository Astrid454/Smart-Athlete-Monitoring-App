import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API_BASE_URL } from './api-config';
import { httpStatus } from './api-error';

export interface AthleteProfile {
  readonly id: number;
  readonly coachId: number;
  readonly fullName: string;
  readonly email: string;
  readonly heartRateThresholdBpm: number;
  readonly enabled: boolean;
  readonly createdAt: string;
}

export interface AthletePage {
  readonly content: readonly AthleteProfile[];
  readonly page: number;
  readonly size: number;
  readonly totalElements: number;
  readonly totalPages: number;
  readonly ongoingAthleteIds: readonly number[];
}

export type AthleteChanges = Pick<AthleteProfile, 'fullName' | 'email' | 'heartRateThresholdBpm'>;
type CreateAthlete = AthleteChanges & { readonly password: string };

export class AthleteEmailTaken extends Error {}

@Injectable({ providedIn: 'root' })
export class AthleteApi {
  private readonly http = inject(HttpClient);
  private readonly url = inject(API_BASE_URL) + '/athletes';

  list(page = 0, size = 20, enabled?: boolean): Promise<AthletePage> {
    let params = new HttpParams().set('page', page).set('size', size);
    if (enabled !== undefined) params = params.set('enabled', enabled);
    return firstValueFrom(this.http.get<AthletePage>(this.url, { params }));
  }

  async profile(id: number): Promise<AthleteProfile | null> {
    if (!Number.isSafeInteger(id) || id < 1) return null;
    try {
      return await firstValueFrom(this.http.get<AthleteProfile>(this.url + '/' + id));
    } catch (error) {
      if (httpStatus(error) === 404) return null;
      throw error;
    }
  }

  self(): Promise<AthleteProfile> {
    return firstValueFrom(this.http.get<AthleteProfile>(this.url + '/me'));
  }

  create(changes: AthleteChanges, password: string): Promise<AthleteProfile> {
    const body: CreateAthlete = { ...changes, password };
    return this.save(firstValueFrom(this.http.post<AthleteProfile>(this.url, body)));
  }

  update(id: number, changes: AthleteChanges): Promise<AthleteProfile> {
    return this.save(firstValueFrom(this.http.put<AthleteProfile>(this.url + '/' + id, changes)));
  }

  deactivate(id: number): Promise<void> {
    return firstValueFrom(this.http.delete<void>(this.url + '/' + id));
  }

  private async save(request: Promise<AthleteProfile>): Promise<AthleteProfile> {
    try {
      return await request;
    } catch (error) {
      if (httpStatus(error) === 409) throw new AthleteEmailTaken();
      throw error;
    }
  }
}
