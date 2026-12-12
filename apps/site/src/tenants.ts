/** The sample customers the demo themes the app for. Invented brands, sample data. */
import type { ThemeSpec } from '@right-label/core';

export interface Tenant {
  readonly id: string;
  /** Swatch shown on the picker. */
  readonly swatch: string;
  readonly spec: ThemeSpec;
}

function wordmark(name: string, mark: string, ink: string): string {
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="132" height="28" viewBox="0 0 132 28">' +
    `${mark}<text x="30" y="19.5" font-family="Inter, system-ui, -apple-system, Segoe UI, sans-serif" ` +
    `font-size="15" font-weight="700" fill="${ink}">${name}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/** `short`: the name on the logo, which must fit the host's 132×28 logo box. */
function tenant(id: string, name: string, short: string, colors: ThemeSpec['colors'], mark: string): Tenant {
  const primary = colors.primary ?? '#000000';
  return {
    id,
    swatch: primary,
    spec: { version: 1, name, colors, logos: { header: { src: wordmark(short, mark, '#111827'), alt: name } } },
  };
}

export const TENANTS: readonly Tenant[] = [
  tenant(
    'kestrel',
    'Kestrel Freight',
    'Kestrel',
    { primary: '#E8590C', secondary: '#1F3A5F' },
    '<path d="M12 3l10 11-10 11L2 14z" fill="#E8590C"/>',
  ),
  tenant(
    'harbor',
    'Harbor Health',
    'Harbor',
    { primary: '#0F766E', secondary: '#123C3A' },
    '<circle cx="12" cy="14" r="10" fill="#0F766E"/><path d="M12 8v12M6 14h12" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/>',
  ),
  tenant(
    'lumen',
    'Lumen Bank',
    'Lumen',
    { primary: '#7C3AED', secondary: '#24124D' },
    '<rect x="2" y="4" width="20" height="20" rx="10" fill="#7C3AED"/><rect x="8" y="10" width="8" height="8" rx="2" fill="#fff"/>',
  ),
];

/** The swatch for "as shipped": the demo app's own brand colour. */
export const ORIGINAL_SWATCH = '#2563EB';
