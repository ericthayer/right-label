/** Turns `compileTheme` contrast warnings, and a page with nothing to theme, into the design's notice copy. */
import { contrastRatio, parseColor, type ContrastWarning, type Oklch, type TokenMap } from '@right-label/core';
import { bindingOf, normalizeColor, ROLE_LABELS } from './state.js';

export interface NoticeCopy {
  /** Pairs the compiled theme already corrects. */
  readonly fixed: readonly string[];
  /** Pairs that still fail. */
  readonly unfixed: readonly string[];
  /** Set when the map has no brand role: the colours set here will not show on the page. */
  readonly empty: string | null;
}

const BLACK: Oklch = { l: 0, c: 0, h: 0, alpha: 1 };
const WHITE: Oklch = { l: 1, c: 0, h: 0, alpha: 1 };

/** Rounded down, so a failing 4.46 never reads as a passing "4.5". */
function ratio(value: number): string {
  return `${(Math.floor(value * 10) / 10).toFixed(1)}:1`;
}

function tone(hex: string): string {
  if (hex === '#ffffff') return 'White';
  if (hex === '#000000') return 'Black';
  const color = parseColor(hex);
  return color !== null && color.l > 0.6 ? 'Light' : 'Dark';
}

/**
 * A warning is about the host's on-colour (button text) unless it is the
 * text-on-surface pair. Core reports both with a role, so tell them apart by
 * whether the failing foreground is the role's declared on-colour.
 */
function isForegroundPair(warning: ContrastWarning, tokenMap: TokenMap): boolean {
  if (warning.role !== 'text' && warning.role !== 'surface') return true;
  const foreground = bindingOf(tokenMap, warning.role)?.foreground;
  return typeof foreground === 'string' && normalizeColor(foreground) === warning.foreground;
}

function describe(warning: ContrastWarning, tokenMap: TokenMap): string {
  const required = ratio(warning.required);
  if (isForegroundPair(warning, tokenMap)) {
    const role = ROLE_LABELS[warning.role];
    const subject = `${tone(warning.foreground)} button text on ${role}`;
    const background = parseColor(warning.background);
    if (!warning.fixed || background === null) {
      return `${subject} is ${ratio(warning.ratio)}; ${required} is needed. The app has no label color to adjust.`;
    }
    const onBlack = contrastRatio(BLACK, background);
    const onWhite = contrastRatio(WHITE, background);
    const after = Math.max(onBlack, onWhite);
    return `${subject} was ${ratio(warning.ratio)}. Labels now use ${onBlack >= onWhite ? 'dark' : 'light'} text at ${ratio(after)}.`;
  }
  if (warning.fixed) return `Text on Surface was ${ratio(warning.ratio)}. Text was adjusted to reach ${required}.`;
  return `Text on Surface is ${ratio(warning.ratio)}; ${required} is needed. Pick a lighter or darker color.`;
}

/**
 * Copy for a map with no primary, secondary or accent: detect found no brand
 * colour a theme can change (a neutral design, or colours set by HTML
 * attributes), so picking colours here changes nothing on the page.
 */
export function nothingToThemeCopy(tokenMap: TokenMap): string | null {
  if ((['primary', 'secondary', 'accent'] as const).some((role) => bindingOf(tokenMap, role) !== null)) return null;
  const logos: unknown = tokenMap.logoSlots;
  const hasHeader = Array.isArray(logos) && tokenMap.logoSlots.some((slot) => slot.kind === 'header');
  return `No brand color was found on this page that a theme can change, so colors set here will not show.${hasHeader ? ' Your logo still applies.' : ''}`;
}

export function noticeCopy(warnings: readonly ContrastWarning[], tokenMap: TokenMap): NoticeCopy {
  const fixed: string[] = [];
  const unfixed: string[] = [];
  for (const warning of warnings) (warning.fixed ? fixed : unfixed).push(describe(warning, tokenMap));
  return { fixed, unfixed, empty: nothingToThemeCopy(tokenMap) };
}
