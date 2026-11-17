import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService, homeFor } from './auth';
export const authGuard: CanActivateFn = (_, state) =>
  inject(AuthService).authenticated() ||
  inject(Router).createUrlTree(['/login'], { queryParams: { returnUrl: state.url } });
export const roleGuard: CanActivateFn = (route) => {
  const user = inject(AuthService).user();
  const router = inject(Router);
  if (!user) return router.createUrlTree(['/login']);
  return user.role === route.data['role'] || router.createUrlTree([homeFor(user.role)]);
};
export const guestGuard: CanActivateFn = () => {
  const user = inject(AuthService).user();
  return !user || inject(Router).createUrlTree([homeFor(user.role)]);
};
export const landingGuard: CanActivateFn = () => {
  const user = inject(AuthService).user();
  return inject(Router).createUrlTree([user ? homeFor(user.role) : '/login']);
};
