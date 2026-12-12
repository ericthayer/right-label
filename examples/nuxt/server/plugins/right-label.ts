import { renderThemeHead } from '@right-label/server';
import { findTenant, tokenMap } from '#shared/tenants';

/**
 * Flash-free first paint: put the tenant's theme into <head> of every
 * server-rendered page, so the first frame is already theirs. The runtime in
 * app.vue adopts this <style data-right-label-ssr> when it starts.
 *
 * Under a strict CSP, pass your per-request nonce:
 * renderThemeHead(spec, tokenMap, { nonce }).
 */
export default defineNitroPlugin((nitroApp) => {
  nitroApp.hooks.hook('render:html', (html, { event }) => {
    const slug = getRequestURL(event).pathname.split('/')[1];
    const spec = findTenant(slug)?.spec;
    if (spec) html.head.push(renderThemeHead(spec, tokenMap));
  });
});
