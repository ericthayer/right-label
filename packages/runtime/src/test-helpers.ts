import type { ThemeSpec, TokenMap } from '@right-label/core';

export const HOST_CSS = [
  ':root{--primary:#2563eb}',
  '.btn{background-color:#2563eb;color:#ffffff}',
  '.btn:hover{background-color:#1d4ed8}',
  '.btn-danger{background-color:#dc2626}',
  '@media (min-width:1px){.banner{border-top-color:rgba(37,99,235,.5)}}',
].join('\n');

export const TOKEN_MAP: TokenMap = {
  version: 1,
  pinned: true,
  roles: {
    primary: {
      source: '#2563eb',
      variables: [{ name: '--primary', scope: ':root', value: '#2563eb' }],
      literals: ['#1d4ed8'],
    },
  },
  logoSlots: [
    { kind: 'header', selector: 'img.logo', technique: 'img', width: 120, height: 32 },
    { kind: 'favicon', selector: 'link[rel="icon"]', technique: 'link-icon', width: 32, height: 32 },
  ],
};

export function spec(primary: string, logos: ThemeSpec['logos'] = {}): ThemeSpec {
  return { version: 1, name: 'Tenant', colors: { primary }, logos };
}

/** Resets the shared test document to a small host page. */
export function mountHost(css = HOST_CSS): void {
  document.adoptedStyleSheets = [];
  document.head.replaceChildren();
  document.body.replaceChildren();
  const style = document.createElement('style');
  style.textContent = css;
  const icon = document.createElement('link');
  icon.setAttribute('rel', 'icon');
  icon.setAttribute('href', '/favicon.ico');
  const logo = document.createElement('img');
  logo.className = 'logo';
  logo.setAttribute('alt', 'Acme');
  document.head.append(style, icon);
  document.body.append(logo);
}

/** Text of the sheet the runtime injected (adopted sheet or fallback style element). */
export function themeCss(): string {
  const adopted = document.adoptedStyleSheets.at(-1);
  if (adopted) return Array.from(adopted.cssRules, (rule) => rule.cssText).join('\n');
  return document.querySelector('style[data-right-label]')?.textContent ?? '';
}
