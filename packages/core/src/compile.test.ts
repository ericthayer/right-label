import { describe, expect, it } from 'vitest';
import { contrastRatio, parseColor, toHex, type Oklch } from './color.js';
import { compileTheme, isSafeVariableName } from './compile.js';
import { isSafeScope } from './scope.js';
import type { RoleBinding, ThemeSpec, TokenMap } from './types.js';

function spec(colors: ThemeSpec['colors'], logos: ThemeSpec['logos'] = {}): ThemeSpec {
  return { version: 1, name: 'Acme', colors, logos };
}

function map(roles: TokenMap['roles'], logoSlots: TokenMap['logoSlots'] = []): TokenMap {
  return { version: 1, pinned: false, roles, logoSlots };
}

function color(input: string): Oklch {
  const parsed = parseColor(input);
  if (!parsed) throw new Error(`expected ${input} to parse`);
  return parsed;
}

/** Asserts the stylesheet is nothing but `<scope> { --name: <safe value>; }` rules. */
function expectOnlyCustomProperties(css: string): void {
  const withoutRules = css.replace(/[^{}]+\{\n(?: {2}--[A-Za-z0-9_-]+: [#0-9a-f.%, /deg]+;\n)+\}\n?/g, '');
  expect(withoutRules.trim()).toBe('');
}

const shadcn = map({
  primary: {
    source: '#0f172a',
    variables: [
      { name: '--primary', scope: ':root', value: '222.2 47.4% 11.2%' },
      { name: '--ring', scope: ':root', value: '222.2 84% 4.9%' },
      { name: '--primary', scope: '.dark', value: '210 40% 98%' },
      { name: '--chart-1', scope: ':root', value: 'var(--primary)' },
    ],
    literals: ['#1e293b'],
    foreground: '#f8fafc',
    foregroundVariables: [{ name: '--primary-foreground', scope: ':root', value: '210 40% 98%' }],
  },
  surface: {
    source: '#ffffff',
    variables: [{ name: '--background', scope: ':root', value: '0 0% 100%' }],
    literals: [],
  },
  text: {
    source: '#020817',
    variables: [{ name: '--foreground', scope: ':root', value: '222.2 84% 4.9%' }],
    literals: [],
  },
});

const bootstrap = map({
  primary: {
    source: '#0d6efd',
    variables: [
      { name: '--bs-primary', scope: ':root', value: '#0d6efd' },
      { name: '--bs-primary-rgb', scope: ':root', value: '13, 110, 253' },
      { name: '--bs-link-color', scope: ':root', value: '#0d6efd' },
      { name: '--bs-link-hover-color', scope: ':root', value: '#0a58ca' },
      { name: '--bs-primary-bg-subtle', scope: ':root', value: '#cfe2ff' },
      { name: '--bs-btn-bg', scope: '.btn-primary', value: '#0d6efd' },
    ],
    literals: ['#0b5ed7', '#0a58ca', '#9ec5fe'],
    foreground: '#ffffff',
  },
});

describe('compileTheme: shadcn-style host', () => {
  const out = compileTheme(spec({ primary: '#f97316' }), shadcn);

  it('re-declares variables as bare HSL channels, grouped by scope', () => {
    const lines = out.css.split('\n');
    expect(lines[0]).toBe(':root {');
    expect(lines[1]).toBe('  --primary: 24.6 95% 53.1%;');
    expect(lines[3]).toBe('  --primary-foreground: 0 0% 0%;');
    expect(lines.slice(4, 7)).toEqual(['}', '', '.dark {']);
    expect(lines.slice(8)).toEqual(['}', '']);
    expect(lines[2]).toMatch(/^ {2}--ring: [\d.]+ [\d.]+% [\d.]+%;$/);
    expect(lines[7]).toMatch(/^ {2}--primary: [\d.]+ [\d.]+% [\d.]+%;$/);
    expect(out.css).not.toContain('--chart-1');
    expectOnlyCustomProperties(out.css);
  });

  it('keeps the ramp ordered: ring darker than primary, dark-mode primary lighter', () => {
    const value = (name: string, scope: string): Oklch => {
      const block = out.css.split('}').find((rule) => rule.trim().startsWith(scope)) ?? '';
      const match = new RegExp(`${name}: ([^;]+);`).exec(block);
      return color(`hsl(${match?.[1] ?? ''})`);
    };
    const primary = value('--primary', ':root');
    expect(value('--ring', ':root').l).toBeLessThan(primary.l);
    expect(value('--primary', '.dark').l).toBeGreaterThan(primary.l);
  });

  it('maps literals and fixes the on-primary foreground without touching the brand colour', () => {
    expect(out.literals['#0f172a']).toBe('#f97316');
    expect(out.literals['#1e293b']).toMatch(/^#[0-9a-f]{6}$/);
    expect(color(out.literals['#1e293b'] ?? '').l).toBeGreaterThan(color('#f97316').l);
    expect(out.warnings).toHaveLength(1);
    expect(out.warnings[0]).toMatchObject({
      role: 'primary',
      foreground: '#f8fafc',
      background: '#f97316',
      required: 4.5,
      fixed: true,
    });
    expect(out.warnings[0]?.ratio).toBeCloseTo(contrastRatio(color('#f8fafc'), color('#f97316')), 6);
  });

  it('only warns in warn mode', () => {
    const warned = compileTheme(spec({ primary: '#f97316' }), shadcn, { contrastMode: 'warn' });
    expect(warned.css).not.toContain('--primary-foreground');
    expect(warned.warnings).toMatchObject([{ role: 'primary', fixed: false }]);
  });

  it('is deterministic and does not mutate its inputs', () => {
    const frozen = JSON.stringify(shadcn);
    expect(compileTheme(spec({ primary: '#f97316' }), shadcn)).toEqual(out);
    expect(JSON.stringify(shadcn)).toBe(frozen);
  });

  it('nudges text when a new surface breaks text contrast', () => {
    const dark = compileTheme(spec({ surface: '#111827' }), shadcn);
    expect(dark.warnings).toMatchObject([{ role: 'surface', foreground: '#020817', background: '#111827', fixed: true }]);
    const match = /--foreground: ([^;]+);/.exec(dark.css);
    const text = color(`hsl(${match?.[1] ?? ''})`);
    expect(contrastRatio(text, color('#111827'))).toBeGreaterThanOrEqual(4.45);
    expect(dark.css).toContain('--background: 220.9 39.3% 11%;');
    expect(contrastRatio(color(dark.literals['#020817'] ?? ''), color('#111827'))).toBeGreaterThanOrEqual(4.5);
  });

  it('nudges a chosen text colour that fails on the host surface, or warns', () => {
    const fixed = compileTheme(spec({ text: '#cbd5e1' }), shadcn);
    expect(fixed.warnings).toMatchObject([{ role: 'text', foreground: '#cbd5e1', background: '#ffffff', fixed: true }]);
    expect(contrastRatio(color(fixed.literals['#020817'] ?? ''), color('#fff'))).toBeGreaterThanOrEqual(4.5);
    const warned = compileTheme(spec({ text: '#cbd5e1' }), shadcn, { contrastMode: 'warn' });
    expect(warned.literals['#020817']).toBe('#cbd5e1');
    expect(warned.warnings).toMatchObject([{ role: 'text', fixed: false }]);
  });

  it('respects minContrast and leaves passing pairs alone', () => {
    const ok = compileTheme(spec({ primary: '#1d4ed8', text: '#111827', surface: '#ffffff' }), shadcn);
    expect(ok.warnings).toEqual([]);
    expect(ok.css).not.toContain('--primary-foreground');
    const strict = compileTheme(spec({ text: '#6b7280' }), shadcn, { minContrast: 7 });
    expect(strict.warnings).toMatchObject([{ role: 'text', required: 7, fixed: true }]);
  });
});

describe('compileTheme: Bootstrap-style host', () => {
  const out = compileTheme(spec({ primary: '#198754' }), bootstrap);

  it('keeps hex as hex and comma RGB channels as comma RGB channels', () => {
    expect(out.css).toContain('  --bs-primary: #198754;');
    expect(out.css).toContain('  --bs-primary-rgb: 25, 135, 84;');
    expect(out.css).toContain('.btn-primary {\n  --bs-btn-bg: #198754;\n}');
    expect(out.css.indexOf(':root {')).toBeLessThan(out.css.indexOf('.btn-primary {'));
    expectOnlyCustomProperties(out.css);
  });

  it('carries the ramp across in order', () => {
    const hover = color(out.literals['#0b5ed7'] ?? '');
    const active = color(out.literals['#0a58ca'] ?? '');
    const tint = color(out.literals['#9ec5fe'] ?? '');
    const brand = color('#198754');
    expect(out.literals['#0d6efd']).toBe('#198754');
    expect(active.l).toBeLessThan(hover.l);
    expect(hover.l).toBeLessThan(brand.l);
    expect(tint.l).toBeGreaterThan(brand.l);
    for (const c of [hover, active, tint]) expect(Math.abs(c.h - brand.h)).toBeLessThan(12);
    expect(out.css).toContain(`--bs-link-hover-color: ${out.literals['#0a58ca'] ?? ''};`);
  });

  it('warns, unfixed, when the foreground has no variables to re-declare', () => {
    const yellow = compileTheme(spec({ primary: '#ffc107' }), bootstrap);
    expect(yellow.warnings).toMatchObject([{ role: 'primary', foreground: '#ffffff', background: '#ffc107', fixed: false }]);
    expect(yellow.css).toContain('--bs-primary: #ffc107;');
    expect(out.warnings).toEqual([]);
  });
});

describe('compileTheme: roles, literals and logos', () => {
  const binding = (source: string, literals: string[] = []): RoleBinding => ({ source, variables: [], literals });

  it('skips roles missing on either side or with unparseable colours', () => {
    const host = map({ primary: binding('#0000ff'), accent: binding('not-a-colour') });
    const out = compileTheme(spec({ primary: 'var(--x)', secondary: '#f00', accent: '#0f0' }), host);
    expect(out).toEqual({ css: '', literals: {}, logos: [], warnings: [] });
  });

  it('accepts any CSS colour in the spec and canonicalises literal keys', () => {
    const host = map({ primary: binding('#00F', ['RGB(0 0 128)', 'junk']) });
    const out = compileTheme(spec({ primary: 'hsl(0 100% 50%)' }), host);
    expect(Object.keys(out.literals)).toEqual(['#0000ff', '#000080']);
    expect(out.literals['#0000ff']).toBe('#ff0000');
  });

  it('gives a contested literal to the first role in COLOR_ROLES order', () => {
    const host = map({ accent: binding('#00ff00', ['#123456']), primary: binding('#0000ff', ['#123456']) });
    const both = compileTheme(spec({ accent: '#ff00ff', primary: '#ff0000' }), host);
    const primaryOnly = compileTheme(spec({ primary: '#ff0000' }), host);
    expect(both.literals['#123456']).toBe(primaryOnly.literals['#123456']);
  });

  it('pairs each logo with every slot of its kind', () => {
    const slot = (kind: 'header' | 'favicon' | 'other', selector: string) =>
      ({ kind, selector, technique: 'img', width: 120, height: 32 }) as const;
    const slots = [slot('favicon', 'link[rel=icon]'), slot('header', 'header img'), slot('header', 'footer img'), slot('other', '.x')];
    const header = { src: '/logo.svg', alt: 'Acme' };
    const out = compileTheme(spec({}, { header, favicon: { src: '/f.ico' } }), map({}, slots));
    expect(out.logos).toEqual([
      { slot: slots[1], asset: header },
      { slot: slots[2], asset: header },
      { slot: slots[0], asset: { src: '/f.ico' } },
    ]);
  });
});

describe('compileTheme: injection resistance', () => {
  const evil = [
    'red; } body { display: none',
    '#fff} * {font-family: x}',
    'red</style><script>alert(1)</script>',
    'url(javascript:alert(1))',
    'expression(alert(1))',
    'rgb(0 0 0); background: url(//evil)',
    '#fff /* */ ; x: y',
    '\\66 66',
  ];

  it('never echoes spec colours', () => {
    for (const value of evil) {
      const out = compileTheme(spec({ primary: value, text: value, surface: value }), shadcn);
      expect(out).toEqual({ css: '', literals: {}, logos: [], warnings: [] });
    }
  });

  it('drops bindings with unsafe names, scopes or values and never echoes the rest', () => {
    const v = (name: string, scope: string, value: string) => ({ name, scope, value });
    const host = map({
      primary: {
        source: '#0000ff',
        variables: [
          v('--ok', ':root', '#0000ff'),
          v('--a: red; } body { display: none } x {--b', ':root', '#0000ff'),
          v('color', ':root', '#0000ff'),
          v('--', ':root', '#0000ff'),
          v('--x', ':root { } body { display: none } x', '#0000ff'),
          v('--x', '} @import url(//evil); x', '#0000ff'),
          v('--x', '@media all', '#0000ff'),
          v('--x', 'a /* c */', '#0000ff'),
          v('--x', '</style><script>', '#0000ff'),
          v('--x', ':root;', '#0000ff'),
          v('--x', '[data-x="', '#0000ff'),
          v('--x', ':is(.a', '#0000ff'),
          v('--x', '.a\\', '#0000ff'),
          v('--x', '.a\n.b', '#0000ff'),
          v('--x', '   ', '#0000ff'),
          v('--y', ':root', '#00f; } body { display: none'),
          v('--y', ':root', '0 0 255 !important'),
          v('--y', ':root', 'url(javascript:alert(1))'),
          v('--fine', '[data-theme="a{b"] > .x:not(.y), .dark', 'ignored-because-brace'),
          v('--attr', '[data-theme="dark"] .x:not(.y), html.dark > body', 'BLUE'),
        ],
        literals: ['#00f; x', '<script>'],
        foreground: '</style>',
        foregroundVariables: [v('--fg', 'x { } y', '#fff')],
      },
    });
    const out = compileTheme(spec({ primary: '#ff0000' }), host);
    expect(out.css).toBe(
      ':root {\n  --ok: #ff0000;\n}\n\n[data-theme="dark"] .x:not(.y), html.dark > body {\n  --attr: #ff0000;\n}\n',
    );
    expect(out.literals).toEqual({ '#0000ff': '#ff0000' });
    expectOnlyCustomProperties(out.css);
  });

  it('survives structurally malformed (untyped) input', () => {
    const junk = { version: 1, pinned: false, roles: { primary: { source: '#00f', variables: 'x', literals: null, foregroundVariables: [null, 3] } }, logoSlots: null };
    const out = compileTheme(spec({ primary: '#f00' }, { header: { src: '/a.svg' } }), junk as unknown as TokenMap);
    expect(out).toEqual({ css: '', literals: { '#0000ff': '#ff0000' }, logos: [], warnings: [] });
    const proto = JSON.parse('{"version":1,"name":"x","colors":{"__proto__":{"primary":"#f00"}},"logos":{}}') as ThemeSpec;
    expect(compileTheme(proto, shadcn).css).toBe('');
  });

  it('validates scopes and names directly', () => {
    expect(isSafeScope(':root')).toBe(true);
    expect(isSafeScope('.dark, [data-theme="dark"]')).toBe(true);
    expect(isSafeScope('a{')).toBe(false);
    expect(isSafeScope(42)).toBe(false);
    expect(isSafeVariableName('--bs-primary_2')).toBe(true);
    expect(isSafeVariableName('--a b')).toBe(false);
    expect(isSafeVariableName('--a\n')).toBe(false);
  });
});

describe('compileTheme: important', () => {
  it('marks every declaration !important only when asked', () => {
    const host = map({
      primary: { source: '#2563eb', variables: [{ name: '--primary', scope: ':root', value: '#2563eb' }], literals: [] },
    });
    expect(compileTheme(spec({ primary: '#e11d48' }), host).css).toBe(':root {\n  --primary: #e11d48;\n}\n');
    expect(compileTheme(spec({ primary: '#e11d48' }), host, { important: true }).css).toBe(
      ':root {\n  --primary: #e11d48 !important;\n}\n',
    );
  });
});

describe('compileTheme: split HSL channels (Bulma)', () => {
  const bulma = map({
    primary: {
      source: '#00d1b2',
      variables: [
        { name: '--bulma-primary-rgb', scope: ':root', value: '0, 209.1, 177.735' },
        { name: '--bulma-primary-h', scope: ':root', value: '171deg', channel: 'h' },
        { name: '--bulma-primary-s', scope: ':root', value: '100%', channel: 's' },
        { name: '--bulma-primary-l', scope: ':root', value: '41%', channel: 'l' },
        // Incomplete or mislabelled groups are never written.
        { name: '--bulma-link-h', scope: ':root', value: '233deg', channel: 'h' },
        { name: '--bulma-link-s', scope: ':root', value: '100%', channel: 's' },
        { name: '--odd-x', scope: ':root', value: '10%', channel: 'l' },
        { name: '--odd-h', scope: ':root', value: '10', channel: 'q' as 'h' },
      ],
      literals: [],
    },
  });

  it('re-declares all three siblings so they compose the brand colour', () => {
    const out = compileTheme(spec({ primary: '#e8590c' }), bulma);
    expectOnlyCustomProperties(out.css);
    const value = (name: string): string => new RegExp(`${name}: ([^;]+);`).exec(out.css)?.[1] ?? '';
    const composed = `hsl(${value('--bulma-primary-h')} ${value('--bulma-primary-s')} ${value('--bulma-primary-l')})`;
    expect(value('--bulma-primary-h')).toMatch(/deg$/);
    expect(toHexOf(composed)).toBe('#e8590c');
    expect(out.css).not.toContain('--bulma-link');
    expect(out.css).not.toContain('--odd');
  });

  it('is ignored by the channel-triplet reader, so older maps and runtimes are unaffected', () => {
    const plain = map({ primary: { ...bulma.roles.primary!, variables: bulma.roles.primary!.variables.map(({ channel: _, ...rest }) => rest) } });
    const out = compileTheme(spec({ primary: '#e8590c' }), plain);
    expect(out.css).toContain('--bulma-primary-rgb');
    expect(out.css).not.toContain('--bulma-primary-h');
  });
});

function toHexOf(input: string): string {
  return toHex(color(input));
}

describe('compileTheme: brand text on its backdrop (textOn)', () => {
  // Python.org: a yellow secondary written on the dark blue band the primary paints.
  const python = (textOn: RoleBinding['textOn']): TokenMap =>
    map({
      primary: { source: '#3776ab', variables: [], literals: ['#1c3b56'] },
      secondary: { source: '#ffd343', variables: [], literals: [], ...(textOn ? { textOn } : {}) },
    });
  const theme = spec({ primary: '#E8590C', secondary: '#1F3A5F' });
  const pair = [{ text: '#ffd343', background: '#1c3b56' }];
  const ratio = (out: ReturnType<typeof compileTheme>): number =>
    contrastRatio(color(out.literals['#ffd343'] ?? ''), color(out.literals['#1c3b56'] ?? ''));

  it('maps as before without textOn, leaving the yellow-on-blue text unreadable', () => {
    const out = compileTheme(theme, python(undefined));
    expect(out.literals['#ffd343']).toBe('#1f3a5f');
    expect(ratio(out)).toBeLessThan(1.5);
    expect(out.warnings).toEqual([]);
  });

  it('moves the role to the nearest readable shade of the brand colour, and says so', () => {
    const out = compileTheme(theme, python(pair));
    const shade = color(out.literals['#ffd343'] ?? '');
    expect(ratio(out)).toBeGreaterThanOrEqual(3);
    expect(Math.abs(shade.h - color('#1F3A5F').h)).toBeLessThan(10);
    expect(out.warnings).toEqual([expect.objectContaining({ role: 'secondary', foreground: '#1f3a5f', background: toHex(color(out.literals['#1c3b56'] ?? '')), required: 3, fixed: true })]);
  });

  it('only warns in warn mode', () => {
    const out = compileTheme(theme, python(pair), { contrastMode: 'warn' });
    expect(out.literals['#ffd343']).toBe('#1f3a5f');
    expect(out.warnings).toEqual([expect.objectContaining({ role: 'secondary', fixed: false })]);
  });

  it('leaves a pair the host itself could not read and a same-ramp backdrop alone', () => {
    for (const textOn of [[{ text: '#ffd343', background: '#ffffff' }], [{ text: '#ffd343', background: '#ffd343' }]]) {
      const out = compileTheme(theme, python(textOn));
      expect(out.literals['#ffd343'], JSON.stringify(textOn)).toBe('#1f3a5f');
      expect(out.warnings).toEqual([]);
    }
  });

  it('leaves the brand colour alone when the text is merely weaker than on the host (above half its contrast)', () => {
    // Yellow on the primary blue is 3.4:1 on the host; #2a4a7a on the new orange is 2.5:1, more than half of that.
    const out = compileTheme(spec({ primary: '#E8590C', secondary: '#2a4a7a' }), python([{ text: '#ffd343', background: '#3776ab' }]));
    expect(out.literals['#ffd343']).toBe('#2a4a7a');
    expect(out.warnings).toEqual([]);
  });
});
