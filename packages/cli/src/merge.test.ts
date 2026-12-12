import { describe, expect, it } from 'vitest';
import { mergeScans } from './merge.js';
import { map, PRIMARY, scanned } from './test-helpers.js';

describe('mergeScans', () => {
  it('pins a single page as detected, without coverage', () => {
    const { tokenMap, notes } = mergeScans([scanned('http://a/', map())]);
    expect(tokenMap.pinned).toBe(true);
    expect(tokenMap.coverage).toBeUndefined();
    expect(tokenMap.roles.primary).toEqual(PRIMARY);
    expect(tokenMap.logoSlots).toHaveLength(2);
    expect(notes).toEqual([]);
  });

  it('unions variables, literals and slots from pages that agree on the source', () => {
    const second = map({
      roles: {
        primary: {
          ...PRIMARY,
          variables: [{ name: '--primary', scope: '.dark', value: '#3b82f6' }, ...PRIMARY.variables],
          literals: ['#1e40af', '#1e3a8a'],
        },
        accent: { source: '#f59e0b', variables: [], literals: [] },
      },
      logoSlots: [{ kind: 'header', selector: 'svg.mark', technique: 'inline-svg', width: 24, height: 24 }],
    });
    const { tokenMap, notes } = mergeScans([scanned('http://a/', map()), scanned('http://a/settings', second)]);
    expect(tokenMap.roles.primary?.variables.map((v) => `${v.name}@${v.scope}`)).toEqual([
      '--primary@:root',
      '--primary-hover@:root',
      '--primary@.dark',
    ]);
    expect(tokenMap.roles.primary?.literals).toEqual(['#1e40af', '#1e3a8a']);
    expect(Object.keys(tokenMap.roles)).toEqual(['primary', 'accent', 'surface']);
    expect(tokenMap.logoSlots.map((s) => s.selector)).toEqual(['img.logo', 'link[rel="icon"]', 'svg.mark']);
    expect(notes).toEqual([]);
  });

  it('keeps the channel of split HSL channel bindings', () => {
    const channels = [
      { name: '--brand-h', scope: ':root', value: '171deg', channel: 'h' as const },
      { name: '--brand-s', scope: ':root', value: '100%', channel: 's' as const },
      { name: '--brand-l', scope: ':root', value: '41%', channel: 'l' as const },
    ];
    const page = map({ roles: { primary: { ...PRIMARY, variables: [...PRIMARY.variables, ...channels] } } });
    const { tokenMap } = mergeScans([scanned('http://a/', page)]);
    expect(tokenMap.roles.primary?.variables.slice(-3)).toEqual(channels);
  });

  it('keeps the first page\'s text pairs', () => {
    const textOn = [{ text: '#2563eb', background: '#0f172a' }];
    const first = map({ roles: { primary: { ...PRIMARY, textOn } } });
    const second = map({ roles: { primary: { ...PRIMARY, textOn: [{ text: '#2563eb', background: '#ffffff' }] } } });
    const { tokenMap } = mergeScans([scanned('http://a/', first), scanned('http://a/b', second)]);
    expect(tokenMap.roles.primary?.textOn).toEqual(textOn);
    expect(mergeScans([scanned('http://a/', map())]).tokenMap.roles.primary?.textOn).toBeUndefined();
  });

  it('keeps the host scope of placed bindings', () => {
    const placed = { name: '--primary', scope: '.bg-primary', value: '#2563eb', hostScope: ':root' };
    const page = map({ roles: { primary: { ...PRIMARY, variables: [placed] } } });
    expect(mergeScans([scanned('http://a/', page)]).tokenMap.roles.primary?.variables).toEqual([placed]);
  });

  it('keeps the first source and reports conflicts', () => {
    const other = map({
      roles: { primary: { ...PRIMARY, source: '#16a34a', literals: ['#15803d'] } },
      logoSlots: [{ kind: 'header', selector: 'img.logo', technique: 'img', width: 200, height: 32 }],
    });
    const valueClash = map({
      roles: { primary: { ...PRIMARY, variables: [{ name: '--primary', scope: ':root', value: '#2563ea' }, { name: '--primary-hover', scope: ':root', value: 'red' }] } },
    });
    const { tokenMap, notes } = mergeScans([scanned('http://a/', map()), scanned('http://a/b', other), scanned('http://a/c', valueClash)]);
    expect(tokenMap.roles.primary?.source).toBe('#2563eb');
    expect(tokenMap.roles.primary?.literals).toEqual(['#1e40af']);
    expect(notes.map((n) => n.kind)).toEqual(['source-conflict', 'variable-conflict', 'slot-size-conflict']);
    expect(notes[1]?.message).toContain('--primary-hover@:root');
  });
});
