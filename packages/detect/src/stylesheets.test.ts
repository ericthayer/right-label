import { afterEach, describe, expect, it } from 'vitest';
import { collectRules } from './stylesheets.js';

afterEach(() => {
  document.adoptedStyleSheets = [];
  document.head.replaceChildren();
});

describe('collectRules: rules that exist only in the CSSOM', () => {
  it('reads rules a CSS-in-JS library inserted with insertRule into an empty <style> (Emotion/styled-components speedy mode)', async () => {
    const style = document.createElement('style');
    style.setAttribute('data-emotion', 'css');
    document.head.append(style);
    style.sheet?.insertRule('.css-1x{background-color:#2563eb;color:#fff}', 0);
    style.sheet?.insertRule('@media (min-width:1px){.css-2y{border-top-color:#1d4ed8}}', 1);
    expect(style.textContent).toBe('');

    const { rules, sheets, unreadableSheets } = await collectRules(document);
    expect(sheets).toBe(1);
    expect(unreadableSheets).toBe(0);
    expect(rules.map((rule) => rule.selector)).toEqual(['.css-1x', '.css-2y']);
    expect(rules[0]?.declarations).toContainEqual({ property: 'background-color', value: '#2563eb' });
    expect(rules[1]?.declarations).toContainEqual({ property: 'border-top-color', value: '#1d4ed8' });
  });

  it('reads constructed sheets in adoptedStyleSheets, including rules inserted after adoption', async () => {
    const constructed = new CSSStyleSheet();
    constructed.replaceSync(':root{--brand:#2563eb}');
    document.adoptedStyleSheets = [constructed];
    constructed.insertRule('.jss-btn{background-color:var(--brand)}', 1);

    const { rules, sheets } = await collectRules(document);
    expect(sheets).toBe(1);
    expect(rules.map((rule) => rule.selector)).toEqual([':root', '.jss-btn']);
  });
});
