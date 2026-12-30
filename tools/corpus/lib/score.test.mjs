// Scorer rules on synthetic snapshots. Run: node --test tools/corpus/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compare } from './compare.mjs';
import { scoreSite } from './report.mjs';

const theme = { primary: [232, 89, 12], secondary: [31, 58, 95], accent: [15, 118, 110] };
const rgb = (/** @type {number[]} */ c) => `rgb(${c.slice(0, 3).join(', ')})`;

/** One element record; `paint` maps props to [r,g,b,a]. */
function rec(sel, paint, { kind = null, rect = [0, 0, 100, 20], back = [255, 255, 255, 1], status = null } = {}) {
  return {
    sel, kind, status, inline: false, rect, font: ['x', '16px', '400', 'normal', 'normal'], back,
    paint: Object.fromEntries(Object.entries(paint).map(([p, c]) => [p, c[3] === 1 ? rgb(c) : `rgba(${c.join(', ')})`])),
    cols: Object.fromEntries(Object.entries(paint).map(([p, c]) => [p, [c]])),
  };
}
function run(before, after, opts = {}) {
  return compare({ A: before, B: before, C: after, D: before, C2: after, logoIndex: -1, theme, mapped: new Set(), sources: [], ...opts });
}

test('a gray element that turns orange is a false recolor', () => {
  const m = run([rec('p', { color: [80, 80, 80, 1] })], [rec('p', { color: [232, 89, 12, 1] })]);
  assert.equal(m.falseRecolors.neutral, 1);
});

test('a change confined to sub-10% alpha paint is invisible, not a false recolor', () => {
  const b = rec('a', { color: [80, 80, 80, 1], 'border-top-color': [66, 42, 213, 0.05] }, { kind: 'link' });
  const c = rec('a', { color: [80, 80, 80, 1], 'border-top-color': [232, 89, 12, 0.05] }, { kind: 'link' });
  const m = run([b], [c]);
  assert.equal(m.falseRecolors.neutral, 0);
  assert.equal(m.invisible, 1);
});

test('an icon taking its recolored button color follows the control', () => {
  const button = (c) => rec('button', { color: c, 'border-top-color': c }, { kind: 'button', rect: [0, 0, 100, 30] });
  const icon = (c) => rec('button > svg', { fill: c }, { rect: [5, 5, 16, 16] });
  const gray = [108, 117, 125, 1];
  const navy = [31, 58, 95, 1];
  const m = run([button(gray), icon(gray)], [button(navy), icon(navy)], { sources: [[108, 117, 125]] });
  assert.equal(m.falseRecolors.neutral, 0);
  assert.equal(m.followsControl, 1);
  // The same icon outside any recolored control still counts.
  const alone = run([icon(gray)], [icon(navy)]);
  assert.equal(alone.falseRecolors.neutral, 1);
});

test('neutral text whose recorded backdrop changed is a contrast fix', () => {
  const b = rec('a "View demo"', { color: [255, 255, 255, 1] }, { back: [2, 6, 23, 1] });
  const c = rec('a "View demo"', { color: [0, 0, 0, 1] }, { back: [232, 89, 12, 1] });
  const m = run([b], [c]);
  assert.equal(m.contrastAdjusted, 1);
  assert.equal(m.falseRecolors.neutral, 0);
});

test('expect.notBrand: not a brand surface, and a change is a false recolor', () => {
  const purple = [168, 85, 247, 1];
  const b = rec('button "Help"', { 'background-color': purple }, { kind: 'button' });
  const c = rec('button "Help"', { 'background-color': [31, 58, 95, 1] }, { kind: 'button' });
  const plain = run([b], [c]);
  assert.equal(plain.brand.changed, 1);
  const m = run([b], [c], { notBrand: [[168, 85, 247]] });
  assert.equal(m.brand.total, 0);
  assert.equal(m.falseRecolors.notBrand, 1);
});

test('text whose contrast halves to below 3:1 is made hard to read; a small drop is not', () => {
  const dark = [43, 91, 132, 1];
  const b = rec('h1', { color: [255, 211, 67, 1] }, { back: dark });
  const c = rec('h1', { color: [31, 58, 95, 1] }, { back: dark });
  assert.equal(run([b], [c]).illegible.count, 1);
  const tint = [240, 240, 250, 1];
  const nav = run([rec('a', { color: [0, 92, 187, 1] }, { back: tint, kind: 'link' })], [rec('a', { color: [232, 89, 12, 1] }, { back: tint, kind: 'link' })]);
  assert.equal(nav.illegible.count, 0);
  const hidden = run([rec('h2', { color: [0, 0, 0, 1] }, { rect: [0, 0, 1, 1] })], [rec('h2', { color: [0, 0, 0, 1] }, { rect: [0, 0, 1, 1], back: [9, 21, 38, 1] })]);
  assert.equal(hidden.illegible.count, 0);
});

test('a CSS-background logo replaced by the tenant data: PNG is a logo swap', () => {
  const b = rec('a.logo', { color: [0, 0, 0, 1] });
  b.paint['background-image'] = 'url("https://example.org/logo.svg")';
  const c = structuredClone(b);
  c.paint['background-image'] = 'url("data:image/png;base64,AAAA")';
  const m = run([b], [c]);
  assert.equal(m.logoSwap, 1);
  assert.equal(m.falseRecolors.neutral, 0);
});

/** A result shell for scoreSite. */
function result({ metrics = {}, detection = {}, logo = {}, ...rest } = {}) {
  const base = run([], []);
  return {
    ok: true, mode: 'replay', failedRequests: [], errors: { introduced: [] },
    metrics: { ...base, foreignLogo: { painted: 1, foreign: 0, examples: [] }, ...metrics },
    detection: { coverage: 0.9, roles: { primary: { source: '#0d6efd' } }, stats: { unreadableStylesheets: 0 }, ...detection },
    logo: { found: true, sizeKept: true, swapped: true, selectorLost: false, pageLogos: ['a > img'], ...logo },
    ...rest,
  };
}

test('no logo slot warns only when the page header shows a logo', () => {
  assert.equal(scoreSite(result({ logo: { found: false, pageLogos: [] } })).status, 'pass');
  assert.equal(scoreSite(result({ logo: { found: false, pageLogos: ['a > img.logo'] } })).status, 'warn');
  assert.equal(scoreSite(result({ logo: { found: false, pageLogos: undefined } })).status, 'warn');
});

test('low detect coverage is overruled only by >= 75% of >= 3 measured brand surfaces', () => {
  const brand = (changed, total) => ({ total, changed, byKind: {}, missed: [] });
  assert.equal(scoreSite(result({ detection: { coverage: 0.3 }, metrics: { brand: brand(39, 43) } })).status, 'pass');
  assert.equal(scoreSite(result({ detection: { coverage: 0.3 }, metrics: { brand: brand(30, 43) } })).status, 'warn');
  assert.equal(scoreSite(result({ detection: { coverage: 0.3 }, metrics: { brand: brand(2, 2) } })).status, 'warn');
});

test('nothing to theme is n/a only when neutral and no brand surface; unreachable still warns', () => {
  const neutral = { coverage: 0.99, roles: {}, stats: { unreadableStylesheets: 0, nothingToTheme: { reason: 'neutral', colors: [] } } };
  assert.equal(scoreSite(result({ detection: neutral })).status, 'n/a');
  assert.equal(scoreSite(result({ detection: neutral, metrics: { brand: { total: 2, changed: 0, byKind: {}, missed: [] } } })).status, 'warn');
  const unreachable = { coverage: 0.9, roles: {}, stats: { unreadableStylesheets: 0, nothingToTheme: { reason: 'unreachable', colors: ['#ff6600'] } } };
  assert.equal(scoreSite(result({ detection: unreachable })).status, 'warn');
  // A fail still wins over n/a.
  assert.equal(scoreSite(result({ detection: neutral, metrics: { layout: { diffs: 1, examples: [], notReverted: 0 } } })).status, 'fail');
});

test('a status button whose only change is its link-blue focus ring is not a status recolor', () => {
  const red = [255, 102, 133, 1];
  const navy = [31, 58, 95];
  const button = (/** @type {Record<string, number[]>} */ paint) =>
    rec('button.is-danger', { 'background-color': red, color: [36, 0, 7, 1], ...paint }, { kind: 'button', status: 'danger' });
  const blueRing = { 'border-top-color': [66, 88, 255, 1], 'box-shadow': [66, 88, 255, 0.25] };
  const themedRing = { 'border-top-color': [...navy, 1], 'box-shadow': [...navy, 0.25] };
  const m = run([button(blueRing)], [button(themedRing)]);
  assert.equal(m.falseRecolors.status, 0);
  assert.equal(m.statusRing, 1);

  // Everything else on a status element still counts: the fill with the ring, the text, a red or gray edge.
  const count = (/** @type {any} */ before, /** @type {any} */ after) => run([button(before)], [button(after)]).falseRecolors.status;
  assert.equal(count(blueRing, { ...themedRing, 'background-color': [...navy, 1] }), 1);
  assert.equal(count({ color: [66, 88, 255, 1] }, { color: [...navy, 1] }), 1);
  assert.equal(count({ 'border-top-color': red }, { 'border-top-color': [...navy, 1] }), 1);
  assert.equal(count({ 'border-top-color': [120, 120, 120, 1] }, { 'border-top-color': [...navy, 1] }), 1);
});
