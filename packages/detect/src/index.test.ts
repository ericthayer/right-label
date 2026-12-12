import { beforeEach, describe, expect, it } from 'vitest';
import { detectLogoSlots, detectTokenMap, detectWithReport } from './index.js';

function page(head: string, body: string): Document {
  document.head.innerHTML = head;
  document.body.innerHTML = body;
  return document;
}

beforeEach(() => {
  document.documentElement.removeAttribute('class');
  document.title = '';
});

describe('detectTokenMap in a DOM without layout', () => {
  it('reads variables through the CSSOM, including grouping rules (@layer is covered in the browser run: happy-dom drops it)', async () => {
    const doc = page(
      `<style>
        @media all { :root { --background: 0 0% 100%; --foreground: 222.2 84% 4.9%; --primary: 221.2 83.2% 53.3%; --primary-foreground: 210 40% 98%; } }
        .dark { --primary: 217.2 91.2% 59.8%; }
        @media (min-width: 1px) { .btn { background-color: hsl(var(--primary)); color: hsl(var(--primary-foreground)); } .btn:hover { background-color: #1d4ed8; } }
      </style>`,
      '<button class="btn">Go</button>',
    );
    const map = await detectTokenMap(doc);
    expect(map.version).toBe(1);
    expect(map.pinned).toBe(false);
    expect(map.roles.primary?.source).toBe('#2563eb');
    expect(map.roles.primary?.variables).toEqual([
      { name: '--primary', scope: ':root', value: '221.2 83.2% 53.3%' },
      { name: '--primary', scope: '.dark', value: '217.2 91.2% 59.8%' },
    ]);
    expect(map.roles.primary?.literals).toEqual(['#1d4ed8']);
    expect(map.roles.primary?.foreground).toBe('#f8fafc');
    expect(map.roles.primary?.foregroundVariables?.[0]?.name).toBe('--primary-foreground');
    expect(map.roles.text?.variables[0]?.name).toBe('--foreground');
    expect(map.coverage).toBeGreaterThanOrEqual(0);
    expect(map.coverage).toBeLessThanOrEqual(1);
    for (const binding of Object.values(map.roles)) {
      for (const hex of [binding.source, ...binding.literals, ...(binding.foreground === undefined ? [] : [binding.foreground])]) {
        expect(hex).toMatch(/^#[0-9a-f]{6}([0-9a-f]{2})?$/);
      }
    }
  });

  it('does not throw on strange CSS and does not touch the DOM', async () => {
    const doc = page(
      `<style>
        :root { --primary: ; --x: var(--x); --y: var(--missing); --z: rgb(; --w: 1 2; }
        @media (weird: 1) { .a { color: notacolor; background: url( } }
        .b { color: #12345; background: linear-gradient(, , ); box-shadow: 0 0 0 9999px; }
        @font-face { font-family: X; }
        @keyframes k { from { color: red } }
      </style><style></style>`,
      '<div style="color: nope">x</div><svg><svg></svg></svg>',
    );
    const before = doc.documentElement.outerHTML;
    const report = await detectWithReport(doc);
    expect(report.tokenMap.version).toBe(1);
    expect(report.tokenMap.roles.primary).toBeUndefined();
    expect(report.stats.nothingToTheme).toEqual({ reason: 'neutral', colors: [] });
    expect(doc.documentElement.outerHTML).toBe(before);
  });

  it('resolves on an empty document', async () => {
    const map = await detectTokenMap(page('', ''));
    expect(map).toMatchObject({ version: 1, pinned: false, logoSlots: [] });
  });
});

describe('detectLogoSlots', () => {
  it('ranks header logos first, skips icons and generated classes, and appends favicons', () => {
    document.title = 'Dashboard | Acme';
    const doc = page(
      `<link rel="icon" sizes="32x32" href="/favicon-32.png"><link rel="icon" sizes="16x16" href="/favicon-16.png">
       <link rel="apple-touch-icon" href="/apple.png">`,
      `<header>
         <a href="/" class="sc-bdVaJa"><img class="css-1abc23" src="/static/logo.3f2a1b.svg" alt="Acme" width="120" height="32"></a>
         <button><svg width="24" height="24"></svg></button>
         <img src="/avatars/42.png" alt="Jane" width="32" height="32">
       </header>
       <main><img src="/hero.jpg" alt="A harbour at dusk"><img class="partner-logo" src="/p/one.png"></main>
       <footer><div><svg id="footer-logo" width="100" height="24"><title>Acme logo</title></svg></div></footer>`,
    );
    const slots = detectLogoSlots(doc);
    expect(slots).toEqual([
      { kind: 'header', selector: 'a[href="/"] > img', technique: 'img', width: 120, height: 32, matches: 1 },
      { kind: 'other', selector: '#footer-logo', technique: 'inline-svg', width: 100, height: 24, matches: 1 },
      { kind: 'favicon', selector: 'link[rel="icon"][sizes="32x32"]', technique: 'link-icon', width: 32, height: 32, matches: 1 },
      { kind: 'favicon', selector: 'link[rel="icon"][sizes="16x16"]', technique: 'link-icon', width: 16, height: 16, matches: 1 },
      { kind: 'favicon', selector: 'link[rel="apple-touch-icon"]', technique: 'link-icon', width: 180, height: 180, matches: 1 },
    ]);
    for (const slot of slots) expect(doc.querySelectorAll(slot.selector)).toHaveLength(1);
  });

  it('anchors an unlabelled logo on the home link instead of a hashed class', () => {
    const doc = page('', '<nav><a href="/"><svg class="css-9x8y7z" width="90" height="20"></svg></a><a href="/docs"><svg width="20" height="20"></svg></a></nav>');
    expect(detectLogoSlots(doc)).toEqual([
      { kind: 'header', selector: 'a[href="/"] > svg', technique: 'inline-svg', width: 90, height: 20, matches: 1 },
    ]);
  });

  it('finds a second mark labelled with the name on the banner logo, and sizes a bare favicon', () => {
    document.title = 'Hard-coded colours';
    const doc = page(
      '<link rel="icon" href="favicon.svg" type="image/svg+xml">',
      `<header>
         <img class="logo" src="logo.svg" alt="Acme">
         <svg class="mark" viewBox="0 0 40 40" role="img" aria-label="Acme mark"><circle cx="20" cy="20" r="18"/></svg>
         <svg class="search" viewBox="0 0 20 20" role="img" aria-label="Search"><circle cx="10" cy="10" r="8"/></svg>
         <span class="title">Acme Console</span>
       </header>`,
    );
    expect(detectLogoSlots(doc)).toEqual([
      { kind: 'header', selector: 'img.logo', technique: 'img', width: 0, height: 0, matches: 1 },
      { kind: 'header', selector: 'svg[aria-label="Acme mark"]', technique: 'inline-svg', width: 0, height: 0, matches: 1 },
      { kind: 'favicon', selector: 'link[rel="icon"]', technique: 'link-icon', width: 32, height: 32, matches: 1 },
    ]);
  });

  it('tells identical favicon links apart by position, never by href', () => {
    const doc = page('<link rel="icon" href="/a.png"><link rel="icon" href="/b.png">', '');
    const selectors = detectLogoSlots(doc).map((slot) => slot.selector);
    expect(selectors).toHaveLength(2);
    for (const selector of selectors) {
      expect(selector).not.toMatch(/href|src|alt/);
      expect(doc.querySelectorAll(selector)).toHaveLength(1);
    }
  });

  it('does not treat a generic logo label as the site name', () => {
    const doc = page('', '<nav><img class="logo" src="/l.svg" alt="Home"><svg role="img" aria-label="Home feed"></svg></nav>');
    expect(detectLogoSlots(doc).map((slot) => slot.selector)).toEqual(['img.logo']);
  });

  it('skips marks that link to another site, and fragment-only links (corpus: Element Plus, Vuetify, Chakra, Catalyst)', () => {
    const doc = page(
      '<base href="https://acme.test/docs/">',
      `<header>
         <a href="/"><img class="logo" src="/l.svg" alt="Acme"></a>
         <a href="https://opencollective.com/acme" aria-label="Sponsor Acme"><svg class="logo-oc" width="16" height="16"></svg></a>
       </header>
       <main><aside><nav>
         <a href="https://sponsor.example/"><img src="/s.png" alt="Sponsor" width="95" height="42"></a>
         <a href="#"><svg width="20" height="20"></svg></a>
       </nav></aside></main>`,
    );
    expect(detectLogoSlots(doc)).toEqual([{ kind: 'header', selector: 'img.logo', technique: 'img', width: 0, height: 0, matches: 1 }]);
  });

  it('keeps a logo that links to another host of the same site', () => {
    const doc = page('<base href="https://docs.acme.test/guide/">', '<header><a href="https://www.acme.test/"><img class="logo" src="/l.svg"></a></header>');
    expect(detectLogoSlots(doc).map((slot) => slot.selector)).toEqual(['img.logo']);
  });

  it('returns nothing for a page without logos', () => {
    expect(detectLogoSlots(page('', '<main><p>Hello</p><img src="/photo.jpg" alt="A photo"></main>'))).toEqual([]);
  });
});
