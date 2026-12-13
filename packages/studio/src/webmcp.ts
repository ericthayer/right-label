/**
 * `@right-label/studio/webmcp`: exposes the theme editor to AI agents through
 * WebMCP where the browser supports it. A separate entry so pages that never
 * register tools never load it. See docs/webmcp.md.
 */
export { COLORS_SCHEMA, NAME_SCHEMA, parseEdits, withEdits, type ColorEdits, type ParsedEdits } from './agent-input.js';
export {
  getModelContext,
  inputRecord,
  registerTools,
  type JsonSchema,
  type ModelContextLike,
  type ToolAnnotations,
  type ToolRegistration,
  type WebMcpTool,
} from './model-context.js';
export { registerStudioTools, studioSnapshot, studioTools, type StudioSnapshot } from './studio-tools.js';
