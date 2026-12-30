/**
 * WebMCP tools for the landing page demo, loaded only where the browser has
 * WebMCP. An agent drives the same buttons a visitor does, so the page shows
 * every change it makes.
 */
import type { ColorRole, ThemeSpec, TokenMap } from '@right-label/core';
import { COLORS_SCHEMA, inputRecord, NAME_SCHEMA, parseEdits, registerTools, withEdits, type ToolRegistration, type WebMcpTool } from '@right-label/studio/webmcp';
import { summarize, type ApplyReport } from './bridge.js';
import { TENANTS } from './tenants.js';

export interface DemoControls {
  /** Shows a sample customer, or `'original'` for the app as shipped. */
  showCustomer(id: string): Promise<ApplyReport | null>;
  /** Applies a theme as a custom one (no customer selected). */
  applyTheme(spec: ThemeSpec): Promise<ApplyReport>;
  /** The theme on screen now; null while the app is shown as shipped. */
  current(): ThemeSpec | null;
  /** The demo app's token map, detected before any theme. */
  readonly baseMap: TokenMap;
}

const NO_INPUT = { type: 'object', properties: {}, additionalProperties: false } as const;
const ORIGINAL = 'original';

function brandSummary(map: TokenMap): Record<string, unknown> {
  const roles: Partial<Record<ColorRole, unknown>> = {};
  for (const [role, binding] of Object.entries(map.roles) as [ColorRole, TokenMap['roles'][ColorRole]][]) {
    if (!binding) continue;
    roles[role] = { color: binding.source, variables: binding.variables.map((v) => v.name), hardCodedColors: binding.literals.length };
  }
  const coverage = typeof map.coverage === 'number' ? Math.round(map.coverage * 100) : null;
  const { variables, literals } = summarize(map);
  return { roles, coveragePercent: coverage, variables, hardCodedColors: literals, logoSlots: map.logoSlots.map((slot) => slot.kind) };
}

export function demoTools(controls: DemoControls): WebMcpTool[] {
  return [
    {
      name: 'demo_list_customers',
      title: 'List sample customers',
      description: 'Lists the sample customers the Right Label demo can rebrand the stand-in CRM app for, with their brand colors. "original" shows the app as shipped.',
      inputSchema: NO_INPUT,
      annotations: { effectHint: 'none', readOnlyHint: true },
      execute: async () => ({
        customers: [
          { id: ORIGINAL, name: 'As shipped', colors: {} },
          ...TENANTS.map((tenant) => ({ id: tenant.id, name: tenant.spec.name, colors: tenant.spec.colors })),
        ],
        showing: controls.current()?.name ?? 'As shipped',
      }),
    },
    {
      name: 'demo_show_customer',
      title: 'Rebrand the demo app for a customer',
      description: 'Rebrands the demo app for one sample customer (id from demo_list_customers), or restores it with "original". Returns how long the apply took and what was detected.',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        required: ['id'],
        properties: { id: { type: 'string', enum: [ORIGINAL, ...TENANTS.map((tenant) => tenant.id)] } },
      },
      annotations: { effectHint: 'modifies' },
      execute: async (input) => {
        const id = inputRecord(input)['id'];
        if (typeof id !== 'string' || (id !== ORIGINAL && !TENANTS.some((tenant) => tenant.id === id))) {
          return { ok: false, error: 'Unknown customer id. Call demo_list_customers.' };
        }
        const report = await controls.showCustomer(id);
        return { ok: true, report };
      },
    },
    {
      name: 'demo_apply_colors',
      title: 'Try your own brand colors',
      description:
        'Applies custom brand colors to the demo app, starting from the theme on screen. Right Label recolors every detected token and keeps text readable (WCAG AA); the result says how many text colors it adjusted.',
      inputSchema: { type: 'object', additionalProperties: false, properties: { colors: COLORS_SCHEMA, name: NAME_SCHEMA } },
      annotations: { effectHint: 'modifies' },
      execute: async (input) => {
        const edits = parseEdits(inputRecord(input));
        if (edits.errors.length > 0) return { ok: false, errors: edits.errors };
        const base: ThemeSpec = controls.current() ?? { version: 1, name: '', colors: {}, logos: {} };
        const spec = withEdits({ ...base, name: edits.name ?? 'Your theme' }, edits);
        return { ok: true, theme: { name: spec.name, colors: spec.colors }, report: await controls.applyTheme(spec) };
      },
    },
    {
      name: 'demo_detect_brand',
      title: 'Show what Right Label detected',
      description:
        'Returns how the demo app expresses its brand, as Right Label detected it with no configuration: color roles, the CSS variables and hard-coded colors behind each, logo slots and themeable coverage.',
      inputSchema: NO_INPUT,
      annotations: { effectHint: 'none', readOnlyHint: true, outputTrustHint: 'untrusted', untrustedContentHint: true },
      execute: async () => brandSummary(controls.baseMap),
    },
  ];
}

export function registerDemoTools(controls: DemoControls): Promise<ToolRegistration> {
  return registerTools(demoTools(controls));
}
