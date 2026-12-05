/** Builders for plain-data tests. Not exported from the package. */
import { parseVariableColor } from './color-values.js';
import type { ElementSample, RuleRecord } from './model.js';

/** `rule(':root', { '--primary': '#00f' })` */
export function rule(selector: string, declarations: Readonly<Record<string, string>>, inactive = false): RuleRecord {
  const list = Object.entries(declarations).map(([property, value]) => ({ property, value }));
  return inactive ? { selector, declarations: list, inactive } : { selector, declarations: list };
}

export function sample(partial: Partial<ElementSample>): ElementSample {
  return {
    background: null,
    backgroundImage: null,
    backgroundArea: 0,
    text: null,
    textArea: 0,
    textBackground: null,
    border: null,
    borderArea: 0,
    interactive: false,
    ...partial,
  };
}

export function hexOf(value: string): string {
  const parsed = parseVariableColor(value);
  if (!parsed) throw new Error(`not a colour: ${value}`);
  return parsed.hex;
}
