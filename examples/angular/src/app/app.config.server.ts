import { type ApplicationConfig, mergeApplicationConfig } from '@angular/core';
import { provideServerRendering, withRoutes } from '@angular/ssr';
import { appConfig } from './app.config';
import { serverRoutes } from './app.routes.server';
import { Branding } from './branding';
import { ServerBranding } from './branding.server';

const serverConfig: ApplicationConfig = {
  providers: [provideServerRendering(withRoutes(serverRoutes)), { provide: Branding, useClass: ServerBranding }],
};

export const config = mergeApplicationConfig(appConfig, serverConfig);
