import type { ThemeSpec } from '@right-label/core';

export function serializeTheme(spec: ThemeSpec): string {
  return `${JSON.stringify(spec, null, 2)}\n`;
}

/** Downloads the spec as a JSON file through a temporary object URL. */
export function downloadTheme(spec: ThemeSpec, doc: Document = document, filename = 'theme.json'): void {
  const url = URL.createObjectURL(new Blob([serializeTheme(spec)], { type: 'application/json' }));
  const link = doc.createElement('a');
  link.href = url;
  link.download = filename;
  link.hidden = true;
  doc.body.append(link);
  link.click();
  link.remove();
  // Revoke after the click has been dispatched and the download started.
  setTimeout((): void => {
    URL.revokeObjectURL(url);
  }, 0);
}
