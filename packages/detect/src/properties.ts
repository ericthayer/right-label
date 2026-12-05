/** Which declarations can carry a colour the emitter is allowed to write. Pure. */
import { COLOR_PROPERTIES } from '@right-label/core';

/**
 * Shorthands that set a property in `COLOR_PROPERTIES`. Browsers expand these
 * in the CSSOM; fetched stylesheet text and lighter DOMs keep them as authored.
 */
const SHORTHANDS: readonly string[] = [
  'background',
  'border',
  'border-top',
  'border-right',
  'border-bottom',
  'border-left',
  'border-block',
  'border-inline',
  'border-block-start',
  'border-block-end',
  'border-inline-start',
  'border-inline-end',
  'column-rule',
  'outline',
  'text-decoration',
];

const COLOR_BEARING: ReadonlySet<string> = new Set<string>([...COLOR_PROPERTIES, ...SHORTHANDS]);

export function isColorBearingProperty(property: string): boolean {
  return COLOR_BEARING.has(property);
}

export function isCustomProperty(property: string): boolean {
  return property.startsWith('--');
}

/** True for declarations worth keeping: custom properties and colour-bearing properties. */
export function isRelevantProperty(property: string): boolean {
  return isCustomProperty(property) || isColorBearingProperty(property);
}

export function isBackgroundProperty(property: string): boolean {
  return property === 'background-color' || property === 'background';
}
