/** The human-readable summary `scan` prints so a vendor knows what to review. */
import { COLOR_ROLES, type RoleBinding, type TokenMap, type VariableBinding } from '@right-label/core';
import type { MergeResult } from './merge.js';
import type { ScanStats, ScannedPage } from './types.js';

const MAX_VARIABLES_SHOWN = 8;
const LOW_COVERAGE = 0.5;

const plural = (count: number, word: string): string => `${count} ${word}${count === 1 ? '' : 's'}`;
const pad = (text: string, width: number): string => text.padEnd(width);
const variableLine = (v: VariableBinding): string =>
  `${v.name} @ ${v.scope} = ${v.value}${v.hostScope === undefined ? '' : ` (declared @ ${v.hostScope})`}`;

function roleLines(role: string, binding: RoleBinding | undefined): string[] {
  if (!binding) return [`  ${pad(role, 10)}not detected`];
  const fgVars = binding.foregroundVariables ?? [];
  const foreground = binding.foreground
    ? `, foreground ${binding.foreground}${fgVars.length > 0 ? ` (${plural(fgVars.length, 'variable')})` : ''}`
    : '';
  const lines = [
    `  ${pad(role, 10)}${binding.source}  ${plural(binding.variables.length, 'variable')}, ${plural(binding.literals.length, 'literal')}${foreground}`,
  ];
  for (const variable of binding.variables.slice(0, MAX_VARIABLES_SHOWN)) lines.push(`            ${variableLine(variable)}`);
  if (binding.variables.length > MAX_VARIABLES_SHOWN) {
    lines.push(`            … ${binding.variables.length - MAX_VARIABLES_SHOWN} more in the map`);
  }
  if (binding.literals.length > 0) lines.push(`            literals: ${binding.literals.join(' ')}`);
  return lines;
}

/** Why detect found nothing to theme on a page, in the review's words. */
export function nothingToThemeLine(nothing: NonNullable<ScanStats['nothingToTheme']>): string {
  const lead = 'nothing to theme: no brand colour that a theme can change was found, so tenant colours will not show here (the logo still can).';
  if (nothing.reason === 'unreachable' && nothing.colors.length > 0) {
    const list = nothing.colors.join(', ');
    return `${lead} Its brand colour${nothing.colors.length === 1 ? '' : 's'} (${list}) ${nothing.colors.length === 1 ? 'is' : 'are'} set by HTML attributes or inline styles, which a theme cannot override; move ${nothing.colors.length === 1 ? 'it' : 'them'} into a stylesheet or a CSS variable to make ${nothing.colors.length === 1 ? 'it' : 'them'} themeable.`;
  }
  return `${lead} The page paints no chromatic colour from its stylesheets (a neutral design). Add a role by hand if a colour should follow the brand.`;
}

/** Things detect was unsure about, per page and for the merged map. */
export function uncertainties(pages: readonly ScannedPage[], merged: MergeResult): string[] {
  const out: string[] = [];
  for (const { url, report } of pages) {
    const { stats, tokenMap } = report;
    if (stats.offHueVariables.length > 0) {
      out.push(
        `${url}: ${plural(stats.offHueVariables.length, 'variable')} named for a brand role but off its hue, left unbound: ${stats.offHueVariables.join(', ')}. Add any that should follow the brand by hand.`,
      );
    }
    if (stats.cappedBindings > 0) {
      out.push(`${url}: ${plural(stats.cappedBindings, 'binding')} left out by detect's per-role caps. Compare the map with your design tokens.`);
    } else if (stats.truncated) {
      out.push(`${url}: the scan hit a work cap on a very large page; the map may be incomplete.`);
    }
    if (stats.unreadableStylesheets > 0) {
      out.push(`${url}: ${plural(stats.unreadableStylesheets, 'stylesheet')} could not be read; their colours are not in the map.`);
    }
    if (stats.nothingToTheme) out.push(`${url}: ${nothingToThemeLine(stats.nothingToTheme)}`);
    if (tokenMap.coverage !== undefined && tokenMap.coverage < LOW_COVERAGE) {
      out.push(`${url}: coverage ${tokenMap.coverage.toFixed(2)}; most coloured surface is out of the map's reach.`);
    }
  }
  const map = merged.tokenMap;
  if (!map.roles.primary) out.push('No primary role was detected. Add it by hand or the tenant colour will not show.');
  const headers = map.logoSlots.filter((slot) => slot.kind === 'header');
  if (headers.length === 0) out.push('No header logo slot was detected. Add one by hand if tenants upload a logo.');
  if (headers.length > 1) {
    out.push(`${plural(headers.length, 'header logo slot')}: the runtime replaces every one. Keep the real logo, delete the rest.`);
  }
  for (const note of merged.notes) out.push(note.message);
  return out;
}

/** Full review summary for `scan`. */
export function formatReview(pages: readonly ScannedPage[], merged: MergeResult, destination: string): string {
  const map: TokenMap = merged.tokenMap;
  const urlWidth = Math.max(...pages.map((page) => page.url.length), 10) + 2;
  const lines = [`right-label scan: ${plural(pages.length, 'page')}`];
  for (const { url, report } of pages) {
    const { stats, tokenMap } = report;
    const coverage = tokenMap.coverage === undefined ? 'n/a' : tokenMap.coverage.toFixed(2);
    lines.push(
      `  ${pad(url, urlWidth)}coverage ${coverage}  stylesheets ${stats.stylesheets} (${stats.unreadableStylesheets} unreadable)  sampled ${stats.sampledElements}`,
    );
  }
  lines.push('', 'Roles');
  for (const role of COLOR_ROLES) lines.push(...roleLines(role, map.roles[role]));
  lines.push('', 'Logo slots');
  if (map.logoSlots.length === 0) lines.push('  none detected');
  for (const slot of map.logoSlots) {
    const region = slot.region === undefined ? '' : `  within ${slot.region}`;
    lines.push(`  ${pad(slot.kind, 9)}${pad(slot.technique, 18)}${pad(slot.selector, 40)}${slot.width}×${slot.height}${region}`);
  }
  const doubts = uncertainties(pages, merged);
  lines.push('', doubts.length > 0 ? `Review before committing (${doubts.length})` : 'Nothing flagged as uncertain.');
  for (const doubt of doubts) lines.push(`  ! ${doubt}`);
  lines.push('', `Wrote ${destination} (pinned). Review it, commit it, and run \`right-label check\` in CI.`);
  return `${lines.join('\n')}\n`;
}
