/** Internal data shapes shared by the detection stages. Plain data, no DOM. */
import type { Oklch } from '@right-label/core';

export interface Declaration {
  readonly property: string;
  readonly value: string;
}

/** One style rule, flattened out of whatever grouping rules contained it. */
export interface RuleRecord {
  readonly selector: string;
  readonly declarations: readonly Declaration[];
  /** True when the rule sits in a `@media`/`@supports` block that does not apply now. */
  readonly inactive?: boolean;
}

export interface ParsedColor {
  readonly color: Oklch;
  /** Canonical hex from core `toHex`. */
  readonly hex: string;
}

/** A custom property declaration, before its value is known to be a colour. */
export interface RawVariable {
  readonly name: string;
  readonly scope: string;
  readonly value: string;
  readonly inactive: boolean;
}

/** A custom property whose value resolves to a colour. */
export interface DiscoveredVariable extends ParsedColor {
  readonly name: string;
  readonly scope: string;
  /** Value as authored. */
  readonly value: string;
  /** True when the value points at other variables (`var(--x)`); never re-declared. */
  readonly alias: boolean;
  /** True when this declaration supplies the value the document root currently computes. */
  readonly active: boolean;
  /** True when declared on a document-wide scope such as `:root`. */
  readonly baseScope: boolean;
  readonly inactive: boolean;
}

/** A hard-coded colour found in colour declarations. */
export interface LiteralUse extends ParsedColor {
  readonly count: number;
  /** True when every use sits in a selector that reads as a status colour (error, success, ...). */
  readonly semanticOnly: boolean;
}

/** A rule that paints a background and sets the text colour on it. */
export interface RulePairing {
  readonly background: string;
  readonly foreground: string;
}

/** What one rendered element contributes to colour usage. Colours are raw CSS strings. */
export interface ElementSample {
  readonly background: string | null;
  /** Computed `background-image`, when it is a gradient. */
  readonly backgroundImage: string | null;
  readonly backgroundArea: number;
  readonly text: string | null;
  readonly textArea: number;
  /** Nearest painted background behind the text (own or inherited from an ancestor). */
  readonly textBackground: string | null;
  readonly border: string | null;
  readonly borderArea: number;
  readonly interactive: boolean;
  /** True when the box is too large to be a control (a card or banner wrapped in a link). */
  readonly oversized?: boolean;
  /** Set inside code samples (syntax highlighting) and status UI (alerts, error text, danger buttons). */
  readonly context?: SampleContext;
  /** Set on controls inside a severity or palette variant that is not a brand role (`p-button-help`). */
  readonly variant?: boolean;
}

export type SampleContext = 'code' | 'status';

export interface UsageEntry extends ParsedColor {
  backgroundArea: number;
  textArea: number;
  borderArea: number;
  interactiveBackgroundArea: number;
  interactiveTextArea: number;
  /** Interactive elements painting this colour as background or text. */
  interactiveCount: number;
  /** Area painted inside code samples and inside status UI. */
  codeArea: number;
  statusArea: number;
  /** Area painted on controls (background and text) that sit in a severity or palette variant. */
  variantArea: number;
}

export interface UsageStats {
  readonly entries: ReadonlyMap<string, UsageEntry>;
  /** Page background, when known. */
  readonly pageBackground: ParsedColor | null;
  /** Computed text colour of the body. */
  readonly bodyText: ParsedColor | null;
  /** Background hex to (text hex to area): what the host writes on each colour. */
  readonly onColor: ReadonlyMap<string, ReadonlyMap<string, number>>;
}
