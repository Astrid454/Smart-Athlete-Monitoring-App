import { Routes } from '@angular/router';
import { TrainingSessionStore } from './training-session-store';

export const athleteRoutes: Routes = [
  {
    path: '',
    providers: [TrainingSessionStore],
    children: [
      {
        path: 'history',
        title: 'Training History | SAM',
        loadComponent: () => import('../history/training-history').then((m) => m.TrainingHistory),
      },
      {
        path: 'history/:sessionId',
        title: 'Session Details | SAM',
        loadComponent: () => import('../history/session-details').then((m) => m.SessionDetails),
      },
      {
        path: '',
        pathMatch: 'full',
        title: 'Athlete dashboard | SAM',
        loadComponent: () => import('./athlete-dashboard').then((m) => m.AthleteDashboard),
      },
      {
        path: 'training',
        title: 'My training | SAM',
        loadComponent: () => import('./my-training').then((m) => m.MyTraining),
      },
    ],
  },
];
