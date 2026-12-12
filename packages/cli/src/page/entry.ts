/**
 * Entry of the bundle the CLI injects into the page as `globalThis.RightLabelCli`.
 * Built by scripts/build-page.mjs with detect and core inlined.
 *
 * The page gets no way to fetch anything. Stylesheets it cannot read arrive as
 * texts the CLI already fetched; any it asks for that are not there yet are
 * reported back as `missing`, so the CLI can fetch them and run again.
 */
import { detectWithReport } from '@right-label/detect';
import type { PageProbe, ProbeRequest, ScanReport, StylesheetTexts, WithMissing } from '../types.js';
import { probePage, type FetchText } from './probe.js';

function reader(texts: StylesheetTexts, missing: Set<string>): FetchText {
  return async (href: string): Promise<string> => {
    const text = Object.hasOwn(texts, href) ? texts[href] : undefined;
    if (typeof text === 'string') return text;
    if (text === undefined) missing.add(href);
    throw new Error('stylesheet not available');
  };
}

export async function scan(texts: StylesheetTexts): Promise<WithMissing<ScanReport>> {
  const missing = new Set<string>();
  const result = await detectWithReport(document, { fetchStylesheet: reader(texts, missing) });
  return { result, missing: [...missing] };
}

export async function probe(request: ProbeRequest, texts: StylesheetTexts): Promise<WithMissing<PageProbe>> {
  const missing = new Set<string>();
  const result = await probePage(document, request, reader(texts, missing));
  return { result, missing: [...missing] };
}
