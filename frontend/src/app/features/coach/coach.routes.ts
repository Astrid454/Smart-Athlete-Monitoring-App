import { Routes } from '@angular/router';

export const coachRoutes: Routes = [
  {
    path: '',
    children: [
      {
        path: 'athletes/:id/history',
        title: 'Training History | SAM',
        loadComponent: () => import('../history/training-history').then((m) => m.TrainingHistory),
      },
      {
        path: 'athletes/:id/history/:sessionId',
        title: 'Session Details | SAM',
        loadComponent: () => import('../history/session-details').then((m) => m.SessionDetails),
      },
      {
        path: '',
        pathMatch: 'full',
        title: 'Coach dashboard | SAM',
        loadComponent: () => import('./coach-dashboard').then((m) => m.CoachDashboard),
      },
      {
        path: 'athletes',
        pathMatch: 'full',
        title: 'Athletes | SAM',
        loadComponent: () => import('./athlete-management').then((m) => m.AthleteManagement),
      },
      {
        path: 'athletes/new',
        title: 'Add athlete | SAM',
        loadComponent: () => import('./athlete-form-page').then((m) => m.AthleteFormPage),
      },
      {
        path: 'athletes/:id',
        pathMatch: 'full',
        title: 'Athlete profile | SAM',
        loadComponent: () => import('./athlete-detail').then((m) => m.AthleteDetail),
      },
      {
        path: 'athletes/:id/edit',
        title: 'Edit athlete | SAM',
        loadComponent: () => import('./athlete-form-page').then((m) => m.AthleteFormPage),
      },
      {
        path: 'athletes/:id/monitoring',
        title: 'Athlete monitoring | SAM',
        loadComponent: () => import('./athlete-monitoring').then((m) => m.AthleteMonitoring),
      },
    ],
  },
];
