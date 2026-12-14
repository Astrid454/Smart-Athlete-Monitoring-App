import { DOCUMENT, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { Router } from '@angular/router';
import { httpStatus } from '../api/api-error';
import { AuthApi } from './auth-api';

export type Role = 'COACH' | 'ATHLETE';

export interface AuthUser {
  readonly id: number;
  readonly email: string;
  readonly fullName: string;
  readonly role: Role;
}

interface Session {
  readonly accessToken: string;
  readonly expiresAt: number;
}

const storageKey = 'sam.auth.session';

export function homeFor(role: Role): string {
  return role === 'COACH' ? '/coach' : '/athlete';
}

export function safeReturnUrl(value: string | null, role: Role): string {
  if (value) {
    const [path, filters, ...extra] = value.split('?');
    const history =
      role === 'ATHLETE'
        ? /^\/athlete\/history(?:\/[1-9]\d*)?$/
        : /^\/coach\/athletes\/[1-9]\d*\/history(?:\/[1-9]\d*)?$/;
    if (history.test(path) && !extra.length) {
      if (filters === undefined) return path;
      const seen = new Set<string>();
      for (const pair of filters.split('&')) {
        const match = /^(from|to)=(\d{4}-\d{2}-\d{2})$/.exec(pair);
        if (!match || seen.has(match[1])) return homeFor(role);
        const date = new Date(match[2]);
        if (
          !Number.isFinite(date.getTime()) ||
          date.toISOString().slice(0, 10) !== match[2] ||
          date.getUTCFullYear() < 1
        )
          return homeFor(role);
        seen.add(match[1]);
      }
      return value;
    }
  }
  if (value && role === 'ATHLETE' && value === '/athlete/training') return value;
  if (
    value &&
    role === 'COACH' &&
    /^\/coach\/athletes(?:\/(?:new|[1-9]\d*(?:\/(?:edit|monitoring))?))?$/.test(value)
  ) {
    return value;
  }
  return homeFor(role);
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly api = inject(AuthApi);
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);
  private readonly currentUser = signal<AuthUser | null>(null);
  private readonly restoreFailure = signal(false);
  private session = this.readSession();
  private restoring?: Promise<void>;
  private expirationTimer?: ReturnType<typeof setTimeout>;
  private generation = 0;

  readonly user = this.currentUser.asReadonly();
  readonly restoreFailed = this.restoreFailure.asReadonly();

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.expirationTimer));
  }

  async login(email: string, password: string): Promise<void> {
    this.logout();
    const generation = this.generation;
    const response = await this.api.login(email, password);
    if (generation !== this.generation) return;

    this.session = {
      accessToken: response.accessToken,
      expiresAt: Date.now() + response.expiresIn * 1_000,
    };
    this.writeSession(this.session);
    this.currentUser.set(response.user);
    this.scheduleExpiry(this.session);
  }

  restore(retry = false): Promise<void> {
    if (this.restoring) return this.restoring;
    const session = this.activeSession();
    if (!session || this.user() || (this.restoreFailed() && !retry)) return Promise.resolve();

    this.restoreFailure.set(false);
    this.restoring = this.restoreUser(session);
    return this.restoring;
  }

  activeSession(): Session | null {
    if (this.session && this.session.expiresAt <= Date.now()) this.invalidate(this.session);
    return this.session;
  }

  invalidate(session: Session): void {
    if (session !== this.session) return;
    const signedIn = this.user() !== null;
    this.logout();
    if (signedIn) {
      void this.router.navigate(['/login'], {
        queryParams: { returnUrl: this.router.url },
        replaceUrl: true,
      });
    }
  }

  logout(): void {
    ++this.generation;
    clearTimeout(this.expirationTimer);
    this.session = null;
    this.writeSession(null);
    this.currentUser.set(null);
    this.restoreFailure.set(false);
  }

  private async restoreUser(session: Session): Promise<void> {
    try {
      const user = await this.api.me();
      if (this.activeSession() !== session) return;
      this.currentUser.set(user);
      this.scheduleExpiry(session);
    } catch (error) {
      if (this.activeSession() !== session) return;
      if (httpStatus(error) === 401) this.invalidate(session);
      else this.restoreFailure.set(true);
    } finally {
      this.restoring = undefined;
    }
  }

  private scheduleExpiry(session: Session): void {
    clearTimeout(this.expirationTimer);
    const wait = Math.max(0, session.expiresAt - Date.now());
    this.expirationTimer = setTimeout(
      () => {
        if (this.activeSession() === session) this.scheduleExpiry(session);
      },
      Math.min(wait, 2_147_483_647),
    );
  }

  private readSession(): Session | null {
    try {
      const raw = this.document.defaultView?.sessionStorage.getItem(storageKey);
      if (!raw) return null;
      const session = JSON.parse(raw) as Session | null;
      if (
        session &&
        typeof session.accessToken === 'string' &&
        session.accessToken.length > 0 &&
        Number.isFinite(session.expiresAt) &&
        session.expiresAt > Date.now()
      ) {
        return session;
      }
    } catch {
      // Storage may be unavailable in the current browsing context.
    }

    this.writeSession(null);
    return null;
  }

  private writeSession(session: Session | null): void {
    try {
      const storage = this.document.defaultView?.sessionStorage;
      if (session) storage?.setItem(storageKey, JSON.stringify(session));
      else storage?.removeItem(storageKey);
    } catch {
      // The current tab can still use the in-memory session.
    }
  }
}
