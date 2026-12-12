import { RenderMode, type ServerRoute } from '@angular/ssr';
import { TENANTS } from './tenants';

/**
 * One prerendered page per tenant, each with its theme in <head>. For tenants
 * that only your server knows, use RenderMode.Server instead: ServerBranding
 * works the same per request.
 */
export const serverRoutes: ServerRoute[] = [
  {
    path: ':tenant',
    renderMode: RenderMode.Prerender,
    getPrerenderParams: async () => TENANTS.map(({ slug }) => ({ tenant: slug })),
  },
  { path: '**', renderMode: RenderMode.Prerender },
];
