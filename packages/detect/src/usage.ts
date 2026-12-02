/** Aggregates element samples into per-colour usage. Pure. */
import { extractColors, parseCssColor } from './color-values.js';
import type { ElementSample, UsageEntry, UsageStats } from './model.js';

export interface PageColors {
  /** Computed background of the page (`html`/`body`), raw CSS, when painted. */
  readonly background: string | null;
  /** Computed text colour of the body, raw CSS. */
  readonly text: string | null;
}

function entryFor(entries: Map<string, UsageEntry>, css: string | null): UsageEntry | null {
  if (css === null) return null;
  const parsed = parseCssColor(css);
  if (!parsed) return null;
  let entry = entries.get(parsed.hex);
  if (!entry) {
    entry = {
      ...parsed,
      backgroundArea: 0,
      textArea: 0,
      borderArea: 0,
      interactiveBackgroundArea: 0,
      interactiveTextArea: 0,
    };
    entries.set(parsed.hex, entry);
  }
  return entry;
}

export function aggregateUsage(samples: readonly ElementSample[], page: PageColors): UsageStats {
  const entries = new Map<string, UsageEntry>();
  const onColor = new Map<string, Map<string, number>>();
  for (const sample of samples) {
    const background = sample.backgroundArea > 0 ? entryFor(entries, sample.background) : null;
    if (background) {
      background.backgroundArea += sample.backgroundArea;
      if (sample.interactive) background.interactiveBackgroundArea += sample.backgroundArea;
    }
    if (sample.backgroundImage !== null && sample.backgroundArea > 0) {
      const stops = extractColors(sample.backgroundImage);
      for (const stop of stops) {
        const entry = entryFor(entries, stop.hex);
        if (!entry) continue;
        entry.backgroundArea += sample.backgroundArea / stops.length;
        if (sample.interactive) entry.interactiveBackgroundArea += sample.backgroundArea / stops.length;
      }
    }
    const text = sample.textArea > 0 ? entryFor(entries, sample.text) : null;
    if (text) {
      text.textArea += sample.textArea;
      if (sample.interactive) text.interactiveTextArea += sample.textArea;
      const behind = sample.textBackground === null ? null : parseCssColor(sample.textBackground);
      if (behind) {
        const on = onColor.get(behind.hex) ?? new Map<string, number>();
        on.set(text.hex, (on.get(text.hex) ?? 0) + sample.textArea);
        onColor.set(behind.hex, on);
      }
    }
    const border = sample.borderArea > 0 ? entryFor(entries, sample.border) : null;
    if (border) border.borderArea += sample.borderArea;
  }
  return {
    entries,
    pageBackground: page.background === null ? null : (parseCssColor(page.background)?.hex ?? null),
    bodyText: page.text === null ? null : (parseCssColor(page.text)?.hex ?? null),
    onColor,
  };
}

/** Total painted area an entry accounts for. */
export function entryArea(entry: UsageEntry): number {
  return entry.backgroundArea + entry.textArea + entry.borderArea;
}

/** Usage with interactive elements counted extra: what a visitor reads as "the brand colour". */
export function brandWeight(entry: UsageEntry): number {
  return (
    entry.backgroundArea +
    2 * entry.interactiveBackgroundArea +
    entry.textArea +
    entry.interactiveTextArea +
    0.5 * entry.borderArea
  );
}
