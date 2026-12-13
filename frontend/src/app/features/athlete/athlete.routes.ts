import { Routes } from '@angular/router';
import { TrainingSessionStore } from './training-session-store';

export const athleteRoutes: Routes = [
  {
    path: '',
    providers: [TrainingSessionStore],
    children: [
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
