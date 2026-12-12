import { inject } from '@angular/core';
import { type Routes, Router } from '@angular/router';
import { findTenant } from './tenants';
import { Workspace } from './workspace';

export const routes: Routes = [
  // Every workspace lives under /<tenant>; the bare origin opens the vendor's own.
  { path: '', pathMatch: 'full', redirectTo: 'northwind' },
  {
    path: ':tenant',
    component: Workspace,
    canMatch: [(_route, segments) => findTenant(segments[0]?.path ?? '') !== undefined || inject(Router).parseUrl('/northwind')],
  },
  { path: '**', redirectTo: 'northwind' },
];
