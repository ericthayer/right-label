import { describe, expect, it } from 'vitest';

/**
 * The frozen public surface (docs/api.md). Adding an export is a minor
 * release, removing or renaming one is a major; update docs/api.md with it.
 * Type-only exports are not visible here; review them in the diff.
 */
describe('@right-label/server exports', () => {
  it('main entry', async () => {
    expect(Object.keys(await import('./index.js')).sort()).toEqual(['MAX_COLOR_LENGTH', 'MAX_LOGO_ALT_LENGTH', 'MAX_THEME_NAME_LENGTH', 'SERVER_STYLE_ATTRIBUTE', 'renderThemeCss', 'renderThemeHead', 'validateThemeSpec']);
  });
});
