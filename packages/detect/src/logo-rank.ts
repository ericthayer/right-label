/** Scores logo candidates from plain features. Pure. */
import type { LogoSlot, LogoSlotKind, LogoTechnique } from '@right-label/core';

export interface LogoFeatures {
  readonly technique: LogoTechnique;
  /** Verified to match this element and nothing else when the features were read. */
  readonly selector: string;
  readonly width: number;
  readonly height: number;
  /** Distance from the top of the document, CSS pixels. Null when unknown (no layout). */
  readonly top: number | null;
  /** Inside `header`, `nav` or `[role=banner]`. */
  readonly inBanner: boolean;
  /** Inside `header` or `[role=banner]`: the page header proper, wherever it sits. */
  readonly inHeader: boolean;
  /** The first image or SVG of its banner: where logos conventionally sit. */
  readonly firstInBanner: boolean;
  readonly inFooter: boolean;
  /** Inside a link to the site root. */
  readonly inHomeLink: boolean;
  /** Inside a link to another site: a sponsor, partner or social mark, never the host's logo. */
  readonly linksOffSite: boolean;
  /** In a carousel or a row or grid of alike images: a logo wall of other companies' marks. */
  readonly inLogoWall?: boolean;
  /** "logo"/"brand" in the element's own class or id. */
  readonly ownLogoName: boolean;
  /** "logo"/"brand" in the class or id of a near ancestor. */
  readonly ancestorLogoName: boolean;
  /** `alt`, `aria-label` or `title` mentions "logo". */
  readonly labelSaysLogo: boolean;
  /** The label names the site. */
  readonly labelSaysSite: boolean;
  /** Image URL mentions "logo" or "brand". */
  readonly sourceSaysLogo: boolean;
  /** Inside a `button`: almost always an icon. */
  readonly inButton: boolean;
  /** Document order among candidates, 0 first. */
  readonly order: number;
}

/** Candidates scoring below this are dropped. */
export const LOGO_THRESHOLD = 45;

export function scoreLogo(f: LogoFeatures): number {
  let score = 0;
  if (f.inBanner) score += 30;
  if (f.firstInBanner) score += 15;
  if (f.inHomeLink) score += 35;
  if (f.ownLogoName) score += 45;
  else if (f.ancestorLogoName) score += 22;
  if (f.labelSaysLogo) score += 30;
  if (f.labelSaysSite) score += 20;
  if (f.sourceSaysLogo) score += 15;
  if (f.inButton) score -= 30;
  if (f.top !== null && f.top < 200) score += 10;
  const measured = f.width > 0 && f.height > 0;
  // Unmeasured (hidden variant, or no layout engine): size says nothing either way.
  if (measured && (f.width < 16 || f.height < 12)) score -= 40;
  else if (measured && (f.width > 640 || f.height > 240)) score -= 30;
  else if (measured && f.technique === 'inline-svg' && f.width <= 24 && f.height <= 24) score -= 15;
  return score;
}

/** Distance from the top of the document, CSS pixels, that still counts as the page header. */
export const HEADER_BAND = 200;

/**
 * Header when it sits in the page header: inside `header`/`[role=banner]`, or
 * near the top. A `nav` alone only counts when it cannot be measured: a nav
 * far down the page is a sidebar or table of contents.
 */
export function logoKind(f: LogoFeatures): LogoSlotKind {
  if (f.inFooter) return 'other';
  if (f.top === null) return f.inBanner ? 'header' : 'other';
  return f.inHeader || f.top < HEADER_BAND ? 'header' : 'other';
}

/**
 * Page logos, best first. Ties keep document order. Marks linking to another
 * site and marks in a logo wall or carousel are dropped. Each slot records `matches: 1`: its selector was verified
 * to match its element alone, and the runtime refuses to paint more.
 */
export function rankLogos(candidates: readonly LogoFeatures[]): LogoSlot[] {
  const seen = new Set<string>();
  return candidates
    .filter((features) => !features.linksOffSite && features.inLogoWall !== true)
    .map((features) => ({ features, score: scoreLogo(features) }))
    .filter((entry) => entry.score >= LOGO_THRESHOLD)
    .sort((a, b) => b.score - a.score || a.features.order - b.features.order)
    .filter((entry) => !seen.has(entry.features.selector) && Boolean(seen.add(entry.features.selector)))
    .map(({ features }) => ({
      kind: logoKind(features),
      selector: features.selector,
      technique: features.technique,
      width: Math.round(features.width),
      height: Math.round(features.height),
      matches: 1,
    }));
}

/** Names the site goes by, lowercased: from the title, site-name metadata and the hostname. */
export function siteNames(title: string, metaNames: readonly string[], hostname: string): string[] {
  const names = new Set<string>();
  const add = (raw: string): void => {
    const name = raw.trim().toLowerCase();
    if (name.length >= 3 && name.length <= 40) names.add(name);
  };
  metaNames.forEach(add);
  const parts = title.split(/\s+[|–—·:-]\s+/);
  if (parts.length > 1) {
    add(parts[0] ?? '');
    add(parts[parts.length - 1] ?? '');
  } else {
    add(title);
  }
  const labels = hostname.replace(/^www\./, '').split('.');
  if (labels.length >= 2) add(labels[labels.length - 2] ?? '');
  return [...names];
}

export function labelMentionsSite(label: string, names: readonly string[]): boolean {
  const text = label.trim().toLowerCase();
  return text !== '' && names.some((name) => text === name || text.includes(name));
}

/**
 * Size assumed for an icon link without a usable `sizes` (absent, or `any`
 * for a scalable icon): 32, a 16px tab icon at 2x and the size hosts most
 * often ship. Touch icons default to 180, the size iOS asks for.
 */
export const DEFAULT_ICON_SIZE = 32;
export const DEFAULT_TOUCH_ICON_SIZE = 180;

/** Parses a favicon `sizes` attribute (`32x32`, first entry wins). `fallback` square when absent, `any` or zero. */
export function parseIconSize(sizes: string | null, fallback: number = DEFAULT_ICON_SIZE): { width: number; height: number } {
  const m = /(\d+)x(\d+)/i.exec(sizes ?? '');
  const width = Number(m?.[1] ?? 0);
  const height = Number(m?.[2] ?? 0);
  return width > 0 && height > 0 ? { width, height } : { width: fallback, height: fallback };
}
