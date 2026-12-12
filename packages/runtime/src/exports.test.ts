import { describe, expect, it } from 'vitest';

/**
 * The frozen public surface (docs/api.md). Adding an export is a minor
 * release, removing or renaming one is a major; update docs/api.md with it.
 * Type-only exports are not visible here; review them in the diff.
 */
describe('@right-label/runtime exports', () => {
  it('main entry', async () => {
    expect(Object.keys(await import('./index.js')).sort()).toEqual(['RightLabelThemeElement', 'applyTheme', 'defineThemeElement']);
  });
  it('./logo (@internal, for the server only)', async () => {
    expect(Object.keys(await import('./logo.js')).sort()).toEqual(['AttributePatches', 'applyLogoAttributes', 'confineToHeader', 'guardLogos', 'logoCss', 'logoRules', 'safeLogoUrl', 'serverLogoRules']);
  });
});
