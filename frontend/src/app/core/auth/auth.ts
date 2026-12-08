import { computed, inject, Injectable, InjectionToken, signal } from '@angular/core';
export type Role = 'COACH' | 'ATHLETE';
export interface AuthUser {
  readonly id: number;
  readonly email: string;
  readonly fullName: string;
  readonly role: Role;
}
export interface AuthProvider {
  login(email: string, password: string): Promise<AuthUser>;
}
// Public demo credentials, with no backend access.
export const DEMO_PASSWORD = 'SamDemo!2026';
const users: readonly AuthUser[] = [
  { id: 1, email: 'coach@example.test', fullName: 'Alex Morgan', role: 'COACH' },
  { id: 2, email: 'athlete@example.test', fullName: 'Jamie Taylor', role: 'ATHLETE' },
];
@Injectable({ providedIn: 'root' })
export class MockAuthProvider implements AuthProvider {
  async login(email: string, password: string): Promise<AuthUser> {
    const user = users.find((u) => u.email === email.trim().toLowerCase());
    if (!user || password !== DEMO_PASSWORD) throw new Error('Invalid email or password.');
    return { ...user };
  }
}
export const AUTH_PROVIDER = new InjectionToken<AuthProvider>('AUTH_PROVIDER', {
  providedIn: 'root',
  factory: () => inject(MockAuthProvider),
});
export function homeFor(role: Role): string {
  return role === 'COACH' ? '/coach' : '/athlete';
}
export function safeReturnUrl(value: string | null, role: Role): string {
  return role === 'ATHLETE' && value === '/athlete/training' ? value : homeFor(role);
}
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly provider = inject(AUTH_PROVIDER);
  private readonly currentUser = signal<AuthUser | null>(null);
  private generation = 0;
  readonly user = this.currentUser.asReadonly();
  readonly authenticated = computed(() => this.user() !== null);
  async login(email: string, password: string): Promise<void> {
    const generation = ++this.generation;
    const user = await this.provider.login(email, password);
    if (generation === this.generation) this.currentUser.set(Object.freeze({ ...user }));
  }
  logout(): void {
    ++this.generation;
    this.currentUser.set(null);
  }
}
