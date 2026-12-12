/**
 * HSL colours split over sibling variables: Bulma's `--bulma-primary-h`,
 * `-s` and `-l`, consumed as `hsl(var(--x-h), var(--x-s), calc(var(--x-l) + …))`.
 * No single variable holds the colour, so the siblings are found together,
 * given a role like any variable, and bound as three channel bindings that
 * core re-declares as one recoloured colour. Every derived shade (hover
 * lightness offsets, light and dark variants built from the same hue and
 * saturation) then recomputes in the browser. Pure.
 */
import { channelOfName, groupSplitChannels, toHex, type ChannelGroup, type VariableBinding } from '@right-label/core';
import type { ParsedColor, RawVariable } from './model.js';

/** A colour split over sibling channel variables in one scope. */
export interface SplitColor extends ChannelGroup<RawVariable>, ParsedColor {}

/** Every complete split HSL colour declared in a rule that applies now. */
export function discoverSplitColors(raw: readonly RawVariable[]): SplitColor[] {
  const active = raw.filter((variable) => !variable.inactive);
  return groupSplitChannels(active, (variable) => channelOfName(variable.name)).map((group) => ({ ...group, hex: toHex(group.color) }));
}

/** The three channel bindings of a split colour, as authored. */
export function splitBindings(split: SplitColor): VariableBinding[] {
  return (['h', 's', 'l'] as const).map((channel) => {
    const { name, value } = split.parts[channel];
    return { name, scope: split.scope, value, channel };
  });
}
