import acme from '../public/themes/acme.json';
import globex from '../public/themes/globex.json';

/**
 * One row per workspace. In a real app the theme comes from your database,
 * stored after `validateThemeSpec` (docs/api.md#validating-on-the-server).
 * Here the same JSON is also served from public/themes/ for the runtime.
 */
export interface Tenant {
  readonly slug: string;
  readonly label: string;
  /** The tenant's ThemeSpec, or null for the vendor's own brand. */
  readonly theme: object | null;
}

export const TENANTS: readonly Tenant[] = [
  { slug: 'northwind', label: 'Northwind', theme: null },
  { slug: 'acme', label: 'Acme', theme: acme },
  { slug: 'globex', label: 'Globex', theme: globex },
];

export function findTenant(slug: string): Tenant | undefined {
  return TENANTS.find((tenant) => tenant.slug === slug);
}
