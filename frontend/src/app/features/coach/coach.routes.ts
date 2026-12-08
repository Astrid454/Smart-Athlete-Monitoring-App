import { Routes } from '@angular/router';
import { COACH_DATA } from './coach-data';
import { MockCoachData } from './mock-coach-data';

export const coachRoutes: Routes = [
  {
    path: '',
    providers: [{ provide: COACH_DATA, useExisting: MockCoachData }],
    children: [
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
