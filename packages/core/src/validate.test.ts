import { describe, expect, it } from 'vitest';
import type { TokenMap } from './types.js';
import { emptyThemeSpec, isThemeSpec, isTokenMap } from './validate.js';

describe('isThemeSpec', () => {
  it('accepts an empty spec', () => {
    expect(isThemeSpec(emptyThemeSpec())).toBe(true);
  });

  it('accepts colours and logos for known slots', () => {
    const spec = { ...emptyThemeSpec('Acme'), colors: { primary: '#f60' }, logos: { header: { src: '/a.svg' } } };
    expect(isThemeSpec(spec)).toBe(true);
  });

  it('rejects unknown roles, wrong versions and non-objects', () => {
    expect(isThemeSpec({ ...emptyThemeSpec(), colors: { font: 'Inter' } })).toBe(false);
    expect(isThemeSpec({ ...emptyThemeSpec(), version: 2 })).toBe(false);
    expect(isThemeSpec(null)).toBe(false);
  });
});

describe('isTokenMap', () => {
  const variable = { name: '--p', scope: ':root', value: '#00f' };
  const full: TokenMap = {
    version: 1,
    pinned: false,
    roles: {
      primary: {
        source: '#0000ff',
        variables: [variable],
        literals: ['#0000ee'],
        foreground: '#ffffff',
        foregroundVariables: [variable],
        textOn: [{ text: '#0000ff', background: '#ffffff' }],
      },
      text: { source: '#111111', variables: [], literals: [] },
    },
    logoSlots: [
      { kind: 'header', selector: 'img.logo', technique: 'img', width: 120.5, height: 32 },
      { kind: 'favicon', selector: 'link[rel="icon"]', technique: 'link-icon', width: 0, height: 0 },
    ],
    coverage: 0.5,
  };
  const withPrimary = (binding: unknown): unknown => ({ ...full, roles: { primary: binding } });
  const withSlot = (slot: unknown): unknown => ({ ...full, logoSlots: [slot] });

  it('accepts a full map, an empty map and one that survived JSON', () => {
    expect(isTokenMap(full)).toBe(true);
    expect(isTokenMap({ version: 1, pinned: true, roles: {}, logoSlots: [] })).toBe(true);
    expect(isTokenMap(JSON.parse(JSON.stringify(full)))).toBe(true);
    expect(isTokenMap({ ...full, coverage: 0 })).toBe(true);
    expect(isTokenMap({ ...full, coverage: 1 })).toBe(true);
  });

  it('rejects non-objects and a wrong envelope', () => {
    for (const bad of [null, undefined, 'x', 1, [], [full]]) expect(isTokenMap(bad)).toBe(false);
    expect(isTokenMap({ ...full, version: 2 })).toBe(false);
    expect(isTokenMap({ ...full, pinned: 'no' })).toBe(false);
    expect(isTokenMap({ version: 1, roles: {}, logoSlots: [] })).toBe(false);
    expect(isTokenMap({ ...full, roles: [] })).toBe(false);
    expect(isTokenMap({ ...full, roles: null })).toBe(false);
    expect(isTokenMap({ ...full, logoSlots: {} })).toBe(false);
  });

  it('rejects unknown roles and malformed bindings', () => {
    expect(isTokenMap({ ...full, roles: { font: full.roles.text } })).toBe(false);
    expect(isTokenMap(withPrimary(null))).toBe(false);
    expect(isTokenMap(withPrimary({ source: 1, variables: [], literals: [] }))).toBe(false);
    expect(isTokenMap(withPrimary({ source: '#000', literals: [] }))).toBe(false);
    expect(isTokenMap(withPrimary({ source: '#000', variables: [], literals: [1] }))).toBe(false);
    expect(isTokenMap(withPrimary({ source: '#000', variables: [{ ...variable, scope: 1 }], literals: [] }))).toBe(false);
    expect(isTokenMap(withPrimary({ source: '#000', variables: ['--p'], literals: [] }))).toBe(false);
    expect(isTokenMap(withPrimary({ source: '#000', variables: [], literals: [], foreground: 0 }))).toBe(false);
    expect(isTokenMap(withPrimary({ source: '#000', variables: [], literals: [], foregroundVariables: [{}] }))).toBe(false);
    expect(isTokenMap(withPrimary({ source: '#000', variables: [], literals: [], textOn: [{ text: '#000' }] }))).toBe(false);
    expect(isTokenMap(withPrimary({ source: '#000', variables: [], literals: [], textOn: {} }))).toBe(false);
  });

  it('accepts split channel bindings and rejects unknown channels', () => {
    const channel = { name: '--p-h', scope: ':root', value: '171deg', channel: 'h' };
    expect(isTokenMap(withPrimary({ source: '#000', variables: [channel], literals: [] }))).toBe(true);
    expect(isTokenMap(withPrimary({ source: '#000', variables: [{ ...channel, channel: 'x' }], literals: [] }))).toBe(false);
  });

  it('rejects malformed logo slots', () => {
    const slot = full.logoSlots[0];
    expect(isTokenMap(withSlot(null))).toBe(false);
    expect(isTokenMap(withSlot({ ...slot, kind: 'footer' }))).toBe(false);
    expect(isTokenMap(withSlot({ ...slot, technique: 'script' }))).toBe(false);
    expect(isTokenMap(withSlot({ ...slot, selector: 5 }))).toBe(false);
    expect(isTokenMap(withSlot({ ...slot, width: -1 }))).toBe(false);
    expect(isTokenMap(withSlot({ ...slot, height: Number.NaN }))).toBe(false);
    expect(isTokenMap(withSlot({ ...slot, width: Number.POSITIVE_INFINITY }))).toBe(false);
    expect(isTokenMap(withSlot({ ...slot, height: '32' }))).toBe(false);
  });

  it('accepts an optional recorded match count, a positive integer', () => {
    const slot = full.logoSlots[0];
    expect(isTokenMap(withSlot({ ...slot, matches: 1 }))).toBe(true);
    expect(isTokenMap(withSlot({ ...slot, matches: 3 }))).toBe(true);
    for (const matches of [0, -1, 1.5, '1', null, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(isTokenMap(withSlot({ ...slot, matches })), String(matches)).toBe(false);
    }
  });

  it('accepts text wordmark slots and an optional header region, a string', () => {
    const slot = full.logoSlots[0];
    expect(isTokenMap(withSlot({ ...slot, technique: 'text' }))).toBe(true);
    expect(isTokenMap(withSlot({ ...slot, region: 'div.topbar' }))).toBe(true);
    for (const region of [null, 1, ['div'], {}]) expect(isTokenMap(withSlot({ ...slot, region })), String(region)).toBe(false);
  });

  it('rejects coverage outside 0..1', () => {
    for (const coverage of [-0.1, 1.1, Number.NaN, '0.5', null]) expect(isTokenMap({ ...full, coverage })).toBe(false);
  });
});
