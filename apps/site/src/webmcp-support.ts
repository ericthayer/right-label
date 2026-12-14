/**
 * WebMCP, in the spec's place (`document.modelContext`) or the early Chrome
 * origin trial's (`navigator.modelContext`). Checked before loading any tool
 * code, so browsers without it download nothing extra.
 */
export function hasModelContext(): boolean {
  return 'modelContext' in document || 'modelContext' in navigator;
}
