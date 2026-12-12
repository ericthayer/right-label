import { describe, expect, it } from 'vitest';
import {
  labelMentionsSite,
  LOGO_THRESHOLD,
  logoKind,
  parseIconSize,
  rankLogos,
  scoreLogo,
  siteNames,
  type LogoFeatures,
} from './logo-rank.js';

function features(partial: Partial<LogoFeatures>): LogoFeatures {
  return {
    technique: 'img',
    selector: 'img',
    width: 120,
    height: 32,
    top: 20,
    inBanner: false,
    inHeader: false,
    firstInBanner: false,
    inFooter: false,
    inHomeLink: false,
    linksOffSite: false,
    ownLogoName: false,
    ancestorLogoName: false,
    labelSaysLogo: false,
    labelSaysSite: false,
    sourceSaysLogo: false,
    inButton: false,
    order: 0,
    ...partial,
  };
}

describe('scoreLogo', () => {
  it('accepts the usual logo placements', () => {
    const accepted: Partial<LogoFeatures>[] = [
      { inBanner: true, firstInBanner: true },
      { inHomeLink: true },
      { ownLogoName: true, top: 900 },
      { labelSaysLogo: true, sourceSaysLogo: true, top: 900 },
      { ancestorLogoName: true, labelSaysSite: true },
      { inBanner: true, firstInBanner: true, width: 0, height: 0, top: null },
    ];
    for (const partial of accepted) expect(scoreLogo(features(partial)), JSON.stringify(partial)).toBeGreaterThanOrEqual(LOGO_THRESHOLD);
  });

  it('rejects avatars, icons and content images', () => {
    const rejected: Partial<LogoFeatures>[] = [
      {},
      { inBanner: true }, // a later image in the header, e.g. an avatar
      { inBanner: true, firstInBanner: true, inButton: true, technique: 'inline-svg', width: 24, height: 24 },
      { inBanner: true, firstInBanner: true, width: 12, height: 12 },
      { inHomeLink: true, width: 1200, height: 600 },
      { labelSaysSite: true, top: 2000 },
      { sourceSaysLogo: true, top: 2000 },
    ];
    for (const partial of rejected) expect(scoreLogo(features(partial)), JSON.stringify(partial)).toBeLessThan(LOGO_THRESHOLD);
  });
});

describe('rankLogos', () => {
  it('orders best first, breaks ties by document order and drops duplicates', () => {
    const slots = rankLogos([
      features({ selector: 'footer img.logo', ownLogoName: true, inFooter: true, top: 3000, order: 3 }),
      features({ selector: '#b', inHomeLink: true, order: 2 }),
      features({ selector: '#a', inHomeLink: true, order: 1 }),
      features({ selector: 'header a > svg', technique: 'inline-svg', inBanner: true, firstInBanner: true, inHomeLink: true, labelSaysSite: true, width: 160.4, height: 35.6, order: 0 }),
      features({ selector: '#a', inHomeLink: true, order: 5 }),
      features({ selector: '.avatar', inBanner: true, order: 4 }),
    ]);
    expect(slots.map((s) => s.selector)).toEqual(['header a > svg', '#a', '#b', 'footer img.logo']);
    expect(slots[0]).toEqual({ kind: 'header', selector: 'header a > svg', technique: 'inline-svg', width: 160, height: 36, matches: 1 });
    expect(slots[3]?.kind).toBe('other');
  });

  it('drops marks that link to another site, however logo-like (corpus: Element Plus, Vuetify sponsors)', () => {
    const sponsor = features({ selector: '#sponsor', inBanner: true, firstInBanner: true, ownLogoName: true, linksOffSite: true, top: 20 });
    expect(scoreLogo(sponsor)).toBeGreaterThanOrEqual(LOGO_THRESHOLD);
    expect(rankLogos([sponsor])).toEqual([]);
  });

  it('drops marks in a logo wall or carousel, however logo-like', () => {
    const partner = features({ selector: '#partner', ownLogoName: true, labelSaysLogo: true, top: 140, inLogoWall: true });
    expect(scoreLogo(partner)).toBeGreaterThanOrEqual(LOGO_THRESHOLD);
    expect(rankLogos([partner])).toEqual([]);
  });

  it('ranks a text wordmark like any other slot', () => {
    const word = features({ selector: 'a.navbar-brand', technique: 'text', inBanner: true, ownLogoName: true, width: 240, height: 48 });
    expect(rankLogos([word])).toEqual([{ kind: 'header', selector: 'a.navbar-brand', technique: 'text', width: 240, height: 48, matches: 1 }]);
  });

  it('classifies kind by position', () => {
    expect(logoKind(features({ inBanner: true, inHeader: true, top: 900 }))).toBe('header');
    // Corpus (Element Plus): a nav far down the page is a sidebar or table of contents, not the page header.
    expect(logoKind(features({ inBanner: true, top: 900 }))).toBe('other');
    expect(logoKind(features({ inBanner: true, top: null }))).toBe('header');
    expect(logoKind(features({ top: 40 }))).toBe('header');
    expect(logoKind(features({ top: 900 }))).toBe('other');
    expect(logoKind(features({ top: null }))).toBe('other');
    expect(logoKind(features({ inBanner: true, inFooter: true }))).toBe('other');
  });
});

describe('site names and icon sizes', () => {
  it('derives names from title, metadata and hostname', () => {
    expect(siteNames('Dashboard | Acme', ['Acme Cloud'], 'www.acme.com').sort()).toEqual(['acme', 'acme cloud', 'dashboard']);
    expect(siteNames('Harbor Books - Home', [], 'localhost')).toEqual(['harbor books', 'home']);
    expect(siteNames('', [], '')).toEqual([]);
  });

  it('matches labels against site names', () => {
    expect(labelMentionsSite(' Acme ', ['acme'])).toBe(true);
    expect(labelMentionsSite('Acme home', ['acme'])).toBe(true);
    expect(labelMentionsSite('Search', ['acme'])).toBe(false);
    expect(labelMentionsSite('', ['acme'])).toBe(false);
  });

  it('parses icon sizes', () => {
    expect(parseIconSize('32x32')).toEqual({ width: 32, height: 32 });
    expect(parseIconSize('180X180 192x192')).toEqual({ width: 180, height: 180 });
    expect(parseIconSize('any')).toEqual({ width: 32, height: 32 });
    expect(parseIconSize(null)).toEqual({ width: 32, height: 32 });
    expect(parseIconSize('0x0')).toEqual({ width: 32, height: 32 });
    expect(parseIconSize(null, 180)).toEqual({ width: 180, height: 180 });
    expect(parseIconSize('57x57', 180)).toEqual({ width: 57, height: 57 });
  });
});
