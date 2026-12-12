// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * Server rendering imports the runtime with no DOM: every published entry
 * point (the built files in package.json "exports") and the chunks it loads
 * on demand must evaluate without touching a DOM global. Runs against `dist`,
 * which `pnpm test` builds first (`tsc -b`).
 */
const dist = new URL('../dist/', import.meta.url);
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
  exports: Record<string, { default: string }>;
};

describe('@right-label/runtime in Node (server rendering)', () => {
  it('has no DOM globals here', () => {
    for (const name of ['window', 'document', 'HTMLElement', 'customElements', 'CSSStyleSheet']) {
      expect(name in globalThis, name).toBe(false);
    }
  });

  for (const [subpath, { default: file }] of Object.entries(pkg.exports)) {
    it(`imports ${subpath} (${file}) without throwing`, async () => {
      await expect(import(new URL(file, new URL('../', dist)).href)).resolves.toBeTypeOf('object');
    });
  }

  for (const chunk of ['style-element.js', 'refetch.js']) {
    it(`imports the on-demand ${chunk} without throwing`, async () => {
      await expect(import(new URL(chunk, dist).href)).resolves.toBeTypeOf('object');
    });
  }

  it('keeps the element class importable', async () => {
    const { RightLabelThemeElement } = await import(new URL('index.js', dist).href);
    expect(RightLabelThemeElement.tagName).toBe('right-label-theme');
  });
});
