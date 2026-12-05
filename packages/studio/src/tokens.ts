/**
 * The studio's design tokens. Each is exposed as a public custom property
 * (`--rl-<name>`) that a host may set on `<right-label-studio>` or any
 * ancestor; that is the studio's only theming surface.
 */
export const TOKEN_NAMES = [
  'ground',
  'panel',
  'border',
  'divider',
  'control-border',
  'input-border',
  'ink',
  'muted',
  'primary-fill',
  'primary-ink',
  'secondary-fill',
  'stage',
  'stage-alt',
  'stage-ink',
  'stage-muted',
  'danger',
  'focus',
] as const;
export type TokenName = (typeof TOKEN_NAMES)[number];
export type Palette = Readonly<Record<TokenName, string>>;

/** Approved default. */
export const DARK: Palette = {
  ground: '#0E1014',
  panel: '#16191F',
  border: '#2A2F38',
  divider: '#22262E',
  'control-border': '#3A404B',
  // Text inputs need a 3:1 boundary (WCAG 1.4.11); control-border is decorative only.
  'input-border': '#6B7280',
  ink: '#ECEEF2',
  muted: '#A1A8B5',
  'primary-fill': '#ECEEF2',
  'primary-ink': '#0E1014',
  'secondary-fill': 'transparent',
  stage: '#FFFFFF',
  'stage-alt': '#F0F2F4',
  'stage-ink': '#1B1F24',
  'stage-muted': '#4B5260',
  danger: '#FF9B94',
  focus: '#ECEEF2',
};

/** Alternative palette, selected with `theme="light"`. */
export const LIGHT: Palette = {
  ground: '#F6F7F8',
  panel: '#FFFFFF',
  border: '#E2E5EA',
  divider: '#EEF0F3',
  'control-border': '#C9CED6',
  'input-border': '#858C98',
  ink: '#16181D',
  muted: '#4B5260',
  'primary-fill': '#16181D',
  'primary-ink': '#FFFFFF',
  'secondary-fill': '#FFFFFF',
  stage: '#FFFFFF',
  'stage-alt': '#F0F2F4',
  'stage-ink': '#1B1F24',
  'stage-muted': '#4B5260',
  danger: '#B42318',
  focus: '#16181D',
};

/**
 * Private aliases (`--_name`) that read the public property with the
 * palette value as fallback, so the fallback lives in one place.
 */
export function tokenDeclarations(palette: Palette): string {
  return TOKEN_NAMES.map((name) => `--_${name}: var(--rl-${name}, ${palette[name]});`).join('\n  ');
}
