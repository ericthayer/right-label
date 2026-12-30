// @ts-check
/**
 * Turns probe snapshots into per-site metrics. Pure: no browser, no I/O.
 *
 * Snapshots: A and B are taken 1.2 s apart before injection, C after apply
 * (once paint is stable), D after remove(), C2 after a second apply. An element is "stable" when A and
 * B agree on paint and layout and it is still connected in C and D: only
 * stable elements are scored, so carousels, spinners and re-renders by the
 * host are not blamed on the tool.
 */

/** @typedef {import('./probe.js').ElementRecord} Rec */
/** @typedef {[number, number, number, number]} Rgba */

/** Chroma in 0..1: max - min channel. */
export const chroma = (/** @type {number[]} */ c) => (Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2])) / 255;
const GRAY = 0.08;
const CHROMATIC = 0.15;

export function hue(/** @type {number[]} */ c) {
  const [r, g, b] = c.map((v) => v / 255);
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  if (d === 0) return 0;
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}
const hueGap = (/** @type {number} */ a, /** @type {number} */ b) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));
export const hex = (/** @type {number[]} */ c) => `#${c.slice(0, 3).map((v) => v.toString(16).padStart(2, '0')).join('')}`;

/** Every color this element paints with at least 10% alpha. */
const painted = (/** @type {Rec} */ rec) => Object.values(rec.cols).flat().filter((c) => c[3] >= 0.1);
export const isGray = (/** @type {Rec} */ rec) => {
  const cols = painted(rec);
  return cols.length > 0 && cols.every((c) => chroma(c) <= GRAY);
};
const chromaticCols = (/** @type {Rec} */ rec) => painted(rec).filter((c) => c[3] >= 0.5 && chroma(c) >= CHROMATIC);
/** Red, orange, yellow or green: the hues status colors live in. */
const statusHue = (/** @type {number[]} */ c) => {
  const h = hue(c);
  return h <= 70 || h >= 330 || (h >= 80 && h <= 170);
};
const isStatus = (/** @type {Rec} */ rec) => rec.status !== null && chromaticCols(rec).some(statusHue);
/** Edges drawn around an element: borders, outlines and shadows, never its fill or its text. */
const EDGE = /^(border-.*-color|outline-color|box-shadow)$/;
/**
 * Only the ring around a status element changed, and it was painted in another chromatic hue: a focus
 * ring in the host's link color (Bulma's blue ring on its red, amber and green buttons). The status
 * color itself is untouched. A ring that was gray or a status hue does not qualify.
 */
const brandRingOnly = (/** @type {Rec} */ b, /** @type {string[]} */ props) =>
  props.every((p) => {
    const cols = b.cols[p] ?? [];
    return EDGE.test(p) && cols.length > 0 && cols.every((c) => chroma(c) >= CHROMATIC && !statusHue(c));
  });
/** Fills (background, border, fill) that match one of the detected role sources, chromatic or not. */
const paintsSource = (/** @type {Rec} */ rec, /** @type {number[][]} */ sources) =>
  Object.entries(rec.cols)
    .filter(([prop]) => !/^(color|-webkit-text-fill-color|text-decoration-color|box-shadow)$/.test(prop))
    .flatMap(([, cols]) => cols)
    .some((c) => c[3] >= 0.5 && sources.some((s) => Math.max(...[0, 1, 2].map((i) => Math.abs(c[i] - s[i]))) <= 3));
const near = (/** @type {number[]} */ c, /** @type {number[]} */ s) => Math.max(...[0, 1, 2].map((i) => Math.abs(c[i] - s[i]))) <= 3;
/**
 * Paints only colors the site's `expect.notBrand` lists (sites.json): a demo variant in another
 * palette (Chakra's colorPalette rows, PrimeNG's "help" purple, a page's slate/navy ink). Such an
 * element is not a brand surface, and it should not change.
 */
const isNotBrand = (/** @type {Rec} */ rec, /** @type {number[][]} */ notBrand) => {
  const cols = chromaticCols(rec);
  return notBrand.length > 0 && cols.length > 0 && cols.every((c) => notBrand.some((n) => near(c, n)));
};
/** Interactive, not status, not another palette, and painted either chromatic or with a detected role color (neutral-brand hosts). */
const isBrand = (/** @type {Rec} */ rec, /** @type {number[][]} */ sources, /** @type {number[][]} */ notBrand = []) =>
  rec.kind !== null && !isStatus(rec) && !isNotBrand(rec, notBrand) && (chromaticCols(rec).length > 0 || paintsSource(rec, sources));
const same = (/** @type {unknown} */ a, /** @type {unknown} */ b) => JSON.stringify(a) === JSON.stringify(b);
const area = (/** @type {Rec} */ rec) => Math.round(rec.rect[2] * rec.rect[3]);

/** Which theme color a new color most likely came from, by hue. */
function attribute(/** @type {Record<string, number[]>} */ theme, /** @type {number[][]} */ cols) {
  let best = null;
  let gap = 40;
  for (const c of cols.filter((x) => chroma(x) >= 0.1)) {
    for (const [role, t] of Object.entries(theme)) {
      const g = hueGap(hue(c), hue(t));
      if (g < gap) [best, gap] = [role, g];
    }
  }
  return best;
}

/** True when a changed prop now paints a chromatic color far (> 40° hue) from every theme color and new to the element. */
function offTheme(/** @type {Record<string, number[]>} */ theme, /** @type {Rec} */ b, /** @type {Rec} */ c, /** @type {string[]} */ props) {
  const before = Object.values(b.cols).flat().map(hex);
  return props.some((p) =>
    (c.cols[p] ?? []).some(
      (col) => col[3] >= 0.5 && chroma(col) >= CHROMATIC && !before.includes(hex(col)) && Object.values(theme).every((t) => hueGap(hue(col), hue(t)) > 40),
    ),
  );
}

/** The props whose value changed, with before and after. */
function delta(/** @type {Rec} */ before, /** @type {Rec} */ after) {
  /** @type {Record<string, [string, string]>} */
  const out = {};
  for (const prop of new Set([...Object.keys(before.paint), ...Object.keys(after.paint)])) {
    if (before.paint[prop] !== after.paint[prop]) out[prop] = [before.paint[prop] ?? '', after.paint[prop] ?? ''];
  }
  return out;
}

const HIDDEN_TEXT = new Set(['-webkit-text-fill-color', 'text-decoration-color']);
const TRANSPARENT = /^rgba\(\d+, \d+, \d+, 0\)$/;
/**
 * The change paints the tenant logo as a background image: adds one where there was none, or
 * replaces the host's own background-image logo with the test theme's logo (a data: PNG). Where
 * it lands is judged by the foreign-logo check, not here.
 */
const logoGained = (/** @type {Record<string, [string, string]>} */ changes) =>
  !!changes['background-image'] && changes['background-image'][1].includes('url(') &&
  (!changes['background-image'][0].includes('url(') || /url\("?data:image\/png/.test(changes['background-image'][1]));

const FOREGROUND = new Set(['color', 'fill', 'stroke', '-webkit-text-fill-color', 'text-decoration-color']);
/** Paint below this alpha is invisible: `painted` and the gray/brand classification ignore it too. */
const VISIBLE_ALPHA = 0.1;
/** Every changed prop paints below VISIBLE_ALPHA before and after (e.g. a 5%-alpha primary-tinted border). */
const invisibleChange = (/** @type {Rec} */ b, /** @type {Rec} */ c, /** @type {string[]} */ props) =>
  props.length > 0 &&
  props.every((p) => p !== 'background-image' && p !== 'box-shadow' && [...(b.cols[p] ?? []), ...(c.cols[p] ?? [])].every((col) => col[3] < VISIBLE_ALPHA));

/** WCAG relative luminance and contrast ratio. */
const lum = (/** @type {number[]} */ c) => {
  const [r, g, bl] = c.slice(0, 3).map((v) => {
    const x = v / 255;
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
};
const ratio = (/** @type {number[]} */ a, /** @type {number[]} */ b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
/** Text contrast against what is behind it, or null when unknown (no own text, a background image, no `back` recorded). */
function textContrast(/** @type {Rec} */ rec) {
  const fg = (rec.cols['-webkit-text-fill-color'] ?? rec.cols.color ?? [])[0];
  if (!fg || fg[3] < VISIBLE_ALPHA || rec.paint['background-image']) return null;
  const own = (rec.cols['background-color'] ?? [])[0];
  const bg = own && own[3] >= 0.5 ? own : rec.back;
  if (!bg) return null;
  const a = fg[3];
  return ratio([0, 1, 2].map((i) => fg[i] * a + bg[i] * (1 - a)), bg);
}
/**
 * Text that was at or above LEGIBLE (WCAG's minimum for large text and UI) and after apply is
 * below it AND at most half its old contrast has been made hard to read. The halving keeps a
 * tenant color that is merely a shade lighter than the host's (orange text on a tinted surface
 * at 2.9:1 where the host's blue had 3.9:1) from being blamed on the tool.
 */
export const LEGIBLE = 3;
const contains = (/** @type {number[]} */ o, /** @type {number[]} */ i) =>
  o[0] <= i[0] && o[1] <= i[1] && o[0] + o[2] >= i[0] + i[2] && o[1] + o[3] >= i[1] + i[3];

/** Per element: index of the smallest sampled box that contains it and paints an opaque background. */
function backdrops(/** @type {(Rec|null)[]} */ B) {
  const opaque = B.map((r, i) => (r && (r.cols['background-color'] ?? []).some((c) => c[3] >= 0.5) ? i : -1)).filter((i) => i >= 0);
  return B.map((rec, i) => {
    if (!rec) return -1;
    let best = -1;
    for (const j of opaque) {
      const o = /** @type {Rec} */ (B[j]);
      if (j !== i && contains(o.rect, rec.rect) && (best < 0 || area(o) < area(/** @type {Rec} */ (B[best])))) best = j;
    }
    return best;
  });
}

/**
 * @param {{ A: (Rec|null)[], B: (Rec|null)[], C: (Rec|null)[], D: (Rec|null)[], logoIndex: number,
 *   C2?: (Rec|null)[], theme: Record<string, number[]>, mapped: Set<string>, sources: number[][], notBrand?: number[][] }} input
 */
export function compare({ A, B, C, D, C2, logoIndex, theme, mapped, sources, notBrand = [] }) {
  const out = {
    sampled: B.length,
    stable: 0,
    unstable: 0,
    detached: 0,
    changed: 0,
    /** Neutral text/icons whose color changed because the background behind them did (contrast fix): expected. */
    contrastAdjusted: 0,
    /** Elements whose only change is the logo image (for a text wordmark, plus its text hidden): expected. */
    logoSwap: 0,
    /** Neutral icons/labels inside a recolored brand control that took one of the control's new colors (currentColor): part of that control. */
    followsControl: 0,
    /** Changes confined to paint below 10% alpha before and after: not visible, not scored. */
    invisible: 0,
    /** Status elements whose only change is a ring painted in another hue (a focus ring in the link color). */
    statusRing: 0,
    /** Elements that paint only `expect.notBrand` colors (sites.json): not brand surfaces. */
    notBrand: 0,
    /** Text whose contrast against its backdrop fell from >= LEGIBLE to below it. */
    illegible: { count: 0, examples: /** @type {any[]} */ ([]) },
    /** Chromatic, non-interactive, non-status elements that changed (illustrations, code, badges): informational. */
    otherChromaticChanged: 0,
    brand: { total: 0, changed: 0, byKind: /** @type {Record<string, [number, number]>} */ ({}), missed: /** @type {any[]} */ ([]) },
    falseRecolors: { status: 0, neutral: 0, offTheme: 0, notBrand: 0, statusCandidates: 0, neutralCandidates: 0, worst: /** @type {any[]} */ ([]), byRole: /** @type {Record<string, number>} */ ({}) },
    layout: { diffs: 0, examples: /** @type {any[]} */ ([]), notReverted: 0 },
    logoBox: /** @type {any} */ (null),
    remove: { mismatches: 0, examples: /** @type {any[]} */ ([]) },
  };
  const behind = backdrops(B);
  /** Changed brand controls with their new colors, for icons/labels that follow them. */
  const controls = /** @type {{ rect: number[], cols: string[] }[]} */ ([]);
  for (let i = 0; i < B.length; i++) {
    const [b, c] = [B[i], C[i]];
    if (b && c && isBrand(b, sources, notBrand) && !same(b.paint, c.paint)) controls.push({ rect: b.rect, cols: painted(c).map(hex) });
  }
  /** Every changed prop is a foreground now painting a color that a changed brand control containing the element paints too. */
  const followsControl = (/** @type {Rec} */ b, /** @type {Rec} */ c, /** @type {string[]} */ props) =>
    props.every((p) => FOREGROUND.has(p)) &&
    controls.some((k) => contains(k.rect, b.rect) && props.every((p) => (c.cols[p] ?? []).every((col) => col[3] < VISIBLE_ALPHA || k.cols.includes(hex(col)))));
  /** Boxes that gained the tenant logo as a background: text logos hide what is inside them. */
  const logoBoxes = B.flatMap((b, i) => (b && C[i] && logoGained(delta(b, /** @type {Rec} */ (C[i]))) ? [b.rect] : []));
  const insideLogo = (/** @type {Rec} */ b) => logoBoxes.some((rect) => contains(rect, b.rect));
  for (let i = 0; i < B.length; i++) {
    const [a, b, c, d] = [A[i], B[i], C[i], D[i]];
    if (!a || !b || !c || !d) {
      out.detached++;
      continue;
    }
    if (!same(a.paint, b.paint) || !same(a.rect, b.rect) || !same(a.font, b.font)) {
      out.unstable++;
      continue;
    }
    out.stable++;
    const changes = delta(b, c);
    const props = Object.keys(changes);
    // A text wordmark swap also makes its text and underline transparent (their own colors, not `color`);
    // its descendants inherit the transparent text fill, invisible anyway (they are hidden with opacity).
    const hidden = (/** @type {string} */ p) => HIDDEN_TEXT.has(p) && TRANSPARENT.test(changes[p][1]);
    if (props.length && (logoGained(changes) || (insideLogo(b) && props.every(hidden))) && props.every((p) => p === 'background-image' || hidden(p))) {
      out.logoSwap++;
      continue;
    }
    const changed = props.length > 0;
    if (changed) out.changed++;

    const other = isNotBrand(b, notBrand);
    if (other) out.notBrand++;
    const brand = isBrand(b, sources, notBrand);
    if (brand) {
      const kind = /** @type {string} */ (b.kind);
      out.brand.total++;
      const slot = (out.brand.byKind[kind] ??= [0, 0]);
      slot[0]++;
      if (changed) {
        out.brand.changed++;
        slot[1]++;
      } else {
        const colors = (chromaticCols(b).length ? chromaticCols(b) : painted(b)).map(hex);
        const why = b.inline ? 'inline style' : colors.some((h) => mapped.has(h)) ? 'color is in the map but not overridden' : 'color not in the map';
        out.brand.missed.push({ sel: b.sel, kind, colors: [...new Set(colors)], why, area: area(b) });
      }
    }

    const status = isStatus(b);
    const neutral = !status && !brand && !other && isGray(b);
    if (changed && !status && !neutral && b.kind === null && chromaticCols(b).length) out.otherChromaticChanged++;
    if (status) out.falseRecolors.statusCandidates++;
    if (neutral) out.falseRecolors.neutralCandidates++;
    const k = behind[i];
    // The recorded backdrop color when the probe has it; older snapshots fall back to the smallest sampled box behind.
    const backdropChanged = b.back !== undefined ? !same(b.back, c.back) : k >= 0 && C[k] && !same(B[k]?.paint['background-color'], C[k]?.paint['background-color']);
    const suspect = status || neutral || other;
    if (changed && suspect && invisibleChange(b, c, props)) {
      out.invisible++;
    } else if (changed && status && !offTheme(theme, b, c, props) && brandRingOnly(b, props)) {
      out.statusRing++;
    } else if (changed && (neutral || other) && backdropChanged && props.every((p) => FOREGROUND.has(p))) {
      out.contrastAdjusted++;
    } else if (changed && neutral && followsControl(b, c, props)) {
      out.followsControl++;
    } else if (changed && offTheme(theme, b, c, props)) {
      // A new chromatic color that is none of the theme's hues: a mis-derived shade (e.g. a hue offset applied twice).
      out.falseRecolors.offTheme++;
      const twin = out.falseRecolors.worst.find((x) => x.sel === b.sel && x.reason === 'off-theme');
      if (twin) twin.count++;
      else out.falseRecolors.worst.push({ sel: b.sel, reason: 'off-theme', role: 'none', area: area(b), count: 1, changes });
    } else if (changed && suspect) {
      if (status) out.falseRecolors.status++;
      else if (other) out.falseRecolors.notBrand++;
      else out.falseRecolors.neutral++;
      const role = attribute(theme, Object.keys(changes).flatMap((p) => c.cols[p] ?? [])) ?? 'unknown';
      out.falseRecolors.byRole[role] = (out.falseRecolors.byRole[role] ?? 0) + 1;
      const reason = status ? `status: ${b.status}` : other ? 'expected unchanged (expect.notBrand)' : 'neutral';
      const twin = out.falseRecolors.worst.find((x) => x.sel === b.sel && x.reason === reason && x.role === role);
      if (twin) twin.count++;
      else out.falseRecolors.worst.push({ sel: b.sel, reason, role, area: area(b), count: 1, changes });
    }

    const before = textContrast(b);
    const after = textContrast(c);
    // Visually hidden text (1px clip boxes, screen-reader headings) is not read by anyone's eyes.
    const seen = b.rect[2] > 2 && b.rect[3] > 2;
    if (seen && before !== null && after !== null && before >= LEGIBLE && after < LEGIBLE && after <= before / 2) {
      out.illegible.count++;
      if (out.illegible.examples.length < 10) {
        out.illegible.examples.push({ sel: b.sel, contrast: [Math.round(before * 10) / 10, Math.round(after * 10) / 10], color: [b.paint.color, c.paint.color], area: area(b) });
      }
    }

    const moved = !same(b.rect, c.rect) || !same(b.font, c.font);
    if (i === logoIndex) {
      out.logoBox = { before: b.rect, after: c.rect, sizeChanged: b.rect[2] !== c.rect[2] || b.rect[3] !== c.rect[3] };
    } else if (moved && (!same(b.rect, d.rect) || !same(b.font, d.font) || (C2 && (!same(c.rect, C2[i]?.rect) || !same(c.font, C2[i]?.font))))) {
      // Not undone by remove(), or not reproduced by a second apply: host animation, not the tool.
      out.layout.notReverted++;
    } else if (moved) {
      out.layout.diffs++;
      if (out.layout.examples.length < 10) out.layout.examples.push({ sel: b.sel, rect: [b.rect, c.rect], font: same(b.font, c.font) ? undefined : [b.font, c.font] });
    }

    if (!same(b.paint, d.paint)) {
      out.remove.mismatches++;
      if (out.remove.examples.length < 10) out.remove.examples.push({ sel: b.sel, changes: delta(b, d) });
    }
  }
  out.falseRecolors.worst.sort((x, y) => y.area - x.area).splice(12);
  out.brand.missed.sort((x, y) => y.area - x.area).splice(12);
  return out;
}

/** Distance from the top of the document, CSS px, within which a logo outside any header landmark still counts as the page header. */
export const HEADER_BAND = 200;

/**
 * Foreign logo swaps: elements painted with the tenant logo that are not the
 * host's own header logo. Judged independently of detect, from facts the
 * probe records per painted element: it must be one the logo rules matched
 * before apply (`intended`), sit in the page header (inside a header/banner
 * landmark, or within HEADER_BAND of the top), not in a footer, and not link
 * to another site (a logo that links away is that site's logo: a sponsor,
 * partner or social mark). Null when the run recorded no paint list.
 * @param {{ sel: string, intended: boolean, top: number, inHeader: boolean, inFooter: boolean, offSite: boolean, href: string | null }[] | undefined} painted
 */
export function foreignLogoSwaps(painted) {
  if (!painted) return null;
  const examples = [];
  for (const p of painted) {
    const why = [
      !p.intended && 'not matched by any logo rule before apply',
      p.inFooter && 'in a footer',
      !p.inHeader && p.top >= HEADER_BAND && `outside the header (top ${p.top}px)`,
      p.offSite && `links to another site (${p.href})`,
    ].filter(Boolean);
    if (why.length) examples.push({ sel: p.sel, why: why.join('; ') });
  }
  return { painted: painted.length, foreign: examples.length, examples: examples.slice(0, 10) };
}
