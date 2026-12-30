import { describe, expect, it } from 'vitest';

/**
 * The frozen public surface (docs/api.md). Adding an export is a minor
 * release, removing or renaming one is a major; update docs/api.md with it.
 * Type-only exports are not visible here; review them in the diff.
 */
describe('@right-label/studio exports', () => {
  it('main entry', async () => {
    expect(Object.keys(await import('./index.js')).sort()).toEqual(['DARK', 'LIGHT', 'RightLabelStudioElement', 'TOKEN_NAMES', 'defineStudioElement']);
  });
  it('./webmcp', async () => {
    expect(Object.keys(await import('./webmcp.js')).sort()).toEqual(['COLORS_SCHEMA', 'NAME_SCHEMA', 'getModelContext', 'inputRecord', 'parseEdits', 'registerStudioTools', 'registerTools', 'studioSnapshot', 'studioTools', 'withEdits']);
  });
});
