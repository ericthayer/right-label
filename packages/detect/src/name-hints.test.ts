import { describe, expect, it } from 'vitest';
import { classifyName, isNeutralName, isSemanticName, isSemanticSelector, nameLayer, tokenizeName } from './name-hints.js';

const hint = (name: string): string => {
  const h = classifyName(name);
  return h ? `${h.role}/${h.kind}` : 'none';
};

describe('tokenizeName', () => {
  it('splits dashes, underscores and camelCase', () => {
    expect(tokenizeName('--mui-palette-primary-mainChannel')).toEqual(['mui', 'palette', 'primary', 'main', 'channel']);
    expect(tokenizeName('--Brand_Color')).toEqual(['brand', 'color']);
  });
});

describe('classifyName', () => {
  it.each([
    // plain
    ['--primary', 'primary/base'],
    ['--primary-color', 'primary/base'],
    ['--color-primary', 'primary/base'],
    ['--brand', 'primary/base'],
    ['--brand-color', 'primary/base'],
    ['--brand-primary', 'primary/base'],
    ['--brand-secondary', 'secondary/base'],
    ['--secondary', 'secondary/base'],
    ['--accent', 'accent/base'],
    ['--accent-color', 'accent/base'],
    ['--background', 'surface/base'],
    ['--bg', 'surface/base'],
    ['--surface', 'surface/base'],
    ['--page-bg', 'surface/base'],
    ['--bg-primary', 'surface/base'],
    ['--foreground', 'text/base'],
    ['--text', 'text/base'],
    ['--text-color', 'text/base'],
    ['--text-primary', 'text/base'],
    // shadcn
    ['--primary-foreground', 'primary/foreground'],
    ['--accent-foreground', 'accent/foreground'],
    ['--secondary-foreground', 'secondary/foreground'],
    ['--sidebar-primary', 'primary/variant'],
    // Bootstrap
    ['--bs-primary', 'primary/base'],
    ['--bs-primary-rgb', 'primary/base'],
    ['--bs-secondary', 'secondary/base'],
    ['--bs-body-bg', 'surface/base'],
    ['--bs-body-bg-rgb', 'surface/base'],
    ['--bs-body-color', 'text/base'],
    ['--bs-body-color-rgb', 'text/base'],
    ['--bs-primary-bg-subtle', 'primary/variant'],
    ['--bs-primary-text-emphasis', 'primary/variant'],
    // MUI
    ['--mui-palette-primary-main', 'primary/base'],
    ['--mui-palette-primary-mainChannel', 'primary/base'],
    ['--mui-palette-primary-dark', 'primary/variant'],
    ['--mui-palette-primary-contrastText', 'primary/foreground'],
    ['--mui-palette-secondary-main', 'secondary/base'],
    ['--mui-palette-background-default', 'surface/base'],
    ['--mui-palette-text-primary', 'text/base'],
    // PrimeNG / PrimeVue
    ['--p-primary-color', 'primary/base'],
    ['--p-primary-500', 'primary/base'],
    ['--p-primary-200', 'primary/variant'],
    ['--p-primary-hover-color', 'primary/variant'],
    ['--p-primary-contrast-color', 'primary/foreground'],
    ['--p-text-color', 'text/base'],
    ['--p-surface-0', 'surface/base'],
    // Vuetify, Material
    ['--v-theme-primary', 'primary/base'],
    ['--v-theme-on-primary', 'primary/foreground'],
    ['--v-theme-background', 'surface/base'],
    ['--v-theme-surface', 'surface/base'],
    ['--v-theme-on-surface', 'text/base'],
    ['--md-sys-color-primary', 'primary/base'],
    ['--md-sys-color-on-primary', 'primary/foreground'],
    ['--md-sys-color-tertiary', 'accent/base'],
    // Ant Design
    ['--ant-color-primary', 'primary/base'],
    ['--ant-color-primary-hover', 'primary/variant'],
    ['--ant-color-bg-base', 'surface/base'],
    ['--ant-color-text', 'text/base'],
    ['--ant-color-text-base', 'text/base'],
  ])('%s -> %s', (name, expected) => {
    expect(hint(name)).toBe(expected);
  });

  it.each([
    '--bs-danger', '--destructive', '--destructive-foreground', '--muted', '--muted-foreground', '--bs-success-rgb',
    '--border', '--ring', '--radius', '--card', '--card-foreground', '--bs-btn-color', '--bs-btn-bg',
    '--bs-link-color', '--bs-secondary-color', '--bs-secondary-bg', '--bs-tertiary-bg',
    '--mui-palette-text-secondary', '--ant-color-text-secondary', '--p-surface-100', '--p-content-background',
    '--mui-palette-error-main', '--color-blue-500', '--font-size', '--main-color', '--chart-1', '--bs-primary-danger',
  ])('%s carries no role', (name) => {
    expect(hint(name)).toBe('none');
  });

  it('ranks the base shade above other shades and exact names above decorated ones', () => {
    expect(classifyName('--primary')?.strength).toBe(1);
    expect(classifyName('--p-primary-500')?.strength).toBeLessThan(1);
    expect(classifyName('--p-primary-600')?.strength).toBeLessThan(classifyName('--p-primary-500')?.strength ?? 0);
    expect(classifyName('--bs-body-bg')?.strength).toBeLessThan(classifyName('--background')?.strength ?? 0);
  });
});

describe('semantic names and layers', () => {
  it('spots status colours', () => {
    expect(isSemanticName('--bs-danger-rgb')).toBe(true);
    expect(isSemanticName('--mui-palette-error-main')).toBe(true);
    expect(isSemanticName('--primary')).toBe(false);
    // A component state, not a status: `.btn-primary { --bs-btn-disabled-bg: #0d6efd }` is the brand.
    expect(isSemanticName('--bs-btn-disabled-bg')).toBe(false);
    expect(classifyName('--primary-disabled')).toMatchObject({ role: 'primary', kind: 'variant' });
    expect(isSemanticSelector('.btn-danger')).toBe(true);
    expect(isSemanticSelector('.alert-success, .toast')).toBe(true);
    expect(isSemanticSelector('.text-info')).toBe(true);
    expect(isSemanticSelector('.btn-primary')).toBe(false);
    expect(isSemanticSelector('.information-panel')).toBe(false);
  });

  it('tells text-side variables from background-side ones', () => {
    expect(nameLayer('--bs-btn-color')).toBe('foreground');
    expect(nameLayer('--bs-btn-hover-color')).toBe('foreground');
    expect(nameLayer('--bs-btn-bg')).toBe('background');
    expect(nameLayer('--card-foreground')).toBe('foreground');
    expect(nameLayer('--card')).toBeNull();
    expect(nameLayer('--bs-blue')).toBeNull();
  });
});

describe('neutral names', () => {
  it('marks grey scales whatever their namespace', () => {
    for (const name of ['--color-slate-400', '--bs-gray', '--p-zinc-950', '--color-neutral-100', '--slate-a1', '--mauve-a8', '--template-palette-grey-500', '--color-base-200', '--color-base-content']) {
      expect(isNeutralName(name), name).toBe(true);
    }
  });

  it('marks a neutral slot ranked by an ordinal, behind any namespace', () => {
    for (const name of ['--muidocs-palette-text-primary', '--ant-color-border-secondary', '--ant-color-fill-secondary', '--cds-text-primary', '--cds-icon-primary', '--cds-layer-accent-01', '--acme-text-primary', '--carbon-bg-primary']) {
      expect(isNeutralName(name), name).toBe(true);
      expect(hint(name), name).not.toMatch(/^(primary|secondary|accent)\//);
    }
  });

  it('leaves brand names and the role\'s own variants alone', () => {
    for (const name of ['--primary', '--bs-primary-bg-subtle', '--bs-primary-text-emphasis', '--cds-button-primary', '--cds-link-primary', '--cds-background-brand', '--sidebar-primary', '--mui-palette-primary-main', '--color-base']) {
      expect(isNeutralName(name), name).toBe(false);
    }
    expect(hint('--cds-background-brand')).toBe('primary/variant');
  });

  it('reads the slot behind an unknown namespace as the neutral role it names', () => {
    expect(hint('--acme-text-primary')).toBe('text/base');
    expect(hint('--cds-text-primary')).toBe('text/base');
    expect(hint('--muidocs-palette-text-primary')).toBe('text/base');
    expect(hint('--acme-text-secondary')).toBe('none');
  });

  it('keeps foreground names working, daisyUI content included', () => {
    expect(hint('--primary-foreground')).toBe('primary/foreground');
    expect(hint('--sidebar-primary-foreground')).toBe('primary/foreground');
    expect(hint('--color-primary-content')).toBe('primary/foreground');
    expect(hint('--color-secondary-content')).toBe('secondary/foreground');
  });
});
