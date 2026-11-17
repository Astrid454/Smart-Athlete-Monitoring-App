import { Routes } from '@angular/router';
import { authGuard, guestGuard, landingGuard, roleGuard } from './core/auth/auth.guards';
export const routes: Routes = [
  {
    path: 'login',
    title: 'Sign in | SAM',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/auth/login').then((m) => m.Login),
  },
  {
    path: '',
    canActivate: [authGuard],
    loadComponent: () => import('./layout/shell').then((m) => m.Shell),
    children: [
      {
        path: 'coach',
        title: 'Coach workspace | SAM',
        canActivate: [roleGuard],
        data: { role: 'COACH' },
        loadComponent: () => import('./features/landing/landing').then((m) => m.Landing),
      },
      {
        path: 'athlete',
        title: 'Athlete workspace | SAM',
        canActivate: [roleGuard],
        data: { role: 'ATHLETE' },
        loadComponent: () => import('./features/landing/landing').then((m) => m.Landing),
      },
      {
        path: '',
        pathMatch: 'full',
        canActivate: [landingGuard],
        loadComponent: () => import('./features/landing/landing').then((m) => m.Landing),
      },
    ],
  },
  {
    path: '**',
    title: 'Page not found | SAM',
    loadComponent: () => import('./shared/not-found').then((m) => m.NotFound),
  },
];
