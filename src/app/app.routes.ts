import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () => import('./home/home').then((m) => m.Home),
  },
  {
    path: 'editor',
    loadComponent: () =>
      import('./asistencia/asistencia').then((m) => m.Asistencia),
  },
  {
    path: 'dashboard',
    loadComponent: () =>
      import('./dashboard/dashboard').then((m) => m.Dashboard),
  },
  {
    path: 'f/:id',
    loadComponent: () =>
      import('./form-publico/form-publico').then((m) => m.FormPublico),
  },
  { path: '**', redirectTo: '' },
];
