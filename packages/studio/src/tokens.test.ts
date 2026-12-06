import { contrastRatio, parseColor, type Oklch } from '@right-label/core';
import { describe, expect, it } from 'vitest';
import { DARK, LIGHT, TOKEN_NAMES, tokenDeclarations, type Palette, type TokenName } from './tokens.js';

function color(palette: Palette, name: TokenName, behind: TokenName = 'panel'): Oklch {
  // A transparent fill shows what is behind it.
  const value = palette[name] === 'transparent' ? palette[behind] : palette[name];
  const parsed = parseColor(value);
  if (parsed === null) throw new Error(`${name} is not a colour: ${value}`);
  return parsed;
}

/** Every text colour the studio draws, on every background it draws it on. */
const TEXT_PAIRS: readonly (readonly [TokenName, TokenName])[] = [
  ['ink', 'ground'], // body, intro heading
  ['ink', 'panel'], // header, rows, notices, footer
  ['muted', 'ground'], // intro subcopy, helper text, "unchanged" hex value
  ['muted', 'panel'], // section headings, detection lines, notice text, status
  ['muted', 'divider'], // origin chip
  ['ink', 'divider'], // clear button hover
  ['primary-ink', 'primary-fill'], // Save theme
  ['ink', 'secondary-fill'], // Export, Replace file, Capture from site
  ['stage-ink', 'stage'], // "Yours" tile
  ['stage-muted', 'stage'], // logo placeholders
  ['stage-muted', 'stage-alt'],
  ['danger', 'ground'], // errors (embedded sits on the host page / ground)
  ['danger', 'panel'], // errors inside the colour card
];

/** Non-text boundaries that identify a control or state (WCAG 1.4.11). */
const BOUNDARY_PAIRS: readonly (readonly [TokenName, TokenName])[] = [
  ['input-border', 'panel'], // hex field edge against its row
  ['input-border', 'ground'], // hex field edge against its own fill
  ['danger', 'panel'], // invalid hex field border
  ['focus', 'panel'], // focus ring
  ['focus', 'ground'],
  ['ink', 'border'], // coverage meter fill on its track
  ['ink', 'panel'], // notice border
];

describe.each([
  ['dark', DARK],
  ['light', LIGHT],
] as const)('%s palette', (_name, palette) => {
  it.each(TEXT_PAIRS)('%s text on %s meets 4.5:1', (fg, bg) => {
    expect(contrastRatio(color(palette, fg, bg), color(palette, bg))).toBeGreaterThanOrEqual(4.5);
  });

  it.each(BOUNDARY_PAIRS)('%s against %s meets 3:1', (fg, bg) => {
    expect(contrastRatio(color(palette, fg, bg), color(palette, bg))).toBeGreaterThanOrEqual(3);
  });

  it('defines every token as a parseable colour', () => {
    for (const name of TOKEN_NAMES) expect(parseColor(palette[name]), name).not.toBeNull();
  });
});

describe('tokenDeclarations', () => {
  it('aliases each public --rl-* property with the palette value as fallback', () => {
    const css = tokenDeclarations(DARK);
    expect(css).toContain('--_ground: var(--rl-ground, #0E1014);');
    expect(css).toContain('--_primary-fill: var(--rl-primary-fill, #ECEEF2);');
    expect(css.split(';').length - 1).toBe(TOKEN_NAMES.length);
  });

  it('keeps the approved dark values', () => {
    expect(DARK).toMatchObject({
      ground: '#0E1014',
      panel: '#16191F',
      border: '#2A2F38',
      divider: '#22262E',
      'control-border': '#3A404B',
      ink: '#ECEEF2',
      muted: '#A1A8B5',
    });
  });
});
