// @ts-check
/** Scores site results and renders out/report.md. Pure apart from the returned text. */
import { chroma, LEGIBLE } from './compare.mjs';

/**
 * Thresholds. See README.md for the reasoning.
 * fail: the tool broke a promise it makes unconditionally (layout/fonts
 *       untouched, remove() restores, no page errors, the tenant logo only on
 *       the host's own logo) or the run crashed.
 * warn: auto mode produced a visibly wrong or weak result.
 * n/a:  nothing on the page to theme, confirmed by the scorer; not a pass.
 * minBrandOverrule: share of measured brand surfaces that must change for the
 *       measurement to overrule detect's own low coverage estimate.
 */
export const THRESHOLDS = { minCoverage: 0.5, minBrandChanged: 0.5, minBrandSurfaces: 3, minBrandOverrule: 0.75 };

/** Render-relevant requests missing from the HAR (analytics beacons and prefetches do not matter). */
export const missingRequests = (/** @type {any} */ r) =>
  (r.failedRequests ?? []).filter((/** @type {string} */ f) => /^(document|stylesheet|script|font) /.test(f) && !f.includes('ERR_ABORTED'));

/** @param {any} r @returns {{ status: 'pass' | 'warn' | 'fail' | 'n/a', reasons: string[], notes: string[] }} */
export function scoreSite(r) {
  if (!r.ok) return { status: 'fail', reasons: [`run failed: ${r.error}`], notes: [] };
  const m = r.metrics;
  const fail = [];
  const warn = [];
  /** Facts that changed no status but a reader should see. */
  const notes = [];
  let nothingToTheme = false;
  if (m.layout.diffs > 0) fail.push(`${m.layout.diffs} layout/typography diffs`);
  if (m.remove.mismatches > 0) fail.push(`${m.remove.mismatches} colors not restored by remove()`);
  const pageErrors = r.errors.introduced.filter((/** @type {string} */ e) => e.startsWith('pageerror'));
  if (pageErrors.length) fail.push(`${pageErrors.length} page errors after injection`);
  if (m.foreignLogo?.foreign) fail.push(`${m.foreignLogo.foreign} foreign logo swaps (tenant logo painted on an element that is not the host's header logo)`);
  const measured = m.brand.total >= THRESHOLDS.minBrandSurfaces;
  const brandShare = measured ? m.brand.changed / m.brand.total : 0;
  if (r.detection.coverage < THRESHOLDS.minCoverage) {
    // detect's coverage is its own estimate over every colored area, demo variants in other palettes included.
    // Direct measurement of the brand surfaces overrules it when there is enough of it and it is clearly good.
    if (measured && brandShare >= THRESHOLDS.minBrandOverrule) notes.push(`detect coverage ${r.detection.coverage.toFixed(2)} overruled: ${pct(m.brand.changed, m.brand.total)} of ${m.brand.total} brand surfaces changed`);
    else warn.push(`coverage ${r.detection.coverage.toFixed(2)}`);
  }
  const fr = m.falseRecolors.status + m.falseRecolors.neutral + (m.falseRecolors.offTheme ?? 0) + (m.falseRecolors.notBrand ?? 0);
  if (fr > 0) warn.push(`${fr} false recolors`);
  if (m.statusRing) notes.push(`${m.statusRing} status elements had only a brand-colored ring themed (status color unchanged)`);
  if (measured && brandShare < THRESHOLDS.minBrandChanged) warn.push(`brand surfaces changed ${pct(m.brand.changed, m.brand.total)}`);
  if (m.illegible?.count) warn.push(`${m.illegible.count} text elements made hard to read (contrast fell below ${LEGIBLE}:1 and to half or less)`);
  if (!r.detection.roles.primary) {
    const nothing = r.detection.stats.nothingToTheme;
    const why = nothing ? ` (detect reports nothing to theme: ${nothing.reason}${nothing.colors.length ? ` ${nothing.colors.join(' ')}` : ''})` : '';
    // Only when detect says the page is neutral AND the scorer independently finds no chromatic brand surface.
    if (nothing?.reason === 'neutral' && m.brand.total === 0) {
      nothingToTheme = true;
      notes.push(`nothing to theme: detect reports a neutral page and the scorer found no chromatic brand surface`);
    } else warn.push(`no primary role${why}`);
  }
  const pageLogos = r.logo.pageLogos;
  if (!r.logo.found) {
    // Older results lack pageLogos: keep warning, as before.
    if (pageLogos && pageLogos.length === 0) notes.push('no header logo slot, and the page header shows no logo');
    else warn.push(`no header logo slot${pageLogos?.length ? ` (page header shows ${pageLogos[0]})` : ''}`);
  } else if (!r.logo.sizeKept) warn.push('logo box size changed');
  else if (r.logo.selectorLost) warn.push('logo not swapped: slot selector stops matching after apply');
  else if (!r.logo.swapped) warn.push('logo not swapped');
  // Only requests that shape what is rendered: analytics beacons and prefetches missing from a HAR do not matter.
  const missing = missingRequests(r).length;
  if (r.mode === 'replay' && missing > 0) warn.push(`replay: ${missing} render-relevant requests not in HAR (page may differ from the recording)`);
  if (r.nonceServed?.length) notes.push(`replay: ${r.nonceServed.length} requests served from the HAR entry with the same path (URL differs only in its query)`);
  if (r.detection.stats.unreadableStylesheets > 0) warn.push(`${r.detection.stats.unreadableStylesheets} unreadable stylesheets`);
  const status = fail.length ? 'fail' : warn.length ? 'warn' : nothingToTheme ? 'n/a' : 'pass';
  return { status, reasons: [...fail, ...warn], notes };
}

const pct = (/** @type {number} */ a, /** @type {number} */ b) => (b ? `${Math.round((100 * a) / b)}%` : 'n/a');
const rgb = (/** @type {string} */ h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

/** Cause tags for the patterns section, derived from one result. */
function causes(/** @type {any} */ r) {
  if (!r.ok) return [['run-failed', r.error]];
  const out = [];
  const m = r.metrics;
  const roles = r.detection.roles;
  if (!roles.primary) out.push(['no-primary', '']);
  for (const role of ['primary', 'secondary', 'accent']) {
    if (roles[role] && chroma(rgb(roles[role].source)) <= 0.08) out.push(['gray-role', `${role}=${roles[role].source}`]);
  }
  const full = r.tokenMap?.roles ?? {};
  // Named as detect reads names: `tertiary` names the accent, and a component rule's selector
  // (`.btn-secondary { --bs-btn-bg }`) names the role its variables carry.
  const ROLE_WORDS = { secondary: /secondary/i, accent: /accent|tertiary/i };
  for (const role of ['secondary', 'accent']) {
    const vars = full[role]?.variables ?? [];
    const named = vars.some((/** @type {any} */ v) => ROLE_WORDS[role].test(v.name) || ROLE_WORDS[role].test(v.scope));
    if (full[role] && !named) out.push(['unnamed-role', `${role}=${full[role].source}`]);
  }
  for (const role of ['primary', 'secondary', 'accent']) {
    const neutralVars = (full[role]?.variables ?? []).filter((/** @type {any} */ v) => /gr[ae]y|slate|zinc|neutral|(^|-)base-(\d|content)|text-(primary|secondary)$|border-secondary$|(card|popover|sidebar)-foreground$/i.test(v.name));
    if (neutralVars.length) out.push(['neutral-vars-in-role', `${role}: ${neutralVars.length}, e.g. ${neutralVars[0].name}`]);
  }
  if ((full.primary?.variables.length ?? 0) >= 400 || (full.secondary?.variables.length ?? 0) >= 400) out.push(['role-cap', 'a role hit the 400-variable cap']);
  if (m.falseRecolors.offTheme) out.push(['off-theme', `${m.falseRecolors.offTheme}, e.g. ${m.falseRecolors.worst.find((/** @type {any} */ w) => w.reason === 'off-theme')?.sel ?? ''}`]);
  if (m.falseRecolors.status) out.push(['status-recolored', `${m.falseRecolors.status} via ${Object.keys(m.falseRecolors.byRole).join('/')}`]);
  if (m.falseRecolors.neutral) out.push(['neutral-recolored', `${m.falseRecolors.neutral} (${Object.entries(m.falseRecolors.byRole).map(([k, v]) => `${k}:${v}`).join(', ')})`]);
  const missed = (/** @type {string} */ why) => m.brand.missed.filter((/** @type {any} */ x) => x.why === why);
  const unmapped = missed('color not in the map');
  if (unmapped.length) out.push(['brand-unmapped', [...new Set(unmapped.flatMap((/** @type {any} */ x) => x.colors))].slice(0, 4).join(' ')]);
  if (missed('color is in the map but not overridden').length) out.push(['brand-mapped-not-overridden', missed('color is in the map but not overridden')[0].sel]);
  if (missed('inline style').length) out.push(['brand-inline', missed('inline style')[0].sel]);
  if (r.detection.stats.unreadableStylesheets) out.push(['unreadable-sheets', `${r.detection.stats.unreadableStylesheets}`]);
  if (m.layout.diffs) out.push(['layout', m.layout.examples[0]?.sel ?? '']);
  if (m.layout.notReverted) out.push(['layout-noise', `${m.layout.notReverted} moved and did not move back after remove()`]);
  if (m.remove.mismatches) out.push(['remove-mismatch', m.remove.examples[0]?.sel ?? '']);
  if (m.falseRecolors.notBrand) out.push(['not-brand-recolored', `${m.falseRecolors.notBrand}, e.g. ${m.falseRecolors.worst.find((/** @type {any} */ w) => w.reason.startsWith('expected unchanged'))?.sel ?? ''}`]);
  if (m.illegible?.count) out.push(['illegible', `${m.illegible.count}, e.g. ${m.illegible.examples[0]?.sel ?? ''}`]);
  if (!r.logo.found && r.logo.pageLogos?.length === 0) out.push(['logo-none-on-page', '']);
  else if (!r.logo.found) out.push(['logo-missing', r.logo.pageLogos?.[0] ?? '']);
  else if (!r.logo.sizeKept) out.push(['logo-resized', r.logo.slot.selector]);
  else if (r.logo.selectorLost) out.push(['logo-selector-lost', r.logo.slot.selector]);
  else if (!r.logo.swapped) out.push(['logo-not-swapped', r.logo.slot.selector]);
  if (m.foreignLogo?.foreign) out.push(['foreign-logo', `${m.foreignLogo.foreign}, e.g. ${m.foreignLogo.examples[0]?.sel ?? ''}`]);
  if (r.errors.introduced.length) out.push(['tool-errors', r.errors.introduced[0]]);
  return out;
}

const PATTERN_TEXT = {
  'run-failed': 'Run failed (site unreachable, timeout or crash)',
  'no-primary': 'No primary detected: nothing brand-colored gets themed',
  'unnamed-role': 'Secondary/accent chosen from an unnamed hue cluster (no bound variable carries the role name in its name or scope): often code syntax highlighting, illustration or status colors',
  'neutral-vars-in-role': 'Neutral-named variables (gray/slate/base/text-primary/border-secondary/foreground) bound into a brand role, by name hint or by hue',
  'role-cap': 'A role hit detect\'s 400-variable cap; the variables cut off (often per-instance hashed scopes) are never re-declared',
  'off-theme': 'Elements recolored to a color that is none of the theme hues: a variable whose value is far from its role source was shifted by the source-to-theme offset (e.g. a name-hinted `--brand-color` in a different hue than the detected primary)',
  'gray-role': 'A role was bound to a near-gray source (usually a name-hinted `--secondary`/`--primary` that is a neutral), so neutrals take the brand color',
  'status-recolored': 'Status-colored elements (danger/warning/success) were recolored',
  'neutral-recolored': 'Gray/neutral elements were recolored',
  'brand-unmapped': 'Brand surfaces left unchanged because their color is not in the map (detected source/ramp misses the color the page actually paints)',
  'brand-mapped-not-overridden': 'Brand surfaces unchanged although their color is in the map (runtime could not reach the declaration: CSS-in-JS insertRule, shadow DOM, inline style, var() resolved elsewhere)',
  'brand-inline': 'Brand surfaces painted by inline style attributes (never overridden by design)',
  'unreadable-sheets': 'Stylesheets stayed unreadable even with the fetch bridge',
  layout: 'Layout or typography changed',
  'layout-noise': 'Boxes moved during the run but not back after remove(): host animation, not counted as a tool layout diff',
  'remove-mismatch': 'remove() did not restore computed colors',
  'logo-missing': 'No header logo slot found although the page header shows a logo',
  'logo-none-on-page': 'No header logo slot, and the page header shows no logo (not scored)',
  'not-brand-recolored': 'Elements in colors the site\'s `expect.notBrand` lists (other-palette demo variants, ink) were recolored',
  illegible: 'Text whose contrast against its backdrop fell below 3:1, and to half or less, after apply',
  'logo-resized': 'Logo slot box changed size',
  'logo-selector-lost': 'Logo not swapped: the runtime rewrites the img `alt`, and the detected slot selector matches on `alt`, so the swap rule stops matching',
  'logo-not-swapped': 'Header slot found but its rendered image did not change',
  'foreign-logo': "Tenant logo painted on someone else's content or a non-logo element (sponsor, partner, social mark, sidebar icon)",
  'tool-errors': 'Console/page errors appeared after injection that were not there before',
};

/** @param {any[]} results @param {{ mode: string, harBytes: number, date: string }} meta */
export function writeReport(results, meta) {
  const lines = [
    `# right-label corpus report`,
    '',
    `Mode: **${meta.mode}** · ${meta.date} · ${results.length} sites · HAR total ${(meta.harBytes / 1e6).toFixed(1)} MB`,
    '',
    'Test theme: primary #E8590C, secondary #1F3A5F, accent #0F766E, header logo (data: PNG). Detected map, auto mode.',
    '',
    '| site | library | coverage | roles found | elements changed | brand surfaces changed | false recolors (status/neutral/off-theme/not-brand) | made hard to read | layout diffs | remove mismatches | foreign logo swaps | detect+apply ms | status |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|---|',
  ];
  const scored = results.map((r) => ({ r, s: scoreSite(r) }));
  for (const { r, s } of scored) {
    if (!r.ok) {
      lines.push(`| ${r.id} | ${r.library} | – | – | – | – | – | – | – | – | – | – | **fail** |`);
      continue;
    }
    const m = r.metrics;
    const roles = Object.entries(r.detection.roles).map(([k, v]) => `${k[0]}${k === 'secondary' ? 'e' : ''}:${/** @type {any} */ (v).source}`).join(' ');
    lines.push(
      `| ${r.id} | ${r.library} | ${r.detection.coverage.toFixed(2)} | ${roles || '–'} | ${pct(m.changed, m.stable)} | ${pct(m.brand.changed, m.brand.total)} (${m.brand.changed}/${m.brand.total}) | ${m.falseRecolors.status}/${m.falseRecolors.neutral}/${m.falseRecolors.offTheme ?? 0}/${m.falseRecolors.notBrand ?? 0} | ${m.illegible?.count ?? '–'} | ${m.layout.diffs}${r.logo.found && !r.logo.sizeKept ? ' +logo' : ''} | ${m.remove.mismatches} | ${m.foreignLogo ? `${m.foreignLogo.foreign}/${m.foreignLogo.painted}` : '–'} | ${r.detection.ms}+${r.apply.ms} | **${s.status}** |`,
    );
  }
  const count = (/** @type {string} */ st) => scored.filter((x) => x.s.status === st).length;
  lines.push('', `pass ${count('pass')} · n/a ${count('n/a')} · warn ${count('warn')} · fail ${count('fail')}`, '');
  lines.push('Foreign logo swaps: foreign/painted, elements painted with the tenant logo that are not the host\'s header logo / all elements painted with it.', '');
  lines.push('Roles: p primary, se secondary, a accent, s surface, t text (source colors as detected).', '');
  lines.push('## Status reasons', '');
  for (const { r, s } of scored) {
    lines.push(`- **${r.id}** (${s.status}): ${s.reasons.join('; ') || 'all checks passed'}${s.notes.length ? ` — note: ${s.notes.join('; ')}` : ''}`);
  }

  const missing = results.filter((x) => x.ok && x.mode === 'replay' && missingRequests(x).length);
  if (missing.length) {
    lines.push('', '## Render-relevant requests missing from the HARs (re-record these)', '');
    for (const r of missing) for (const f of missingRequests(r)) lines.push(`- **${r.id}** ${f}`);
  }

  const illegible = results.filter((x) => x.ok && x.metrics.illegible?.count);
  if (illegible.length) {
    lines.push('', '## Text made hard to read', '');
    for (const r of illegible) {
      for (const e of r.metrics.illegible.examples.slice(0, 5)) lines.push(`- **${r.id}** \`${e.sel}\` — contrast ${e.contrast[0]}:1 → ${e.contrast[1]}:1, ${e.color[0]} → ${e.color[1]}`);
    }
  }

  lines.push('', '## Patterns (auto-grouped by cause)', '');
  /** @type {Map<string, string[]>} */
  const groups = new Map();
  for (const r of results) {
    for (const [tag, detail] of causes(r)) {
      const list = groups.get(tag) ?? [];
      list.push(`${r.id}${detail ? ` (${String(detail).slice(0, 90)})` : ''}`);
      groups.set(tag, list);
    }
  }
  for (const [tag, list] of [...groups].sort((a, b) => b[1].length - a[1].length)) {
    lines.push(`- **${/** @type {any} */ (PATTERN_TEXT)[tag] ?? tag}** — ${list.length} site(s): ${list.join(', ')}`);
  }

  const foreign = results.filter((x) => x.ok && x.metrics.foreignLogo?.foreign);
  if (foreign.length) {
    lines.push('', '## Foreign logo swaps', '');
    for (const r of foreign) for (const f of r.metrics.foreignLogo.examples) lines.push(`- **${r.id}** \`${f.sel}\` — ${f.why}`);
  }

  lines.push('', '## Worst false recolors per site', '');
  for (const r of results.filter((x) => x.ok && x.metrics.falseRecolors.worst.length)) {
    lines.push(`### ${r.id}`, '');
    for (const w of r.metrics.falseRecolors.worst.slice(0, 5)) {
      const change = Object.entries(w.changes).slice(0, 2).map(([p, [a, b]]) => `${p}: ${a.slice(0, 40)} → ${b.slice(0, 40)}`).join('; ');
      lines.push(`- \`${w.sel}\`${w.count > 1 ? ` ×${w.count}` : ''} — ${w.reason}, via ${w.role}, ${w.area}px² — ${change}`);
    }
    lines.push('');
  }
  return lines.join('\n');
}
