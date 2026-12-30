/**
 * A thin, feature-detected adapter over WebMCP (`document.modelContext`), the
 * draft browser API that lets an AI agent call a page's tools. Everything here
 * is a no-op where the API is absent, so callers never branch on support.
 *
 * Spec: https://webmachinelearning.github.io/webmcp/ (Community Group draft).
 * Chrome shipped it behind an origin trial as `navigator.modelContext` before the
 * spec moved it to `document.modelContext`; both are detected.
 */

/** A JSON Schema object, as WebMCP takes for `inputSchema`. */
export type JsonSchema = Readonly<Record<string, unknown>>;

export interface ToolAnnotations {
  /** What calling the tool does. `consequential` asks the agent to check with the user first. */
  readonly effectHint?: 'none' | 'modifies' | 'consequential';
  /** `untrusted`: the result carries text the page's author does not vouch for; agents treat it as data. */
  readonly outputTrustHint?: 'trusted' | 'untrusted';
  /** `effectHint: 'none'` as earlier drafts and shipped builds spell it. The three below are sent beside the current names. */
  readonly readOnlyHint?: boolean;
  /** Earlier spelling of `outputTrustHint: 'untrusted'`. */
  readonly untrustedContentHint?: boolean;
  /** Earlier spelling of `effectHint: 'consequential'`. */
  readonly consequentialHint?: boolean;
}

/** One tool. `execute` gets the agent's input as untrusted `unknown`. */
export interface WebMcpTool {
  readonly name: string;
  readonly title?: string;
  readonly description: string;
  readonly inputSchema: JsonSchema;
  readonly annotations?: ToolAnnotations;
  /** Resolves to a JSON-serializable value; the browser stringifies it for the agent. */
  readonly execute: (input: unknown, options: { readonly signal?: AbortSignal }) => Promise<unknown>;
}

/** The part of the browser's ModelContext this module calls. */
export interface ModelContextLike {
  registerTool(tool: WebMcpTool, options?: { readonly signal?: AbortSignal }): Promise<void> | void;
  /** Early Chrome builds only; the spec unregisters through the abort signal. */
  unregisterTool?(name: string): void;
}

export interface ToolRegistration {
  /** True when the browser exposes WebMCP and every tool registered. */
  readonly supported: boolean;
  /** Names that registered. */
  readonly names: readonly string[];
  /** Unregisters every tool. Safe to call more than once. */
  dispose(): void;
}

function isModelContext(value: unknown): value is ModelContextLike {
  return typeof value === 'object' && value !== null && typeof Reflect.get(value, 'registerTool') === 'function';
}

/** The document's ModelContext, or null where the browser has no WebMCP. */
export function getModelContext(doc: Document = document): ModelContextLike | null {
  const fromDocument: unknown = Reflect.get(doc, 'modelContext');
  if (isModelContext(fromDocument)) return fromDocument;
  const nav = doc.defaultView?.navigator;
  const fromNavigator: unknown = nav === undefined ? undefined : Reflect.get(nav, 'modelContext');
  return isModelContext(fromNavigator) ? fromNavigator : null;
}

/** Plain object input, or `{}` for anything else; tools validate fields themselves. */
export function inputRecord(input: unknown): Readonly<Record<string, unknown>> {
  if (typeof input === 'string') {
    // Chrome before 155 passed JSON text.
    try {
      return inputRecord(JSON.parse(input));
    } catch {
      return {};
    }
  }
  return typeof input === 'object' && input !== null && !Array.isArray(input) ? (input as Record<string, unknown>) : {};
}

const NONE: ToolRegistration = { supported: false, names: [], dispose: (): void => undefined };

/**
 * Registers `tools` on the page's ModelContext. Resolves once every tool is
 * registered (or failed: a failed tool is left out of `names`, never thrown).
 */
export async function registerTools(
  tools: readonly WebMcpTool[],
  options: { readonly doc?: Document; readonly signal?: AbortSignal } = {},
): Promise<ToolRegistration> {
  const context = getModelContext(options.doc);
  if (context === null || options.signal?.aborted === true) return NONE;
  const controller = new AbortController();
  const names: string[] = [];
  const results = await Promise.allSettled(
    tools.map(async (tool) => {
      await context.registerTool(tool, { signal: controller.signal });
      names.push(tool.name);
    }),
  );
  let disposed = false;
  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    controller.abort();
    for (const name of names) {
      try {
        context.unregisterTool?.(name);
      } catch {
        // Already gone: the abort signal unregistered it.
      }
    }
  };
  options.signal?.addEventListener('abort', dispose, { once: true });
  return { supported: results.every((result) => result.status === 'fulfilled'), names, dispose };
}
