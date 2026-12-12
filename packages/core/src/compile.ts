import { clampToGamut, contrastRatio, ensureContrast, parseColor, remapColor, toHex, type Oklch } from './color.js';
import { groupSplitChannels, HSL_CHANNELS, parseVariableValue, serializeChannel, serializeValue } from './css-value.js';
import { isLogoSrc } from './logo-src.js';
import { isSafeScope } from './scope.js';
import {
  COLOR_ROLES,
  LOGO_SLOT_KINDS,
  type ColorRole,
  type CompiledTheme,
  type ContrastWarning,
  type LogoReplacement,
  type RoleBinding,
  type ThemeSpec,
  type TokenMap,
  type VariableBinding,
} from './types.js';

export interface CompileOptions {
  /** Minimum text contrast. Defaults to WCAG AA, 4.5. */
  readonly minContrast?: number;
  /** `warn` reports failing pairs; `fix` also corrects them. Default `fix`. */
  readonly contrastMode?: 'warn' | 'fix';
  /**
   * Marks every declaration `!important`, so the overrides win over host
   * inline styles, more specific rules and source order. The runtime and the
   * server both set it, so the server's first paint and the runtime's sheet
   * resolve the same way. Default false.
   */
  readonly important?: boolean;
}

const DEFAULT_MIN_CONTRAST = 4.5;
const VARIABLE_NAME = /^--[A-Za-z0-9_-]{1,126}$/;
/**
 * Brand-coloured text (links, headings, labels written in a role's ramp)
 * must stay at least this readable on its backdrop: WCAG's floor for large
 * text and UI. Body text is the text role's job, checked at `minContrast`.
 */
const BRAND_TEXT_CONTRAST = 3;
/** Lightness step of the search for a readable shade of a role's target. */
const SHADE_STEP = 0.01;
const BRAND_ROLES: readonly ColorRole[] = ['primary', 'secondary', 'accent'];
const BLACK: Oklch = { l: 0, c: 0, h: 0, alpha: 1 };
const WHITE: Oklch = { l: 1, c: 0, h: 0, alpha: 1 };

/** A role the spec re-colours, or (text/surface only) one whose target a contrast fix moved. */
interface RolePlan {
  readonly role: ColorRole;
  readonly binding: RoleBinding;
  readonly from: Oklch;
  readonly to: Oklch;
}

/** scope → (variable name → serialised value), both in first-seen order. */
type Declarations = Map<string, Map<string, string>>;

/**
 * True for custom property names that are safe to write verbatim.
 *
 * @internal Shared between Right Label packages; not covered by semver (docs/api.md).
 */
export function isSafeVariableName(name: unknown): name is string {
  return typeof name === 'string' && VARIABLE_NAME.test(name);
}

function parseMaybe(value: unknown): Oklch | null {
  return typeof value === 'string' ? parseColor(value) : null;
}

function listOf<T>(value: readonly T[] | undefined): readonly T[] {
  return Array.isArray(value) ? value : [];
}

function isObject(value: unknown): value is object {
  return typeof value === 'object' && value !== null;
}

function hostBinding(tokenMap: TokenMap, role: ColorRole): RoleBinding | null {
  const roles: unknown = tokenMap.roles;
  if (!isObject(roles) || !Object.hasOwn(roles, role)) return null;
  const binding = tokenMap.roles[role];
  return isObject(binding) ? binding : null;
}

function specColor(spec: ThemeSpec, role: ColorRole): Oklch | null {
  const colors: unknown = spec.colors;
  if (!isObject(colors) || !Object.hasOwn(colors, role)) return null;
  return parseMaybe(spec.colors[role]);
}

function declare(
  declarations: Declarations,
  variable: VariableBinding,
  value: string,
  override: boolean,
): void {
  const scope = variable.scope.trim();
  let block = declarations.get(scope);
  if (!block) {
    block = new Map<string, string>();
    declarations.set(scope, block);
  }
  if (override || !block.has(variable.name)) block.set(variable.name, value);
}

/**
 * Re-declares each interpretable variable through `recolor`, keeping its
 * authored format. Returns how many declarations were written.
 */
function declareAll(
  declarations: Declarations,
  variables: readonly VariableBinding[] | undefined,
  recolor: (authored: Oklch) => Oklch,
  override: boolean,
): number {
  let written = 0;
  const split: VariableBinding[] = [];
  for (const variable of listOf(variables)) {
    if (!isObject(variable)) continue;
    if (!isSafeVariableName(variable.name) || !isSafeScope(variable.scope)) continue;
    if (variable.channel !== undefined) {
      split.push(variable);
      continue;
    }
    const parsed = parseVariableValue(variable.value);
    if (!parsed) continue;
    declare(declarations, variable, serializeValue(recolor(parsed.color), parsed.format), override);
    written += 1;
  }
  // Split HSL channels: the three siblings compose one colour, recoloured once and written back channel by channel.
  for (const group of groupSplitChannels(split, (variable) => HSL_CHANNELS.find((channel) => channel === variable.channel) ?? null)) {
    const color = recolor(group.color);
    for (const channel of HSL_CHANNELS) {
      declare(declarations, group.parts[channel], serializeChannel(color, channel, group.degrees), override);
    }
    written += 3;
  }
  return written;
}

function renderCss(declarations: Declarations, important: boolean): string {
  const priority = important ? ' !important' : '';
  const rules: string[] = [];
  for (const [scope, block] of declarations) {
    const lines = [...block].map(([name, value]) => `  ${name}: ${value}${priority};`);
    rules.push(`${scope} {\n${lines.join('\n')}\n}`);
  }
  return rules.length > 0 ? `${rules.join('\n\n')}\n` : '';
}

function minContrastOf(options: CompileOptions): number {
  const value = options.minContrast;
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_MIN_CONTRAST;
  return Math.min(21, Math.max(1, value));
}

function opaque(color: Oklch): Oklch {
  return color.alpha === 1 ? color : { ...color, alpha: 1 };
}

/**
 * Checks text on surface once both are known (new or host values) and at
 * least one of them is changed by the spec. In fix mode the text target is
 * nudged; the returned plan replaces (or adds) the text role's plan.
 */
function checkTextOnSurface(
  plans: Map<ColorRole, RolePlan>,
  tokenMap: TokenMap,
  minContrast: number,
  fix: boolean,
): ContrastWarning | null {
  const textPlan = plans.get('text');
  const surfacePlan = plans.get('surface');
  if (!textPlan && !surfacePlan) return null;
  const textBinding = textPlan?.binding ?? hostBinding(tokenMap, 'text');
  const textFrom = textPlan?.from ?? parseMaybe(textBinding?.source);
  const text = textPlan?.to ?? textFrom;
  const surface = surfacePlan?.to ?? parseMaybe(hostBinding(tokenMap, 'surface')?.source);
  if (!textBinding || !textFrom || !text || !surface) return null;

  const ratio = contrastRatio(text, surface);
  if (ratio >= minContrast) return null;
  let fixed = false;
  if (fix) {
    const nudged = { ...ensureContrast(opaque(text), surface, minContrast), alpha: text.alpha };
    plans.set('text', { role: 'text', binding: textBinding, from: textFrom, to: nudged });
    fixed = contrastRatio(nudged, surface) >= minContrast;
  }
  return {
    role: textPlan ? 'text' : 'surface',
    foreground: toHex(text),
    background: toHex(surface),
    ratio,
    required: minContrast,
    fixed,
  };
}

/** Maps a member of the `from` ramp onto the `to` ramp; whatever rounds to `from` lands exactly on `to`. */
function recolorer(from: Oklch, to: Oklch): (color: Oklch) => Oklch {
  // Authored values are often a rounded form of the source (`222.2 47.4% 11.2%`
  // for #0f172a). Anything that rounds to the source lands exactly on the brand colour.
  const sourceHex = toHex(opaque(from));
  return (color: Oklch): Oklch => (toHex(opaque(color)) === sourceHex ? { ...to, alpha: color.alpha } : remapColor(color, from, to));
}

/** Opaque hexes a role's binding recolours: its source, literals and variable values. */
function controlledHexes(binding: RoleBinding): Set<string> {
  const hexes = new Set<string>();
  for (const value of [binding.source, ...listOf(binding.literals)]) {
    const color = parseMaybe(value);
    if (color) hexes.add(toHex(opaque(color)));
  }
  for (const variable of listOf(binding.variables)) {
    const parsed = isObject(variable) && variable.channel === undefined && typeof variable.value === 'string' ? parseVariableValue(variable.value) : null;
    if (parsed) hexes.add(toHex(opaque(parsed.color)));
  }
  return hexes;
}

/**
 * Keeps a brand role readable where the host writes it as text
 * (`RoleBinding.textOn`). Each pair readable on the host (>= 3:1) is mapped:
 * the text through its own role, the backdrop through the role that
 * recolours it (or left as is). A pair whose backdrop is the role's own ramp
 * keeps its order and is skipped. A pair the mapping makes unreadable, below
 * 3:1 and to half or less of the host's contrast, is the mapping's doing,
 * not the brand's choice (a tenant colour merely a little lighter than the
 * host's is left alone). Fix mode then moves the role's target, in lightness
 * only, to the nearest shade that leaves no pair unreadable: a yellow
 * secondary written on a dark blue band must not become navy on the band
 * the primary turns dark orange. The role's fills take the same shade, so
 * the ramp stays one ramp. One warning per role, for its worst pair.
 */
function checkTextOn(plans: Map<ColorRole, RolePlan>, fix: boolean): ContrastWarning[] {
  const owners = COLOR_ROLES.flatMap((role) => {
    const plan = plans.get(role);
    return plan ? [{ plan, hexes: controlledHexes(plan.binding) }] : [];
  });
  const warnings: ContrastWarning[] = [];
  for (const role of BRAND_ROLES) {
    const plan = plans.get(role);
    if (!plan) continue;
    const checks: { text: Oklch; background: Oklch; host: number }[] = [];
    for (const pair of listOf(plan.binding.textOn)) {
      if (!isObject(pair)) continue;
      const text = parseMaybe(pair.text);
      const background = parseMaybe(pair.background);
      if (!text || !background) continue;
      const host = contrastRatio(opaque(text), opaque(background));
      if (host < BRAND_TEXT_CONTRAST) continue;
      const owner = owners.find((entry) => entry.hexes.has(toHex(opaque(background))));
      if (owner?.plan.role === role) continue;
      checks.push({ text, background: opaque(owner ? recolorer(owner.plan.from, owner.plan.to)(background) : background), host });
    }
    /** The pair made least readable under target `to`, when any is: below 3:1 and at most half the host's contrast. */
    const unreadable = (to: Oklch): { ratio: number; text: Oklch; background: Oklch } | null => {
      const recolor = recolorer(plan.from, to);
      let low: { ratio: number; text: Oklch; background: Oklch } | null = null;
      for (const check of checks) {
        const text = opaque(recolor(check.text));
        const ratio = contrastRatio(text, check.background);
        if (ratio >= BRAND_TEXT_CONTRAST || ratio > check.host / 2) continue;
        if (!low || ratio < low.ratio) low = { ratio, text, background: check.background };
      }
      return low;
    };
    const failing = unreadable(plan.to);
    if (!failing) continue;
    let shade: Oklch | null = null;
    for (let step = 1; fix && shade === null && step * SHADE_STEP <= 1; step++) {
      for (const l of [plan.to.l + step * SHADE_STEP, plan.to.l - step * SHADE_STEP]) {
        if (l < 0 || l > 1) continue;
        const candidate = { ...clampToGamut({ ...plan.to, l }), alpha: plan.to.alpha };
        if (unreadable(candidate) === null) {
          shade = candidate;
          break;
        }
      }
    }
    if (shade) plans.set(role, { ...plan, to: shade });
    warnings.push({
      role,
      foreground: toHex(failing.text),
      background: toHex(failing.background),
      ratio: failing.ratio,
      required: BRAND_TEXT_CONTRAST,
      fixed: shade !== null,
    });
  }
  return warnings;
}

/**
 * Checks the host's on-colour (e.g. button text) against the role's new
 * colour. The role colour is the brand's choice and is never altered; in fix
 * mode the foreground variables are re-declared as black or white instead.
 */
function checkForeground(
  plan: RolePlan,
  declarations: Declarations,
  minContrast: number,
  fix: boolean,
): ContrastWarning | null {
  const foreground = parseMaybe(plan.binding.foreground);
  if (!foreground) return null;
  const ratio = contrastRatio(foreground, plan.to);
  if (ratio >= minContrast) return null;
  let fixed = false;
  if (fix) {
    const onBlack = contrastRatio(BLACK, plan.to);
    const onWhite = contrastRatio(WHITE, plan.to);
    const best = onBlack >= onWhite ? BLACK : WHITE;
    const recolor = (authored: Oklch): Oklch => ({ ...best, alpha: authored.alpha });
    const written = declareAll(declarations, plan.binding.foregroundVariables, recolor, true);
    fixed = written > 0 && Math.max(onBlack, onWhite) >= minContrast;
  }
  return {
    role: plan.role,
    foreground: toHex(foreground),
    background: toHex(plan.to),
    ratio,
    required: minContrast,
    fixed,
  };
}

function compileLogos(spec: ThemeSpec, tokenMap: TokenMap): LogoReplacement[] {
  const logos: LogoReplacement[] = [];
  const assets: unknown = spec.logos;
  if (!isObject(assets)) return logos;
  for (const kind of LOGO_SLOT_KINDS) {
    if (!Object.hasOwn(assets, kind)) continue;
    const asset = spec.logos[kind];
    // Sources outside the logo policy (http:, javascript:, data:text/html …) never reach the page.
    if (!isObject(asset) || !isLogoSrc(asset.src)) continue;
    for (const slot of listOf(tokenMap.logoSlots)) {
      if (isObject(slot) && slot.kind === kind) logos.push({ slot, asset });
    }
  }
  return logos;
}

/**
 * Turns brand intent plus a host token map into an override stylesheet.
 *
 * Both inputs are treated as untrusted. Every colour in the output is
 * serialised from a parsed colour (never echoed), variable names must match
 * a strict custom-property pattern, and bindings with unsafe scopes are
 * dropped, so the stylesheet can only ever contain custom property
 * re-declarations. Logo assets are passed through untouched; sanitising
 * them is the caller's job (see `LogoAsset`).
 *
 * Output is deterministic: roles in `COLOR_ROLES` order, scopes and
 * variables in first-seen order.
 */
export function compileTheme(
  spec: ThemeSpec,
  tokenMap: TokenMap,
  options: CompileOptions = {},
): CompiledTheme {
  const minContrast = minContrastOf(options);
  const fix = options.contrastMode !== 'warn';
  const warnings: ContrastWarning[] = [];

  const plans = new Map<ColorRole, RolePlan>();
  for (const role of COLOR_ROLES) {
    const binding = hostBinding(tokenMap, role);
    const to = specColor(spec, role);
    const from = parseMaybe(binding?.source);
    if (binding && from && to) plans.set(role, { role, binding, from, to });
  }
  const textWarning = checkTextOnSurface(plans, tokenMap, minContrast, fix);
  const textOnWarnings = checkTextOn(plans, fix);

  const declarations: Declarations = new Map();
  const literals: Record<string, string> = {};
  const ordered = COLOR_ROLES.flatMap((role) => plans.get(role) ?? []);
  for (const plan of ordered) {
    const recolor = recolorer(plan.from, plan.to);
    declareAll(declarations, plan.binding.variables, recolor, false);
    for (const literal of [plan.binding.source, ...listOf(plan.binding.literals)]) {
      const color = parseMaybe(literal);
      if (!color) continue;
      const key = toHex(color);
      if (!Object.hasOwn(literals, key)) literals[key] = toHex(recolor(color));
    }
  }
  for (const plan of ordered) {
    const warning = checkForeground(plan, declarations, minContrast, fix);
    if (warning) warnings.push(warning);
  }
  if (textWarning) warnings.push(textWarning);
  warnings.push(...textOnWarnings);

  return { css: renderCss(declarations, options.important === true), literals, logos: compileLogos(spec, tokenMap), warnings };
}
