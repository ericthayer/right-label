/**
 * Entry of the bundle the CLI injects into the page as `globalThis.RightLabelCli`.
 * Built by scripts/build-page.mjs with detect and core inlined.
 */
import { detectWithReport } from '@right-label/detect';
import { FETCH_BRIDGE, type PageProbe, type ProbeRequest, type ScanReport } from '../types.js';
import { probePage, type FetchText } from './probe.js';

function fetcher(enabled: boolean): FetchText | undefined {
  const bridge: unknown = Reflect.get(globalThis, FETCH_BRIDGE);
  if (!enabled || typeof bridge !== 'function') return undefined;
  return async (href: string): Promise<string> => String(await Reflect.apply(bridge, undefined, [href]));
}

export async function scan(useFetcher: boolean): Promise<ScanReport> {
  const fetchStylesheet = fetcher(useFetcher);
  return detectWithReport(document, fetchStylesheet ? { fetchStylesheet } : {});
}

export function probe(request: ProbeRequest, useFetcher: boolean): Promise<PageProbe> {
  return probePage(document, request, fetcher(useFetcher));
}
