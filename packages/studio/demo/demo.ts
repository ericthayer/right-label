/** Demo wiring: both studio variants on sample data, plus a stand-in host app. */
import { compileTheme, type ThemeSpec } from '@right-label/core';
import { defineStudioElement, type RightLabelStudioElement } from '../src/index.js';
import { BRAND_LOGO, HOST_LOGO, SAMPLE_SPEC, SAMPLE_TOKEN_MAP } from './sample.js';

defineStudioElement();

const params = new URLSearchParams(location.search);
const theme = params.get('theme') === 'light' ? 'light' : 'dark';
document.documentElement.dataset['view'] = params.get('view') ?? 'both';
document.documentElement.dataset['theme'] = theme;

const themeCss = document.getElementById('theme-css');
const appLogo = document.getElementById('app-logo');

function preview(spec: ThemeSpec): void {
  const compiled = compileTheme(spec, SAMPLE_TOKEN_MAP);
  const accent = compiled.literals['#7c3aed'];
  if (themeCss) themeCss.textContent = `${compiled.css}${accent ? `:root{--accent-demo:${accent}}` : ''}`;
  if (appLogo instanceof HTMLImageElement) appLogo.src = spec.logos.header?.src ?? HOST_LOGO;
}

/** Every studio event, for the browser checks. */
const log: { type: string; spec: ThemeSpec | null }[] = [];
Object.assign(window, { studioEvents: log });

for (const id of ['panel', 'embedded']) {
  const studio = document.getElementById(id) as RightLabelStudioElement | null;
  if (studio === null) continue;
  if (theme === 'light') studio.setAttribute('theme', 'light');
  studio.tokenMap = SAMPLE_TOKEN_MAP;
  studio.spec = SAMPLE_SPEC;
  studio.currentLogoSrc = HOST_LOGO;
  studio.canCapture = id === 'panel';
  for (const type of ['theme-change', 'theme-save', 'theme-export', 'logo-capture']) {
    studio.addEventListener(type, (event: Event): void => {
      const detail: unknown = event instanceof CustomEvent ? event.detail : null;
      const spec = detail !== null && typeof detail === 'object' && 'spec' in detail ? (detail.spec as ThemeSpec) : null;
      log.push({ type, spec });
      if (type === 'theme-change' && spec !== null) preview(spec);
      if (type === 'theme-save') studio.status = 'Theme saved.';
      if (type === 'logo-capture') {
        studio.spec = { ...studio.spec, logos: { ...studio.spec.logos, header: { src: BRAND_LOGO } } };
      }
    });
  }
}
preview(SAMPLE_SPEC);
