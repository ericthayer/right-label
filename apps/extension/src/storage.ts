import { isThemeSpec, type ThemeSpec } from '@right-label/core';

/**
 * Typed access to `chrome.storage.local`, keyed by page origin
 * (`https://app.example.com`). Nothing is cached in memory, so the same
 * functions are safe in the ephemeral service worker and the side panel.
 */

const SPEC_PREFIX = 'spec:';
const ENABLED_PREFIX = 'enabled:';

function specKey(origin: string): string {
  return `${SPEC_PREFIX}${origin}`;
}

function enabledKey(origin: string): string {
  return `${ENABLED_PREFIX}${origin}`;
}

export async function saveTheme(origin: string, spec: ThemeSpec): Promise<void> {
  await chrome.storage.local.set({ [specKey(origin)]: spec });
}

/** Returns the saved spec, or null. Data that fails validation is deleted. */
export async function loadTheme(origin: string): Promise<ThemeSpec | null> {
  const key = specKey(origin);
  const items: Record<string, unknown> = await chrome.storage.local.get(key);
  const value = items[key];
  if (value === undefined) return null;
  if (isThemeSpec(value)) return value;
  await chrome.storage.local.remove(key);
  return null;
}

/** Deletes the saved spec and its enabled flag. */
export async function deleteTheme(origin: string): Promise<void> {
  await chrome.storage.local.remove([specKey(origin), enabledKey(origin)]);
}

export async function setEnabled(origin: string, enabled: boolean): Promise<void> {
  await chrome.storage.local.set({ [enabledKey(origin)]: enabled });
}

/** Defaults to false; anything other than a stored `true` counts as disabled. */
export async function isEnabled(origin: string): Promise<boolean> {
  const key = enabledKey(origin);
  const items: Record<string, unknown> = await chrome.storage.local.get(key);
  return items[key] === true;
}

/** The spec to auto-apply on this origin: saved, valid and enabled; else null. */
export async function loadEnabledTheme(origin: string): Promise<ThemeSpec | null> {
  if (!(await isEnabled(origin))) return null;
  return loadTheme(origin);
}
