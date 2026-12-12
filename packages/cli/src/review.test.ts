import { describe, expect, it } from 'vitest';
import type { Finding } from './drift.js';
import { mergeScans } from './merge.js';
import { formatCheck, formatCheckJson, summarize } from './report.js';
import { formatReview, uncertainties } from './review.js';
import { map, scanned } from './test-helpers.js';

describe('formatReview', () => {
  it('lists roles, variables, slots and the destination', () => {
    const pages = [scanned('http://a/', map())];
    const text = formatReview(pages, mergeScans(pages), 'token-map.json');
    expect(text).toContain('primary   #2563eb  2 variables, 1 literal, foreground #ffffff (1 variable)');
    expect(text).toContain('--primary @ :root = #2563eb');
    expect(text).toContain('secondary not detected');
    expect(text).toMatch(/header\s+img\s+img\.logo\s+120×32/);
    expect(text).toContain('Nothing flagged as uncertain.');
    expect(text).toContain('Wrote token-map.json (pinned)');
  });

  it('flags what detect was unsure about', () => {
    const doubtful = map({
      roles: {},
      logoSlots: [
        { kind: 'header', selector: 'img.a', technique: 'img', width: 1, height: 1 },
        { kind: 'header', selector: 'img.b', technique: 'img', width: 1, height: 1 },
      ],
    });
    const pages = [scanned('http://a/', doubtful, { offHueVariables: ['--primary-red@:root'], cappedBindings: 3, unreadableStylesheets: 1 })];
    const doubts = uncertainties(pages, mergeScans(pages)).join('\n');
    expect(doubts).toContain('--primary-red@:root');
    expect(doubts).toContain('3 bindings left out');
    expect(doubts).toContain('1 stylesheet could not be read');
    expect(doubts).toContain('No primary role');
    expect(doubts).toContain('2 header logo slots');
  });
});

describe('nothing to theme', () => {
  it('says why a page has no brand colour to theme', () => {
    const empty = map({ roles: {} });
    const neutral = [scanned('http://a/', empty, { nothingToTheme: { reason: 'neutral', colors: [] } })];
    const neutralText = formatReview(neutral, mergeScans(neutral), 'm.json');
    expect(neutralText).toContain('http://a/: nothing to theme');
    expect(neutralText).toContain('a neutral design');
    const attribute = [scanned('http://b/', empty, { nothingToTheme: { reason: 'unreachable', colors: ['#ff6600'] } })];
    expect(uncertainties(attribute, mergeScans(attribute)).join('\n')).toContain(
      'Its brand colour (#ff6600) is set by HTML attributes or inline styles, which a theme cannot override',
    );
  });
});

describe('check report', () => {
  const findings: Finding[] = [
    { severity: 'error', code: 'logo-missing', message: 'header logo img.logo matches nothing on any checked page', urls: [] },
    { severity: 'warning', code: 'unreadable-stylesheets', message: '1 stylesheet(s) could not be read', urls: ['http://a/'] },
  ];

  it('fails on errors, and on warnings only when strict', () => {
    expect(summarize(findings, ['http://a/'], 'm.json', false).ok).toBe(false);
    expect(summarize(findings.slice(1), ['http://a/'], 'm.json', false).ok).toBe(true);
    expect(summarize(findings.slice(1), ['http://a/'], 'm.json', true).ok).toBe(false);
  });

  it('formats text and JSON', () => {
    const summary = summarize(findings, ['http://a/'], 'm.json', false);
    const text = formatCheck(summary);
    expect(text).toContain('ERROR logo-missing: header logo img.logo');
    expect(text).toContain('warn  unreadable-stylesheets: 1 stylesheet(s) could not be read [http://a/]');
    expect(text).toContain('DRIFT: 1 error(s), 1 warning(s)');
    expect(JSON.parse(formatCheckJson(summary))).toMatchObject({ ok: false, errors: 1, warnings: 1 });
    expect(formatCheck(summarize([], ['http://a/'], 'm.json', false))).toContain('OK: 0 error(s)');
  });
});
