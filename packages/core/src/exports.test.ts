import { describe, expect, it } from 'vitest';

/**
 * The frozen public surface (docs/api.md). Adding an export is a minor
 * release, removing or renaming one is a major; update docs/api.md with it.
 * Type-only exports are not visible here; review them in the diff.
 */
describe('@right-label/core exports', () => {
  // Includes the @internal helpers other packages share (docs/api.md, "Internal exports").
  it('main entry', async () => {
    expect(Object.keys(await import('./index.js')).sort()).toEqual([
      'ACHROMATIC_CHROMA', 'COLOR_PROPERTIES', 'COLOR_ROLES', 'HEADER_LANDMARK', 'HSL_CHANNELS',
      'LOGO_DATA_URL', 'LOGO_IMAGE_TYPES', 'LOGO_SLOT_KINDS', 'LOGO_TECHNIQUES', 'MAX_COLOR_LENGTH',
      'MAX_LOGO_ALT_LENGTH', 'MAX_LOGO_BYTES', 'MAX_LOGO_DIMENSION', 'MAX_LOGO_SRC_LENGTH',
      'MAX_THEME_NAME_LENGTH', 'SCHEMA_VERSION', 'SERVER_STYLE_ATTRIBUTE', 'channelOfName', 'channelStem',
      'clampToGamut', 'compileTheme', 'contrastRatio', 'cssProblem', 'decodeDataUrl', 'emptyThemeSpec',
      'ensureContrast', 'groupSplitChannels', 'isLogoSrc', 'isSafeScope', 'isSafeSvg', 'isSafeVariableName',
      'isStatusName', 'isStatusSelector', 'isThemeSpec', 'isTokenMap', 'logoBytesProblem', 'logoSrcProblem',
      'logoSrcProblems', 'parseChannelValue', 'parseColor', 'parseVariableValue', 'rasterSize', 'remapColor',
      'sanitizeLogoSrc', 'sanitizeSvg', 'serializeChannel', 'serializeValue', 'svgDataUrl', 'toHex',
      'validateThemeSpec',
    ]);
  });
});
