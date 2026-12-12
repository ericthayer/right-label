import { describe, expect, it } from 'vitest';
import { findDrift, probeRequest } from './drift.js';
import { checked, cleanProbe, map, PRIMARY } from './test-helpers.js';

const codes = (findings: readonly { code: string; severity: string }[]): string[] =>
  findings.map((f) => `${f.severity}:${f.code}`);

describe('probeRequest', () => {
  it('asks for each variable and selector once', () => {
    const request = probeRequest(map());
    expect(request.variables).toHaveLength(3);
    expect(request.selectors).toEqual(['img.logo', 'link[rel="icon"]']);
  });
});

describe('findDrift', () => {
  it('passes an unchanged app', () => {
    expect(findDrift(map(), [checked('http://a/')])).toEqual([]);
  });

  it('flags missing and changed variables', () => {
    const probe = cleanProbe({
      variables: [
        { name: '--primary', scope: ':root', values: ['#16a34a'] },
        { name: '--primary-hover', scope: ':root', values: [] },
        { name: '--primary-foreground', scope: ':root', values: ['#ffffff'] },
      ],
    });
    const findings = findDrift(map(), [checked('http://a/', probe)]);
    expect(codes(findings)).toEqual(['error:variable-missing', 'error:variable-changed']);
    expect(findings[1]?.message).toContain('was #2563eb, now #16a34a');
  });

  it('looks a placed binding up where the host declares it (hostScope), not on its rule selector', () => {
    const placed = map({
      roles: {
        primary: {
          ...PRIMARY,
          variables: [
            { name: '--primary', scope: '.bg-primary', value: '#2563eb', hostScope: ':root' },
            { name: '--primary', scope: '.hover\\:bg-primary:hover', value: '#2563eb', hostScope: ':root' },
          ],
          foregroundVariables: [{ name: '--primary-foreground', scope: '.bg-primary', value: '#fff', hostScope: ':root' }],
        },
      },
    });
    expect(probeRequest(placed).variables).toEqual([
      { name: '--primary', scope: ':root' },
      { name: '--primary-foreground', scope: ':root' },
    ]);
    expect(findDrift(placed, [checked('http://a/')])).toEqual([]);
    const changed = cleanProbe({ variables: [{ name: '--primary', scope: ':root', values: ['#16a34a'] }] });
    expect(codes(findDrift(placed, [checked('http://a/', changed)]))).toEqual(['error:variable-missing', 'error:variable-changed']);
  });

  it('counts a variable present on any checked page', () => {
    const missing = cleanProbe({ variables: [] });
    expect(findDrift(map(), [checked('http://a/login', missing), checked('http://a/')])).toEqual([]);
  });

  it('flags a source colour that left the page, with what detect reads now', () => {
    const probe = cleanProbe({ colors: ['#1d4ed8', '#1e40af', '#ffffff'] });
    const detected = map({ roles: { primary: { ...PRIMARY, source: '#7c3aed', literals: [] }, surface: { source: '#ffffff', variables: [], literals: [] } } });
    const findings = findDrift(map(), [checked('http://a/', probe, detected)]);
    expect(codes(findings)).toEqual(['error:source-changed']);
    expect(findings[0]?.message).toContain('detect now reads primary as #7c3aed');
  });

  it('accepts a source detect still reads, even when nothing declares it (the default white canvas)', () => {
    const probe = cleanProbe({ colors: ['#1d4ed8', '#1e40af', '#2563eb'] });
    expect(findDrift(map(), [checked('http://a/', probe)])).toEqual([]);
  });

  it('flags logo slots that match nothing, several elements, or an invalid selector', () => {
    const none = cleanProbe({ slots: [{ selector: 'img.logo', matches: 0, inHeader: 0, width: null, height: null }, { selector: 'link[rel="icon"]', matches: 2, inHeader: 0, width: null, height: null }] });
    expect(codes(findDrift(map(), [checked('http://a/', none)]))).toEqual(['error:logo-missing', 'warning:logo-ambiguous']);
    const many = cleanProbe({ slots: [{ selector: 'img.logo', matches: 3, inHeader: 2, width: null, height: null }] });
    expect(codes(findDrift(map(), [checked('http://a/', many)]))).toEqual(['error:logo-missing', 'error:logo-ambiguous']);
    const bad = cleanProbe({ slots: [{ selector: 'img.logo', matches: -1, inHeader: 0, width: null, height: null }, { selector: 'link[rel="icon"]', matches: 1, inHeader: 0, width: null, height: null }] });
    expect(codes(findDrift(map(), [checked('http://a/', bad)]))).toEqual(['error:logo-invalid']);
  });

  it('counts header slots as the runtime does: only matches inside a header landmark', () => {
    // The same class in the header and the footer: the runtime confines the
    // slot to the header and paints one element, so the map is valid.
    const footerToo = cleanProbe({ slots: [{ selector: 'img.logo', matches: 2, inHeader: 1, width: null, height: null }, { selector: 'link[rel="icon"]', matches: 1, inHeader: 0, width: null, height: null }] });
    expect(findDrift(map(), [checked('http://a/', footerToo)])).toEqual([]);
    // No header landmark: every match counts, as in the runtime.
    const noHeader = cleanProbe({ slots: [{ selector: 'img.logo', matches: 2, inHeader: 0, width: null, height: null }, { selector: 'link[rel="icon"]', matches: 1, inHeader: 0, width: null, height: null }] });
    expect(codes(findDrift(map(), [checked('http://a/', noHeader)]))).toEqual(['error:logo-ambiguous']);
    // A recorded `matches` is the limit, as in the runtime.
    const recorded = map({ logoSlots: [{ kind: 'header', selector: 'img.logo', technique: 'img', width: 120, height: 32, matches: 2 }] });
    const two = cleanProbe({ slots: [{ selector: 'img.logo', matches: 2, inHeader: 2, width: null, height: null }] });
    expect(findDrift(recorded, [checked('http://a/', two)])).toEqual([]);
  });

  it('counts a header slot with a region as the runtime does: only matches inside the region', () => {
    const inBar = map({ logoSlots: [{ kind: 'header', selector: 'img.logo', technique: 'img', width: 120, height: 32, region: 'div.topbar' }] });
    const confined = ':where(div.topbar) :is(img.logo)';
    expect(probeRequest(inBar).selectors).toEqual(['img.logo', confined]);
    const slots = (matches: number, inRegion: number) => [
      { selector: 'img.logo', matches, inHeader: 0, width: null, height: null },
      { selector: confined, matches: inRegion, inHeader: 0, width: null, height: null },
    ];
    // A look-alike outside the bar: the runtime confines the slot to the bar and paints one element.
    expect(findDrift(inBar, [checked('http://a/', cleanProbe({ slots: slots(2, 1) }))])).toEqual([]);
    expect(codes(findDrift(inBar, [checked('http://a/', cleanProbe({ slots: slots(2, 2) }))]))).toEqual(['error:logo-ambiguous']);
    // The bar is gone: every match counts, as in the runtime.
    expect(codes(findDrift(inBar, [checked('http://a/', cleanProbe({ slots: slots(2, 0) }))]))).toEqual(['error:logo-ambiguous']);
  });

  it('warns when a logo box changed size', () => {
    const probe = cleanProbe({ slots: [{ selector: 'img.logo', matches: 1, inHeader: 1, width: 160, height: 32 }, { selector: 'link[rel="icon"]', matches: 1, inHeader: 0, width: null, height: null }] });
    expect(codes(findDrift(map(), [checked('http://a/', probe)]))).toEqual(['warning:logo-resized']);
  });

  it('flags new brand literals unless ignored, and warns on stale ones', () => {
    const detected = map({ roles: { primary: { ...PRIMARY, literals: ['#1e40af', '#3b82f6'] } } });
    const page = checked('http://a/', cleanProbe({ colors: ['#2563eb', '#3b82f6', '#ffffff'] }), detected);
    expect(codes(findDrift(map(), [page]))).toEqual(['error:new-literals', 'warning:stale-literals']);
    expect(codes(findDrift(map(), [page], { ignoreLiterals: ['rgb(59, 130, 246)'] }))).toEqual(['warning:stale-literals']);
  });

  it('matches detected roles by source, not by name', () => {
    const renamed = map({ roles: { accent: { ...PRIMARY, literals: ['#3b82f6'] } } });
    expect(codes(findDrift(map(), [checked('http://a/', cleanProbe(), renamed)]))).toEqual(['error:new-literals']);
  });

  it('warns about unreadable stylesheets per page', () => {
    const findings = findDrift(map(), [checked('http://a/', cleanProbe({ unreadableStylesheets: 2 }))]);
    expect(codes(findings)).toEqual(['warning:unreadable-stylesheets']);
    expect(findings[0]?.urls).toEqual(['http://a/']);
  });
});
