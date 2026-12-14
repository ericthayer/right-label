/**
 * Landing page wiring: customer buttons and the studio drive the demo app in
 * the iframe through `DemoApi`. DOM built with createElement/textContent only.
 */
import type { ThemeSpec, TokenMap } from '@right-label/core';
import type { ApplyReport, DemoApi } from './bridge.js';
import { connectFrame } from './frame.js';
import { mountStudio } from './studio-panel.js';
import { TENANTS, type Tenant } from './tenants.js';
import { hasModelContext } from './webmcp-support.js';

const ORIGINAL = 'original';
const HOST_LOGO = new URL('./demo/acme-logo.svg', document.baseURI).href;

interface Refs {
  readonly frame: HTMLIFrameElement;
  readonly list: HTMLElement;
  readonly status: HTMLElement;
  readonly customize: HTMLDetailsElement;
  readonly slot: HTMLElement;
}

function refs(): Refs | null {
  const frame = document.getElementById('demo-frame');
  const list = document.getElementById('tenant-list');
  const status = document.getElementById('demo-status');
  const customize = document.getElementById('customize');
  const slot = document.getElementById('studio-slot');
  if (!(frame instanceof HTMLIFrameElement) || !(customize instanceof HTMLDetailsElement) || !list || !status || !slot) return null;
  return { frame, list, status, customize, slot };
}

function tenantButton(tenant: Tenant): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'tenant';
  button.dataset['tenant'] = tenant.id;
  button.setAttribute('aria-pressed', 'false');
  const swatch = document.createElement('span');
  swatch.className = 'swatch';
  swatch.setAttribute('aria-hidden', 'true');
  swatch.style.setProperty('--swatch', tenant.swatch);
  button.append(swatch, tenant.spec.name);
  return button;
}

/** "Kestrel Freight applied in 6 ms …", with the name in bold. */
function report(status: HTMLElement, name: string, result: ApplyReport): void {
  const strong = document.createElement('strong');
  strong.textContent = name;
  const found = result.detected
    ? ` Brand detected on the fly: ${result.variables} colour variables, ${result.literals} hard-coded colours, ${result.logoSlots} logo slots.`
    : '';
  const fixes = result.contrastFixes;
  const contrast = fixes > 0 ? ` Text colour adjusted on ${fixes} pair${fixes === 1 ? '' : 's'} to keep contrast at WCAG AA.` : '';
  status.replaceChildren(strong, ` applied in ${result.ms} ms.${found}${contrast}`);
}

function select(list: HTMLElement, id: string): void {
  for (const button of list.querySelectorAll<HTMLButtonElement>('.tenant')) {
    button.setAttribute('aria-pressed', String(button.dataset['tenant'] === id));
  }
}

async function start(r: Refs): Promise<void> {
  r.list.append(...TENANTS.map(tenantButton));
  let api: DemoApi;
  try {
    api = await connectFrame(r.frame);
  } catch {
    r.status.textContent = 'The demo app did not load. Reload the page to try again.';
    return;
  }
  // Detect on the untouched app, before any theme, for the studio.
  const baseMap: TokenMap = await api.detect();
  let current: ThemeSpec = TENANTS[0]?.spec ?? { version: 1, name: 'Custom', colors: {}, logos: {} };
  // The page opens on the app as shipped.
  let showingOriginal = true;

  const apply = async (spec: ThemeSpec): Promise<ApplyReport> => {
    current = spec;
    showingOriginal = false;
    const result = await api.apply(spec);
    report(r.status, spec.name, result);
    return result;
  };

  const show = async (id: string): Promise<ApplyReport | null> => {
    select(r.list, id);
    if (id === ORIGINAL) {
      showingOriginal = true;
      api.reset();
      r.status.textContent = 'Showing the app as shipped. The theme is removed and nothing is left behind.';
      return null;
    }
    const tenant = TENANTS.find((t) => t.id === id);
    return tenant ? apply(tenant.spec) : null;
  };

  r.list.addEventListener('click', (event) => {
    const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>('.tenant') : null;
    const id = button?.dataset['tenant'];
    if (id) void show(id);
  });

  // AI agents (WebMCP) get the same controls; the module loads only where the browser has the API.
  if (hasModelContext()) {
    void import('./agent-tools.js').then(({ registerDemoTools }) =>
      registerDemoTools({
        baseMap,
        showCustomer: show,
        applyTheme: (spec) => {
          select(r.list, '');
          return apply(spec);
        },
        current: () => (showingOriginal ? null : current),
      }),
    );
  }

  let mounted = false;
  r.customize.addEventListener('toggle', () => {
    if (!r.customize.open || mounted) return;
    mounted = true;
    // The editor opens on `current`, so show that on the app too.
    if (r.list.querySelector('[aria-pressed="true"]')?.getAttribute('data-tenant') === ORIGINAL) {
      select(r.list, TENANTS.find((t) => t.spec === current)?.id ?? '');
      void apply(current);
    }
    void mountStudio({
      slot: r.slot,
      tokenMap: baseMap,
      initial: () => current,
      currentLogoSrc: HOST_LOGO,
      onChange: (spec) => {
        select(r.list, '');
        void apply({ ...spec, name: spec.name.trim() === '' ? 'Your theme' : spec.name });
      },
    });
  });
}

const r = refs();
if (r) void start(r);
