import { HttpErrorResponse } from '@angular/common/http';
import { Provider } from '@angular/core';
import { AuthUser, Role } from '../core/auth/auth';
import { AuthApi } from '../core/auth/auth-api';

export const testPassword = 'test-fixture-password';
export const coach: AuthUser = {
  id: 1,
  email: 'coach@example.test',
  fullName: 'Alex Morgan',
  role: 'COACH',
};
export const athlete: AuthUser = {
  id: 2,
  email: 'athlete@example.test',
  fullName: 'Jamie Taylor',
  role: 'ATHLETE',
};

export function provideTestAuth(): Provider {
  return {
    provide: AuthApi,
    useValue: {
      async login(email: string, password: string) {
        const user = [coach, athlete].find((account) => account.email === email);
        if (!user || password !== testPassword) throw new HttpErrorResponse({ status: 401 });
        return { accessToken: 'test-token', tokenType: 'Bearer', expiresIn: 900, user };
      },
    },
  };
}

export function accountEmail(role: Role): string {
  return role === 'COACH' ? coach.email : athlete.email;
}
