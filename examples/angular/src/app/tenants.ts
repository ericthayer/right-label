import { isThemeSpec, isTokenMap, type ThemeSpec, type TokenMap } from '@right-label/core';
import acme from './themes/acme.json';
import globex from './themes/globex.json';
import pinnedMap from './token-map.json';

/**
 * The pinned map, shared by the prerender (first paint) and the browser
 * (runtime), so the runtime adopts the server style without a flash.
 */
if (!isTokenMap(pinnedMap)) throw new Error('token-map.json is not a TokenMap');
export const tokenMap: TokenMap = pinnedMap;

/**
 * One row per workspace. In a real app the theme comes from your API,
 * stored after `validateThemeSpec` (docs/api.md#validating-on-the-server).
 */
export interface Tenant {
  readonly slug: string;
  readonly label: string;
  /** null: the vendor's own brand. */
  readonly spec: ThemeSpec | null;
}

function spec(json: unknown): ThemeSpec {
  if (!isThemeSpec(json)) throw new Error('not a ThemeSpec');
  return json;
}

export const TENANTS: readonly Tenant[] = [
  { slug: 'northwind', label: 'Northwind', spec: null },
  { slug: 'acme', label: 'Acme', spec: spec(acme) },
  { slug: 'globex', label: 'Globex', spec: spec(globex) },
];

export function findTenant(slug: string): Tenant | undefined {
  return TENANTS.find((tenant) => tenant.slug === slug);
}
