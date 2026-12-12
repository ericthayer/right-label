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
      interactiveCount: 0,
      codeArea: 0,
      statusArea: 0,
      variantArea: 0,
    };
    entries.set(parsed.hex, entry);
  }
  return entry;
}

/** Notes where an element painted a colour: inside code or status UI, and on how many controls. */
function noteContext(entry: UsageEntry, sample: ElementSample, area: number, counted: Set<UsageEntry> | null): void {
  if (sample.context === 'code') entry.codeArea += area;
  else if (sample.context === 'status') entry.statusArea += area;
  if (counted && !counted.has(entry)) {
    counted.add(entry);
    entry.interactiveCount++;
  }
}

export function aggregateUsage(samples: readonly ElementSample[], page: PageColors): UsageStats {
  const entries = new Map<string, UsageEntry>();
  const onColor = new Map<string, Map<string, number>>();
  for (const sample of samples) {
    // A card or banner wrapped in a link is not a control: its fill is decoration, not an action colour.
    // Nor is a status button or a link in a code sample: their colours say what happened, not who made the page.
    const control = sample.interactive && sample.oversized !== true && sample.context === undefined;
    const counted = sample.interactive ? new Set<UsageEntry>() : null;
    const background = sample.backgroundArea > 0 ? entryFor(entries, sample.background) : null;
    if (background) {
      background.backgroundArea += sample.backgroundArea;
      if (control) background.interactiveBackgroundArea += sample.backgroundArea;
      if (control && sample.variant) background.variantArea += sample.backgroundArea;
      noteContext(background, sample, sample.backgroundArea, control ? counted : null);
    }
    if (sample.backgroundImage !== null && sample.backgroundArea > 0) {
      const stops = extractColors(sample.backgroundImage);
      for (const stop of stops) {
        const entry = entryFor(entries, stop.hex);
        if (!entry) continue;
        entry.backgroundArea += sample.backgroundArea / stops.length;
        if (control) entry.interactiveBackgroundArea += sample.backgroundArea / stops.length;
        if (control && sample.variant) entry.variantArea += sample.backgroundArea / stops.length;
        noteContext(entry, sample, sample.backgroundArea / stops.length, control ? counted : null);
      }
    }
    const text = sample.textArea > 0 ? entryFor(entries, sample.text) : null;
    if (text) {
      text.textArea += sample.textArea;
      const link = sample.interactive && sample.context === undefined;
      if (link) text.interactiveTextArea += sample.textArea;
      if (link && sample.variant) text.variantArea += sample.textArea;
      noteContext(text, sample, sample.textArea, link ? counted : null);
      const behind = sample.textBackground === null ? null : parseCssColor(sample.textBackground);
      if (behind) {
        const on = onColor.get(behind.hex) ?? new Map<string, number>();
        on.set(text.hex, (on.get(text.hex) ?? 0) + sample.textArea);
        onColor.set(behind.hex, on);
      }
    }
    const border = sample.borderArea > 0 ? entryFor(entries, sample.border) : null;
    if (border) {
      border.borderArea += sample.borderArea;
      noteContext(border, sample, sample.borderArea, null);
    }
  }
  return {
    entries,
    pageBackground: page.background === null ? null : parseCssColor(page.background),
    bodyText: page.text === null ? null : parseCssColor(page.text),
    onColor,
  };
}

/** True when most of a colour's painted area sits inside code samples or status UI. */
export function isContextual(entry: UsageEntry): boolean {
  return entry.codeArea + entry.statusArea > 0.5 * entryArea(entry);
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
