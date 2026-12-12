export { SERVER_STYLE_ATTRIBUTE } from '@right-label/core';
/**
 * Re-exported from `@right-label/core` so a product's API layer can validate
 * a tenant's theme on save and render it for first paint from one package.
 */
export {
  MAX_COLOR_LENGTH,
  MAX_LOGO_ALT_LENGTH,
  MAX_THEME_NAME_LENGTH,
  validateThemeSpec,
  type ThemeSpecError,
  type ThemeSpecValidation,
} from '@right-label/core';
export * from './head.js';
