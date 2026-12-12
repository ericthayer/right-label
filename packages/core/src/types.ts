/** Version of the ThemeSpec and TokenMap formats. Bump on breaking changes. */
export const SCHEMA_VERSION = 1 as const;

/**
 * Marks the `<style>` a server renders into `<head>` (`@right-label/server`).
 * The runtime adopts it: it never reads it as a host stylesheet and removes it
 * once its own sheet carries the same overrides.
 */
export const SERVER_STYLE_ATTRIBUTE = 'data-right-label-ssr';

/**
 * Where a page keeps its header. A header logo slot that matches inside one
 * is confined to it, so look-alikes elsewhere (sponsors, partner walls, the
 * footer) are never painted. Shared by the runtime, the server and `check`.
 *
 * @internal Shared between Right Label packages; not covered by semver (docs/api.md).
 */
export const HEADER_LANDMARK = 'header,[role="banner"]';

/** Semantic colour slots a brand can set. Deliberately few. */
export const COLOR_ROLES = ['primary', 'secondary', 'accent', 'surface', 'text'] as const;
export type ColorRole = (typeof COLOR_ROLES)[number];

export const LOGO_SLOT_KINDS = ['header', 'favicon', 'other'] as const;
export type LogoSlotKind = (typeof LOGO_SLOT_KINDS)[number];

/**
 * The only CSS properties the emitter may write. Fonts, layout and behaviour
 * are out of scope by construction, not by convention.
 */
export const COLOR_PROPERTIES = [
  'color',
  'background-color',
  'background-image',
  'border-color',
  'border-top-color',
  'border-right-color',
  'border-bottom-color',
  'border-left-color',
  'border-block-color',
  'border-inline-color',
  'border-block-start-color',
  'border-block-end-color',
  'border-inline-start-color',
  'border-inline-end-color',
  'column-rule-color',
  'outline-color',
  'text-decoration-color',
  'caret-color',
  '-webkit-text-fill-color',
  'accent-color',
  'fill',
  'stroke',
  'box-shadow',
] as const;
export type ColorProperty = (typeof COLOR_PROPERTIES)[number];

export interface LogoAsset {
  /**
   * An `https:` URL, a same-origin relative path, or a
   * `data:image/(png|jpeg|gif|webp|svg+xml)` URL (`logoSrcProblem`);
   * `compileTheme` drops any other. Content rules (≤ `MAX_LOGO_BYTES`,
   * rasters ≤ `MAX_LOGO_DIMENSION` px, SVG passing `isSafeSvg`) are enforced
   * where a spec is accepted: the studio sanitises uploads (`sanitizeSvg`),
   * and a store should run `validateThemeSpec`. See docs/logo-safety.md.
   */
  readonly src: string;
  readonly alt?: string;
}

/**
 * What a brand wants. Intent only: no host selectors, so one spec works on
 * any app and survives host deploys.
 */
export interface ThemeSpec {
  readonly version: typeof SCHEMA_VERSION;
  readonly name: string;
  /** Any CSS colour string; normalised by core. */
  readonly colors: Partial<Record<ColorRole, string>>;
  readonly logos: Partial<Record<LogoSlotKind, LogoAsset>>;
}

/** A CSS custom property that carries a role's colour on the host. */
export interface VariableBinding {
  /** e.g. `--primary` */
  readonly name: string;
  /** Selector the variable is declared on, e.g. `:root` or `.dark`. */
  readonly scope: string;
  /** Declared value as authored on the host. */
  readonly value: string;
  /**
   * Set when the variable holds one channel of an HSL colour split over
   * sibling variables (Bulma's `--bulma-primary-h`, `-s`, `-l`, used as
   * `hsl(var(--x-h), var(--x-s), var(--x-l))`). The siblings share a scope and
   * a name stem; `compileTheme` re-declares all three or none. Optional: maps
   * without it hold only whole colours and channel triplets.
   */
  readonly channel?: 'h' | 's' | 'l';
  /**
   * Set when `scope` is not where the host declares the variable but a rule
   * that paints with it: Right Label re-declares the variable there so only
   * what that rule paints changes. `hostScope` is the selector the host
   * declares it on, with `value`. Detect places a grey primary's variables
   * this way (shadcn's black `--primary` is also its heading colour).
   * `compileTheme` ignores it; `right-label check` looks the variable up
   * here instead of at `scope`. Optional: maps without it are unchanged.
   */
  readonly hostScope?: string;
}

/** How one role is expressed on the host today. */
export interface RoleBinding {
  /** The host's current colour for this role, as a canonical hex string. */
  readonly source: string;
  /** Tier 1: variables to re-declare. */
  readonly variables: readonly VariableBinding[];
  /** Tier 2: hard-coded colours in the same ramp, as canonical hex strings. */
  readonly literals: readonly string[];
  /** Colour the host places on top of this role (e.g. button text), canonical hex. */
  readonly foreground?: string;
  /** Variables that carry `foreground`, when the host has them. */
  readonly foregroundVariables?: readonly VariableBinding[];
  /**
   * Where the host writes this role's colours as text: `text` (a colour of
   * the role's ramp) on `background` (the colour behind it), canonical hex,
   * heaviest first. Only pairs readable on the host (>= 3:1) are listed.
   * `compileTheme` checks each pair after mapping and, in `fix` mode, moves
   * the role's target to the nearest shade that keeps them readable (a
   * yellow secondary written on a dark blue band must not become navy on
   * that band). Optional: maps without it are compiled as before.
   */
  readonly textOn?: readonly { readonly text: string; readonly background: string }[];
}

/**
 * How a logo slot is painted. `text` is a wordmark with no image (a site name,
 * possibly with an icon-font glyph): the tenant logo is painted over its box
 * and its text and children are hidden, the box itself untouched.
 */
export const LOGO_TECHNIQUES = ['img', 'inline-svg', 'background-image', 'link-icon', 'text'] as const;
export type LogoTechnique = (typeof LOGO_TECHNIQUES)[number];

export interface LogoSlot {
  readonly kind: LogoSlotKind;
  readonly selector: string;
  readonly technique: LogoTechnique;
  /** Rendered box in CSS pixels, kept so a swap cannot shift layout. */
  readonly width: number;
  readonly height: number;
  /**
   * How many elements `selector` matched when the slot was detected (detect
   * always records 1). The runtime refuses to paint a slot whose selector
   * now matches more, so a map gone stale cannot put the logo on someone
   * else's content. Optional: maps without it are not count-checked.
   */
  readonly matches?: number;
  /**
   * Header slots on a page without a `header`/`[role=banner]` landmark around
   * the logo: a selector for the bar that serves as the page header (a
   * full-width top or sticky bar holding the logo). The runtime and the
   * server confine the slot to it exactly as they confine others to
   * `HEADER_LANDMARK`. Optional: without it such a slot is only count-checked
   * by the runtime, and the server does not paint it.
   */
  readonly region?: string;
}

/**
 * How a host app expresses colour and where its logos live. Produced by
 * `detect` on every load (auto mode) or committed by the app owner (pinned).
 */
export interface TokenMap {
  readonly version: typeof SCHEMA_VERSION;
  readonly pinned: boolean;
  readonly roles: Partial<Record<ColorRole, RoleBinding>>;
  readonly logoSlots: readonly LogoSlot[];
  /** Share of coloured surface the map controls, 0 to 1. Auto mode only. */
  readonly coverage?: number;
}

export interface LogoReplacement {
  readonly slot: LogoSlot;
  readonly asset: LogoAsset;
}

export interface ContrastWarning {
  /** Role whose new colour caused the failing pair. */
  readonly role: ColorRole;
  /** The failing pair as canonical hex strings, before any fix. */
  readonly foreground: string;
  readonly background: string;
  readonly ratio: number;
  readonly required: number;
  /** True when the compiled output already corrects this pair. */
  readonly fixed: boolean;
}

/** Output of `compileTheme`: everything the runtime needs to apply. */
export interface CompiledTheme {
  /** Tier 1 stylesheet text: custom property re-declarations only. */
  readonly css: string;
  /**
   * Tier 2 colour table, host colour to themed colour, both canonical hex.
   * The runtime rewrites matching declarations found in the live CSSOM, so no
   * host selector is ever stored in a theme.
   */
  readonly literals: Readonly<Record<string, string>>;
  readonly logos: readonly LogoReplacement[];
  readonly warnings: readonly ContrastWarning[];
}
