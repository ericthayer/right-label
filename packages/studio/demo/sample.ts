/** Sample data for the demo: a token map shaped like a real detection run. */
import type { ThemeSpec, TokenMap } from '@right-label/core';

function svgUrl(svg: string): string {
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

export const HOST_LOGO = svgUrl(
  '<svg xmlns="http://www.w3.org/2000/svg" width="132" height="28" viewBox="0 0 132 28">' +
    '<circle cx="12" cy="14" r="10" fill="#9AA1AD"/>' +
    '<text x="30" y="19" font-family="Inter, system-ui, sans-serif" font-size="15" font-weight="600" fill="#6B7280">Acme CRM</text></svg>',
);

export const BRAND_LOGO = svgUrl(
  '<svg xmlns="http://www.w3.org/2000/svg" width="132" height="28" viewBox="0 0 132 28">' +
    '<path d="M12 3l11 11-11 11L1 14z" fill="#E8590C"/>' +
    '<text x="30" y="19" font-family="Inter, system-ui, sans-serif" font-size="15" font-weight="600" fill="#1B1F24">Halcyon</text></svg>',
);

const v = (name: string, value: string): { name: string; scope: string; value: string } => ({
  name,
  scope: ':root',
  value,
});

export const SAMPLE_TOKEN_MAP: TokenMap = {
  version: 1,
  pinned: false,
  coverage: 0.86,
  roles: {
    primary: {
      source: '#2563eb',
      variables: [v('--primary', '#2563eb'), v('--ring', '#2563eb')],
      literals: ['#1d4ed8'],
      foreground: '#ffffff',
      foregroundVariables: [v('--primary-foreground', '#ffffff')],
    },
    secondary: {
      source: '#475569',
      variables: [v('--secondary', '#475569')],
      literals: [],
      foreground: '#ffffff',
      foregroundVariables: [v('--secondary-foreground', '#ffffff')],
    },
    accent: {
      source: '#7c3aed',
      variables: [],
      literals: [
        '#6d28d9', '#5b21b6', '#8b5cf6', '#a78bfa', '#c4b5fd', '#ddd6fe', '#ede9fe',
        '#7e22ce', '#9333ea', '#a855f7', '#c084fc', '#d8b4fe', '#4c1d95',
      ],
    },
    surface: { source: '#ffffff', variables: [v('--background', '#ffffff')], literals: [] },
    text: { source: '#0f172a', variables: [v('--foreground', '#0f172a')], literals: ['#1e293b'] },
  },
  logoSlots: [
    { kind: 'header', selector: '.app-logo', technique: 'img', width: 132, height: 28 },
    { kind: 'favicon', selector: 'link[rel="icon"]', technique: 'link-icon', width: 32, height: 32 },
  ],
};

export const SAMPLE_SPEC: ThemeSpec = {
  version: 1,
  name: 'Halcyon',
  colors: { primary: '#e8590c', secondary: '#1f3a5f', accent: '#f2b705', text: '#1b1f24' },
  logos: { header: { src: BRAND_LOGO, alt: 'Halcyon' }, favicon: { src: BRAND_LOGO } },
};
