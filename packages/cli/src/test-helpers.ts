import type { RoleBinding, TokenMap } from '@right-label/core';
import type { CheckedPage, PageProbe, ScanReport, ScanStats, ScannedPage } from './types.js';

export const STATS: ScanStats = {
  stylesheets: 2,
  unreadableStylesheets: 0,
  rules: 40,
  colorVariables: 6,
  sampledElements: 120,
  truncated: false,
  cappedBindings: 0,
  offHueVariables: [],
};

export const PRIMARY: RoleBinding = {
  source: '#2563eb',
  variables: [
    { name: '--primary', scope: ':root', value: '#2563eb' },
    { name: '--primary-hover', scope: ':root', value: '#1d4ed8' },
  ],
  literals: ['#1e40af'],
  foreground: '#ffffff',
  foregroundVariables: [{ name: '--primary-foreground', scope: ':root', value: '#fff' }],
};

export function map(overrides: Partial<TokenMap> = {}): TokenMap {
  return {
    version: 1,
    pinned: true,
    roles: { primary: PRIMARY, surface: { source: '#ffffff', variables: [], literals: [] } },
    logoSlots: [
      { kind: 'header', selector: 'img.logo', technique: 'img', width: 120, height: 32 },
      { kind: 'favicon', selector: 'link[rel="icon"]', technique: 'link-icon', width: 32, height: 32 },
    ],
    ...overrides,
  };
}

export function report(tokenMap: TokenMap, stats: Partial<ScanStats> = {}): ScanReport {
  return { tokenMap: { ...tokenMap, pinned: false, coverage: 0.8 }, stats: { ...STATS, ...stats } };
}

export function scanned(url: string, tokenMap: TokenMap, stats: Partial<ScanStats> = {}): ScannedPage {
  return { url, report: report(tokenMap, stats) };
}

/** A probe of a page that still matches `map()` exactly. */
export function cleanProbe(overrides: Partial<PageProbe> = {}): PageProbe {
  return {
    variables: [
      { name: '--primary', scope: ':root', values: ['#2563eb'] },
      { name: '--primary-hover', scope: ':root', values: ['#1d4ed8'] },
      { name: '--primary-foreground', scope: ':root', values: ['#fff'] },
    ],
    slots: [
      { selector: 'img.logo', matches: 1, inHeader: 1, width: 120, height: 32 },
      { selector: 'link[rel="icon"]', matches: 1, inHeader: 0, width: null, height: null },
    ],
    colors: ['#1d4ed8', '#1e40af', '#2563eb', '#ffffff'],
    unreadableStylesheets: 0,
    ...overrides,
  };
}

export function checked(url: string, probe: PageProbe = cleanProbe(), tokenMap: TokenMap = map()): CheckedPage {
  return { url, report: report(tokenMap), probe };
}
