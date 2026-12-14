/**
 * WebMCP tools for one `<right-label-studio>`: an agent reads the theme being
 * edited, changes colours, resets and saves, through the same paths a person
 * uses. Every edit fires `theme-change`, so the host's live preview follows,
 * and the studio shows the result, so the person sees what the agent did.
 */
import { COLOR_ROLES, compileTheme, type ColorRole, type ThemeSpec } from '@right-label/core';
import { COLORS_SCHEMA, describeLogoSrc, NAME_SCHEMA, parseEdits, withEdits } from './agent-input.js';
import type { RightLabelStudioElement } from './element.js';
import { inputRecord, registerTools, type ToolRegistration, type WebMcpTool } from './model-context.js';
import { noticeCopy, nothingToThemeCopy } from './notice.js';
import { coveragePercent, detectionOf, hostColor } from './state.js';

export interface StudioSnapshot {
  readonly name: string;
  readonly colors: Partial<Record<ColorRole, string>>;
  readonly logo: { readonly src: string; readonly alt: string | null } | null;
  /** What the host page uses for each role today, when a token map is set. */
  readonly host: Partial<Record<ColorRole, { readonly color: string | null; readonly detectedAs: string }>>;
  readonly coveragePercent: number | null;
  /** Contrast notices the studio shows for this theme. */
  readonly contrast: { readonly fixed: readonly string[]; readonly unfixed: readonly string[]; readonly note: string | null };
}

/** The studio's state as an agent reads it. */
export function studioSnapshot(studio: RightLabelStudioElement): StudioSnapshot {
  const spec = studio.spec;
  const tokenMap = studio.tokenMap;
  const host: StudioSnapshot['host'] = {};
  if (tokenMap !== null) {
    for (const role of COLOR_ROLES) host[role] = { color: hostColor(tokenMap, role), detectedAs: detectionOf(tokenMap, role).text };
  }
  let contrast: StudioSnapshot['contrast'] = { fixed: [], unfixed: [], note: null };
  if (tokenMap !== null) {
    try {
      const copy = noticeCopy(compileTheme(spec, tokenMap).warnings, tokenMap);
      contrast = { fixed: copy.fixed, unfixed: copy.unfixed, note: copy.empty };
    } catch {
      contrast = { fixed: [], unfixed: [], note: nothingToThemeCopy(tokenMap) };
    }
  }
  const header = spec.logos.header;
  return {
    name: spec.name,
    colors: { ...spec.colors },
    logo: header === undefined ? null : { src: describeLogoSrc(header.src), alt: header.alt ?? null },
    host,
    coveragePercent: coveragePercent(tokenMap),
    contrast,
  };
}

const NO_INPUT = { type: 'object', properties: {}, additionalProperties: false } as const;

function fire(studio: RightLabelStudioElement, type: 'theme-save', spec: ThemeSpec): void {
  studio.dispatchEvent(new CustomEvent(type, { detail: { spec }, bubbles: true, composed: true }));
}

/** The tool list for `studio`. Names are prefixed so a host can add its own beside them. */
export function studioTools(studio: RightLabelStudioElement): WebMcpTool[] {
  return [
    {
      name: 'studio_get_theme',
      title: 'Read the theme being edited',
      description:
        'Returns the theme open in the Right Label theme editor: its name, brand colours per role, logo, what the host app uses today for each role, how much of the app is themeable, and any text contrast problems (WCAG AA).',
      inputSchema: NO_INPUT,
      annotations: { readOnlyHint: true, untrustedContentHint: true },
      execute: async () => studioSnapshot(studio),
    },
    {
      name: 'studio_set_colors',
      title: 'Change theme colours',
      description:
        'Sets or clears brand colours in the theme editor, and optionally renames the theme. The app preview updates live; nothing is saved until studio_save_theme. Returns the updated theme, including contrast problems to fix.',
      inputSchema: { type: 'object', additionalProperties: false, properties: { colors: COLORS_SCHEMA, name: NAME_SCHEMA } },
      execute: async (input) => {
        const edits = parseEdits(inputRecord(input));
        if (edits.errors.length > 0) return { ok: false, errors: edits.errors };
        studio.applyEdit(withEdits(studio.spec, edits));
        return { ok: true, theme: studioSnapshot(studio) };
      },
    },
    {
      name: 'studio_reset_theme',
      title: 'Undo unsaved edits',
      description: 'Returns the theme editor to the theme it opened with, discarding unsaved edits.',
      inputSchema: NO_INPUT,
      execute: async () => {
        studio.reset();
        return { ok: true, theme: studioSnapshot(studio) };
      },
    },
    {
      name: 'studio_save_theme',
      title: 'Save the theme',
      description:
        'Saves the theme as the user would with "Save theme". The host app stores it and may apply it for every user of this tenant, so confirm with the user first.',
      inputSchema: NO_INPUT,
      annotations: { consequentialHint: true },
      execute: async () => {
        fire(studio, 'theme-save', studio.spec);
        return { ok: true, status: studio.status || 'Save requested.' };
      },
    },
  ];
}

/**
 * Registers `studioTools(studio)` when the browser supports WebMCP, and
 * unregisters them when `signal` aborts. Does nothing elsewhere.
 */
export function registerStudioTools(
  studio: RightLabelStudioElement,
  options: { readonly signal?: AbortSignal } = {},
): Promise<ToolRegistration> {
  return registerTools(studioTools(studio), { doc: studio.ownerDocument, ...options });
}
