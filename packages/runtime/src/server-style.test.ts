import { SERVER_STYLE_ATTRIBUTE } from '@right-label/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyTheme, type ThemeHandle } from './apply.js';
import { TOKEN_MAP, mountHost, spec, themeCss } from './test-helpers.js';

const detectTokenMap = vi.hoisted(() => vi.fn());
vi.mock('@right-label/detect', () => ({ detectTokenMap }));

const RED = '#e11d48';
let handle: ThemeHandle | undefined;

/** What `renderThemeHead` puts in <head>, plus a host-looking rule that must never be rewritten. */
function serverStyle(): HTMLStyleElement {
  const style = document.createElement('style');
  style.setAttribute(SERVER_STYLE_ATTRIBUTE, '');
  style.textContent = ':root{--primary:#e11d48 !important}\n.ssr-trap{background-color:#2563eb}';
  document.head.append(style);
  return style;
}

beforeEach(() => {
  mountHost();
  detectTokenMap.mockReset();
});

afterEach(() => {
  handle?.remove();
  handle = undefined;
});

describe('server-rendered style adoption', () => {
  it('replaces the server style with the runtime sheet, never reading it as host CSS', async () => {
    const style = serverStyle();
    handle = await applyTheme(spec(RED), { tokenMap: TOKEN_MAP });
    expect(style.isConnected).toBe(false);
    const css = themeCss();
    expect(css).toContain('--primary: #e11d48');
    expect(css).toMatch(/\.btn \{ background-color: #e11d48; \}/);
    expect(css).not.toContain('ssr-trap');
  });

  it('removes the server style before detection in auto mode', async () => {
    const style = serverStyle();
    detectTokenMap.mockImplementation(async () => {
      expect(style.isConnected).toBe(false);
      return { ...TOKEN_MAP, pinned: false };
    });
    handle = await applyTheme(spec(RED));
    expect(detectTokenMap).toHaveBeenCalledTimes(1);
  });

  it('remove() restores the host brand: the server style does not come back', async () => {
    serverStyle();
    handle = await applyTheme(spec(RED), { tokenMap: TOKEN_MAP });
    handle.remove();
    expect(document.querySelector(`style[${SERVER_STYLE_ATTRIBUTE}]`)).toBeNull();
    expect(document.adoptedStyleSheets).toHaveLength(0);
  });

  it('leaves the page alone when there is no server style', async () => {
    handle = await applyTheme(spec(RED), { tokenMap: TOKEN_MAP });
    expect(document.querySelectorAll('style')).toHaveLength(1);
  });
});
