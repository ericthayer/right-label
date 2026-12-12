/** The pure half of detection: rule records and element samples in, role bindings out. */
import type { ColorRole, RoleBinding } from '@right-label/core';
import { buildRoleBindings, computeCoverage, type BindingInput, type BindingStats } from './bindings.js';
import type { ElementSample, RuleRecord } from './model.js';
import { selectRoleSources } from './roles.js';
import { discoverSplitColors } from './channels.js';
import { aggregateUsage, type PageColors } from './usage.js';
import { collectRawVariables, discoverLiterals, resolveVariables, VariableResolver } from './variables.js';

export interface AnalysisInput {
  readonly rules: readonly RuleRecord[];
  readonly samples: readonly ElementSample[];
  readonly page: PageColors;
  /** Reads the values the document root currently computes for the named custom properties. */
  readonly readActiveValues?: (names: readonly string[]) => ReadonlyMap<string, string>;
}

export interface Analysis {
  readonly roles: Partial<Record<ColorRole, RoleBinding>>;
  readonly coverage: number;
  /** Custom properties whose value is a colour. */
  readonly colorVariables: number;
  /** What binding left out: off-hue named variables, capped bindings. */
  readonly binding: BindingStats;
}

export function analyze(input: AnalysisInput): Analysis {
  const raw = collectRawVariables(input.rules);
  const resolver = new VariableResolver(raw);
  const active = input.readActiveValues?.([...new Set(raw.map((variable) => variable.name))]);
  const variables = resolveVariables(raw, resolver, active);
  const { literals, pairings } = discoverLiterals(input.rules, resolver);
  const usage = aggregateUsage(input.samples, input.page);
  const sources = selectRoleSources({ variables, literals, usage });
  const splitColors = discoverSplitColors(raw);
  const bindingInput: BindingInput = { sources, variables, literals, pairings, usage, splitColors, rules: input.rules };
  const { roles, stats } = buildRoleBindings(bindingInput);
  return { roles, coverage: computeCoverage(roles, bindingInput), colorVariables: variables.length, binding: stats };
}
