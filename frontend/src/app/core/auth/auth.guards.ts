import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService, homeFor } from './auth';

export const authGuard: CanActivateFn = async (_, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  await auth.restore();
  return (
    !!auth.user() || router.createUrlTree(['/login'], { queryParams: { returnUrl: state.url } })
  );
};

export const roleGuard: CanActivateFn = async (route) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  await auth.restore();
  const user = auth.user();
  if (!user) return router.createUrlTree(['/login']);
  return user.role === route.data['role'] || router.createUrlTree([homeFor(user.role)]);
};

export const guestGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  await auth.restore();
  const user = auth.user();
  return !user || router.createUrlTree([homeFor(user.role)]);
};

export const landingGuard: CanActivateFn = () => {
  const user = inject(AuthService).user();
  return inject(Router).createUrlTree([user ? homeFor(user.role) : '/login']);
};
