import { Routes } from '@angular/router';
import { MockTrainingData } from './mock-training-data';
import { TRAINING_DATA } from './training-data';

export const athleteRoutes: Routes = [
  {
    path: '',
    providers: [{ provide: TRAINING_DATA, useExisting: MockTrainingData }],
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
