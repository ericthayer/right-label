/**
 * Compares a pinned map with what `check` observed on the running app.
 *
 * Several URLs are one app: an item has drifted only when no checked page
 * still has it (variables, source colours, logo slots), while a slot that is
 * ambiguous on any page, and a brand literal new on any page, fail. Rules are
 * documented in docs/pinned-maps.md.
 */
import type { ColorRole, LogoSlot, RoleBinding, TokenMap, VariableBinding } from '@right-label/core';
import { hexOf, includesColor, sameColor, sameValue } from './colors.js';
import type { CheckedPage, ProbeRequest, SlotObservation } from './types.js';

export type DriftCode =
  | 'variable-missing'
  | 'variable-changed'
  | 'source-changed'
  | 'logo-invalid'
  | 'logo-missing'
  | 'logo-ambiguous'
  | 'new-literals'
  | 'logo-resized'
  | 'stale-literals'
  | 'unreadable-stylesheets';

export interface Finding {
  readonly severity: 'error' | 'warning';
  readonly code: DriftCode;
  readonly message: string;
  /** Pages the finding was observed on; empty when it holds for all of them. */
  readonly urls: readonly string[];
}

export interface DriftOptions {
  /** Literals the vendor reviewed and decided are not brand colours. */
  readonly ignoreLiterals?: readonly string[];
}

/** Roles whose hard-coded colours are brand colours; surface and text literals are neutrals. */
const BRAND_ROLES: ReadonlySet<ColorRole> = new Set(['primary', 'secondary', 'accent']);
const RESIZE_TOLERANCE = 2;

function roleEntries(map: TokenMap): [ColorRole, RoleBinding][] {
  return Object.entries(map.roles).filter((entry): entry is [ColorRole, RoleBinding] => entry[1] !== undefined);
}

/**
 * Every variable a role binds, as the host declares it: a binding placed on a
 * rule's selector (`hostScope`) is looked up where the host declares it.
 */
function allVariables(binding: RoleBinding): VariableBinding[] {
  return [...binding.variables, ...(binding.foregroundVariables ?? [])].map((variable) =>
    typeof variable.hostScope === 'string' ? { name: variable.name, scope: variable.hostScope, value: variable.value } : variable,
  );
}

/**
 * A header slot with a `region`, confined to it as the runtime and the server
 * write it (`confineToHeader` in @right-label/runtime): the matches that can be painted.
 */
function inRegion(slot: LogoSlot): string | null {
  return slot.kind === 'header' && slot.region !== undefined ? `:where(${slot.region}) :is(${slot.selector.trim()})` : null;
}

/** What to ask each page, from the pinned map. */
export function probeRequest(map: TokenMap): ProbeRequest {
  const variables = new Map<string, { name: string; scope: string }>();
  for (const [, binding] of roleEntries(map)) {
    for (const { name, scope } of allVariables(binding)) variables.set(`${name}@${scope}`, { name, scope });
  }
  const selectors = map.logoSlots.flatMap((slot) => [slot.selector, inRegion(slot) ?? []].flat());
  return { variables: [...variables.values()], selectors: [...new Set(selectors)] };
}

function checkVariables(map: TokenMap, pages: readonly CheckedPage[], out: Finding[]): void {
  const done = new Set<string>();
  for (const [role, binding] of roleEntries(map)) {
    for (const variable of allVariables(binding)) {
      const id = `${variable.name} @ ${variable.scope}`;
      if (done.has(id)) continue;
      done.add(id);
      const values = pages.flatMap(({ probe }) =>
        probe.variables.filter((v) => v.name === variable.name && v.scope === variable.scope).flatMap((v) => v.values),
      );
      if (values.length === 0) {
        out.push({ severity: 'error', code: 'variable-missing', message: `${role}: ${id} is no longer declared on any checked page`, urls: [] });
      } else if (!values.some((value) => sameValue(value, variable.value))) {
        const now = [...new Set(values)].join(', ');
        out.push({ severity: 'error', code: 'variable-changed', message: `${role}: ${id} was ${variable.value}, now ${now}`, urls: [] });
      }
    }
  }
}

function detectedSources(pages: readonly CheckedPage[], role: ColorRole): string {
  const seen = pages.flatMap(({ url, report }) => {
    const source = report.tokenMap.roles[role]?.source;
    return source ? [`${source} on ${url}`] : [];
  });
  return seen.length > 0 ? ` (detect now reads ${role} as ${seen.join(', ')})` : '';
}

function checkSources(map: TokenMap, pages: readonly CheckedPage[], out: Finding[]): void {
  for (const [role, binding] of roleEntries(map)) {
    const present = pages.some(
      ({ probe, report }) =>
        includesColor(probe.colors, binding.source) ||
        Object.values(report.tokenMap.roles).some((detected) => detected !== undefined && sameColor(detected.source, binding.source)),
    );
    if (present) continue;
    out.push({
      severity: 'error',
      code: 'source-changed',
      message: `${role}: source ${binding.source} no longer appears on any checked page${detectedSources(pages, role)}`,
      urls: [],
    });
  }
}

function checkSlot(slot: LogoSlot, pages: readonly CheckedPage[], out: Finding[]): void {
  const region = inRegion(slot);
  const seen = pages.map(({ url, probe }) => ({
    url,
    observed: probe.slots.find((s) => s.selector === slot.selector),
    confined: region === null ? undefined : probe.slots.find((s) => s.selector === region),
  }));
  const name = `${slot.kind} logo ${slot.selector}`;
  const invalid = seen.filter(({ observed }) => observed?.matches === -1).map(({ url }) => url);
  if (invalid.length > 0) {
    out.push({ severity: 'error', code: 'logo-invalid', message: `${name}: the browser rejects this selector`, urls: invalid });
    return;
  }
  if (seen.every(({ observed }) => (observed?.matches ?? 0) === 0)) {
    out.push({ severity: 'error', code: 'logo-missing', message: `${name} matches nothing on any checked page`, urls: [] });
    return;
  }
  // Counted as the runtime counts (guardLogos): a header slot with a match in
  // a header landmark (or in its `region`, when it names one) is confined to
  // it, so only those matches can be painted.
  const counted = (observed: SlotObservation | undefined, confined?: SlotObservation): number => {
    if (observed === undefined) return 0;
    if (region !== null) return (confined?.matches ?? 0) > 0 ? (confined?.matches ?? 0) : observed.matches;
    return slot.kind === 'header' && observed.inHeader > 0 ? observed.inHeader : observed.matches;
  };
  // The runtime refuses a slot matching more than `matches`; the server cannot
  // count, so this is where a map that would paint more than one element fails.
  const limit = slot.matches ?? 1;
  const many = seen.filter(({ observed, confined }) => counted(observed, confined) > limit);
  if (many.length > 0) {
    // Several icon links (sizes, apple-touch) are normal; the runtime patches each.
    const favicon = slot.technique === 'link-icon';
    const counts = many.map(({ url, observed, confined }) => `${counted(observed, confined)} on ${url}`).join(', ');
    out.push({
      severity: favicon ? 'warning' : 'error',
      code: 'logo-ambiguous',
      message: `${name} matches more than ${limit === 1 ? 'one element' : `${limit} elements`}${slot.kind === 'header' ? ' in the header' : ''} (${counts})`,
      urls: many.map(({ url }) => url),
    });
  }
  for (const { url, observed } of seen) {
    if (observed?.width == null || observed.height == null || slot.width === 0 || slot.height === 0) continue;
    if (Math.abs(observed.width - slot.width) <= RESIZE_TOLERANCE && Math.abs(observed.height - slot.height) <= RESIZE_TOLERANCE) continue;
    out.push({
      severity: 'warning',
      code: 'logo-resized',
      message: `${name} was ${slot.width}×${slot.height}, now ${observed.width}×${observed.height}`,
      urls: [url],
    });
  }
}

function checkLiterals(map: TokenMap, pages: readonly CheckedPage[], options: DriftOptions, out: Finding[]): void {
  for (const [role, binding] of roleEntries(map)) {
    const known = [binding.source, ...binding.literals, ...allVariables(binding).map((v) => v.value), ...(options.ignoreLiterals ?? [])];
    const fresh = new Map<string, Set<string>>();
    for (const { url, report } of BRAND_ROLES.has(role) ? pages : []) {
      for (const detected of Object.values(report.tokenMap.roles)) {
        if (!detected || !sameColor(detected.source, binding.source)) continue;
        for (const literal of detected.literals) {
          const hex = hexOf(literal);
          if (hex === null || includesColor(known, hex)) continue;
          fresh.set(hex, (fresh.get(hex) ?? new Set()).add(url));
        }
      }
    }
    if (fresh.size > 0) {
      const urls = new Set([...fresh.values()].flatMap((set) => [...set]));
      out.push({
        severity: 'error',
        code: 'new-literals',
        message: `${role}: hard-coded colours in its ramp that the map does not cover: ${[...fresh.keys()].join(' ')}. Add them to literals, or to check.ignoreLiterals if they are not brand colours`,
        urls: [...urls],
      });
    }
    const stale = binding.literals.filter((literal) => !pages.some(({ probe }) => includesColor(probe.colors, literal)));
    if (stale.length > 0) {
      out.push({ severity: 'warning', code: 'stale-literals', message: `${role}: literals no longer on any checked page: ${stale.join(' ')}`, urls: [] });
    }
  }
}

const ORDER: readonly DriftCode[] = [
  'variable-missing',
  'variable-changed',
  'source-changed',
  'logo-invalid',
  'logo-missing',
  'logo-ambiguous',
  'new-literals',
  'logo-resized',
  'stale-literals',
  'unreadable-stylesheets',
];

/** Every way the running app has moved away from the pinned map, errors first. */
export function findDrift(map: TokenMap, pages: readonly CheckedPage[], options: DriftOptions = {}): Finding[] {
  const out: Finding[] = [];
  checkVariables(map, pages, out);
  checkSources(map, pages, out);
  for (const slot of map.logoSlots) checkSlot(slot, pages, out);
  checkLiterals(map, pages, options, out);
  for (const { url, probe } of pages) {
    if (probe.unreadableStylesheets === 0) continue;
    out.push({
      severity: 'warning',
      code: 'unreadable-stylesheets',
      message: `${probe.unreadableStylesheets} stylesheet(s) could not be read; drift inside them is not checked`,
      urls: [url],
    });
  }
  const rank = (finding: Finding): number => (finding.severity === 'error' ? 0 : 100) + ORDER.indexOf(finding.code);
  return out.sort((a, b) => rank(a) - rank(b));
}
