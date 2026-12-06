import { describe, expect, it } from 'vitest';
import {
  anchorSegment,
  attributeSelector,
  buildSelector,
  escapeIdent,
  isGeneratedClassName,
  isGeneratedId,
  stableClasses,
  structuralSelector,
  targetSegments,
  type SelectorNode,
} from './selector.js';

function node(tag: string, extra: Partial<SelectorNode> = {}): SelectorNode {
  return { tag, classes: [], attributes: {}, nthOfType: 1, ...extra };
}

/** Verifier that accepts exactly the listed selectors. */
const unique = (...accepted: string[]) => (selector: string): boolean => accepted.includes(selector);

describe('isGeneratedClassName', () => {
  it.each([
    'css-1abc23', 'css-1q2w3e4', 'css-1x2y3z-MuiButton-root', 'sc-bdVaJa', 'sc-gKsewC', 'bdVaJa', 'kXyzQw',
    'jss42', 'makeStyles-root-12', 'svelte-1x2y3z', 'astro-J7PV25F6', 'jsx-3140626048', 'ng-tns-c12-3',
    'Button_root__3xK2a', 'header__logo___2Hk9s', 'styles-module__logo--aB3dE', '_logo_1k3d2_1', 'Header-module__wrap',
    'x1a2b3c4', 'r-1awozwy',
  ])('%s is generated', (name) => {
    expect(isGeneratedClassName(name)).toBe(true);
  });

  it.each([
    'logo', 'site-logo', 'navbar-brand', 'btn-primary', 'header__logo', 'card__title', 'block__element--modifier',
    'col-md-6', 'h-8', 'mt-4', 'text-2xl', 'w-auto', 'navBar', 'MuiButton-root', 'is-active', 'grid-cols-12',
    'brand_logo', 'logo2', 'header', 'p-button', 'ant-btn', 'v-btn', 'main-nav', 'footer-logo',
  ])('%s is hand-written', (name) => {
    expect(isGeneratedClassName(name)).toBe(false);
  });
});

describe('isGeneratedId', () => {
  it('rejects runtime ids and accepts authored ones', () => {
    for (const id of [':r1:', 'radix-:r0:', 'headlessui-menu-button-3', 'ember123', 'mat-input-0', 'el-1700000000', 'css-1abc23']) {
      expect(isGeneratedId(id), id).toBe(true);
    }
    for (const id of ['logo', 'site-logo', 'masthead', 'header', 'main_nav', 'section-2']) expect(isGeneratedId(id), id).toBe(false);
  });
});

describe('selector pieces', () => {
  it('orders stable classes with logo-ish names first and drops unusable ones', () => {
    expect(stableClasses(['flex', 'css-1abc23', 'md:hidden', 'site-logo', 'w-1/2', 'h-8'])).toEqual(['site-logo', 'flex', 'h-8']);
  });

  it('escapes identifiers and attribute values', () => {
    expect(escapeIdent('a.b:c')).toBe('a\\.b\\:c');
    expect(escapeIdent('1st')).toBe('\\31 st');
    expect(attributeSelector('alt', 'Say "hi"\\')).toBe('[alt="Say \\"hi\\"\\\\"]');
  });

  it('lists target segments from most to least stable', () => {
    const img = node('img', { id: 'brand', classes: ['css-1abc23', 'logo', 'h-8'], attributes: { alt: 'Acme', 'data-testid': 'logo-img' } });
    expect(targetSegments(img)).toEqual(['#brand', 'img[data-testid="logo-img"]', 'img.logo', 'img.h-8', 'img']);
    expect(targetSegments(node('svg', { id: ':r3:', classes: ['sc-bdVaJa'] }))).toEqual(['svg']);
  });

  it('anchors on ids, landmarks, home links and hand-written classes', () => {
    expect(anchorSegment(node('div', { id: 'masthead' }))).toBe('#masthead');
    expect(anchorSegment(node('div', { attributes: { role: 'banner' } }))).toBe('[role="banner"]');
    expect(anchorSegment(node('header', { classes: ['css-1abc23'] }))).toBe('header');
    expect(anchorSegment(node('a', { attributes: { href: '/' }, classes: ['sc-bdVaJa'] }))).toBe('a[href="/"]');
    expect(anchorSegment(node('a', { classes: ['navbar-brand'] }))).toBe('.navbar-brand');
    expect(anchorSegment(node('div', { classes: ['css-1abc23', 'flex'] }))).toBeNull();
    expect(anchorSegment(node('div', { id: ':r1:' }))).toBeNull();
  });

  it('builds a structural path down from the nearest stable id', () => {
    const path = [node('svg'), node('a', { nthOfType: 2 }), node('div', { id: 'top' }), node('body'), node('html')];
    expect(structuralSelector(path)).toBe('#top > a:nth-of-type(2) > svg:nth-of-type(1)');
    expect(structuralSelector([node('img', { nthOfType: 3 }), node('div'), node('body'), node('html')])).toBe(
      'html > body > div:nth-of-type(1) > img:nth-of-type(3)',
    );
  });
});

describe('buildSelector', () => {
  const header = node('header');
  const body = node('body');
  const html = node('html');

  it('prefers a stable id', () => {
    const path = [node('img', { id: 'logo', classes: ['x'] }), header, body, html];
    expect(buildSelector(path, unique('#logo', 'img.x'))).toBe('#logo');
  });

  it('skips generated ids and classes', () => {
    const path = [node('img', { id: ':r1:', classes: ['css-1abc23'], attributes: { 'aria-label': 'Acme' } }), header, body, html];
    const tried: string[] = [];
    const result = buildSelector(path, (selector) => {
      tried.push(selector);
      return selector === 'img[aria-label="Acme"]';
    });
    expect(result).toBe('img[aria-label="Acme"]');
    expect(tried.join(' ')).not.toMatch(/css-1abc23|:r1:/);
  });

  it('never selects on alt or src, which the logo swap rewrites', () => {
    const img = node('img', { attributes: { alt: 'Acme', src: '/logo.svg' } });
    const path = [img, node('a', { attributes: { href: '/about', 'aria-label': 'Acme home' } }), header, body, html];
    const tried: string[] = [];
    const result = buildSelector(path, (selector) => {
      tried.push(selector);
      return selector === 'a[aria-label="Acme home"] > img';
    });
    expect(result).toBe('a[aria-label="Acme home"] > img');
    expect(tried.join(' ')).not.toMatch(/alt=|src=/);
  });

  it('never returns a bare tag, and anchors it on an ancestor instead', () => {
    const path = [node('img'), node('a', { attributes: { href: '/' } }), header, body, html];
    expect(buildSelector(path, unique('img', 'a[href="/"] > img', 'header img'))).toBe('a[href="/"] > img');
    expect(buildSelector(path, unique('img', 'header img'))).toBe('header img');
  });

  it('combines two anchors when one is not enough', () => {
    const path = [node('svg'), node('a', { classes: ['brand'] }), node('div', { classes: ['css-9zzzz1'] }), header, body, html];
    expect(buildSelector(path, unique('header .brand svg'))).toBe('header .brand svg');
  });

  it('falls back to a structural path, and to null when nothing verifies', () => {
    const path = [node('img', { nthOfType: 2 }), node('div', { classes: ['css-9zzzz1'] }), body, html];
    const structural = 'html > body > div:nth-of-type(1) > img:nth-of-type(2)';
    expect(buildSelector(path, unique(structural))).toBe(structural);
    expect(buildSelector(path, () => false)).toBeNull();
    expect(buildSelector([], () => true)).toBeNull();
  });

  it('treats a throwing verifier as a miss', () => {
    const path = [node('img', { id: 'logo' }), body, html];
    expect(buildSelector(path, () => { throw new Error('bad selector'); })).toBeNull();
  });
});
