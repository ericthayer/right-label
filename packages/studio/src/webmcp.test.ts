import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RightLabelStudioElement } from './element.js';
import { mount, SPEC, TOKEN_MAP } from './test-helpers.js';
import { getModelContext, registerStudioTools, type ModelContextLike, type WebMcpTool } from './webmcp.js';

/** A stand-in for the browser's ModelContext, per the spec: unregister by abort signal. */
class FakeContext implements ModelContextLike {
  readonly tools = new Map<string, WebMcpTool>();
  registerTool(tool: WebMcpTool, options?: { readonly signal?: AbortSignal }): Promise<void> {
    if (this.tools.has(tool.name)) return Promise.reject(new DOMException('duplicate', 'InvalidStateError'));
    this.tools.set(tool.name, tool);
    options?.signal?.addEventListener('abort', () => this.tools.delete(tool.name));
    return Promise.resolve();
  }
  call(name: string, input: unknown = {}, options: { readonly signal?: AbortSignal } = {}): Promise<unknown> {
    const tool = this.tools.get(name);
    if (tool === undefined) throw new Error(`no tool ${name}`);
    return tool.execute(input, options);
  }
}

function install(target: object, context: ModelContextLike | undefined): void {
  Object.defineProperty(target, 'modelContext', { value: context, configurable: true });
}

function setup(): { studio: RightLabelStudioElement; context: FakeContext } {
  const context = new FakeContext();
  install(document, context);
  const studio = mount();
  studio.tokenMap = TOKEN_MAP;
  studio.spec = SPEC;
  return { studio, context };
}

function nextFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

afterEach(() => {
  Reflect.deleteProperty(document, 'modelContext');
  Reflect.deleteProperty(navigator, 'modelContext');
  document.body.replaceChildren();
});

describe('WebMCP support detection', () => {
  it('registers nothing and reports unsupported without the API', async () => {
    const studio = mount();
    const registration = await registerStudioTools(studio);
    expect(registration.supported).toBe(false);
    expect(registration.names).toEqual([]);
    expect(() => registration.dispose()).not.toThrow();
  });

  it('falls back to navigator.modelContext (early Chrome origin trial)', () => {
    const context = new FakeContext();
    install(navigator, context);
    expect(getModelContext(document)).toBe(context);
  });
});

describe('studio tools', () => {
  it('registers four tools, marking read-only and consequential ones', async () => {
    const { studio, context } = setup();
    const registration = await registerStudioTools(studio);
    expect(registration.supported).toBe(true);
    expect([...context.tools.keys()]).toEqual(['studio_get_theme', 'studio_set_colors', 'studio_reset_theme', 'studio_save_theme']);
    expect(context.tools.get('studio_get_theme')?.annotations?.readOnlyHint).toBe(true);
    expect(context.tools.get('studio_save_theme')?.annotations).toEqual({ effectHint: 'consequential', consequentialHint: true });
    // Every tool that returns the theme says its text is not to be trusted.
    for (const name of ['studio_get_theme', 'studio_set_colors', 'studio_reset_theme']) {
      expect(context.tools.get(name)?.annotations).toMatchObject({ outputTrustHint: 'untrusted', untrustedContentHint: true });
    }
    for (const tool of context.tools.values()) expect(tool.description.length).toBeGreaterThan(20);
  });

  it('reads the theme with what the host uses today', async () => {
    const { studio, context } = setup();
    await registerStudioTools(studio);
    const theme = (await context.call('studio_get_theme')) as Record<string, unknown>;
    expect(theme).toMatchObject({
      name: 'Brand',
      colors: { primary: '#1f3a5f' },
      coveragePercent: 86,
      host: { primary: { color: '#2563eb', detectedAs: '--primary' } },
    });
    expect(JSON.parse(JSON.stringify(theme))).toEqual(theme);
  });

  it('edits like a person: fires theme-change, keeps the Reset point', async () => {
    const { studio, context } = setup();
    await registerStudioTools(studio);
    const changes: unknown[] = [];
    studio.addEventListener('theme-change', (event) => changes.push((event as CustomEvent).detail));
    const result = await context.call('studio_set_colors', { colors: { accent: 'rebeccapurple', primary: null }, name: 'Kestrel' });
    expect(result).toMatchObject({ ok: true, theme: { name: 'Kestrel', colors: { accent: '#663399' } } });
    expect(studio.spec.colors).toEqual({ accent: '#663399' });
    await nextFrame();
    expect(changes).toHaveLength(1);
    await context.call('studio_reset_theme');
    expect(studio.spec).toEqual(SPEC);
  });

  it('rejects unknown roles and unreadable colors without applying anything', async () => {
    const { studio, context } = setup();
    await registerStudioTools(studio);
    const result = (await context.call('studio_set_colors', { colors: { primary: '#123456', brand: '#fff', text: 'var(--x)' } })) as {
      ok: boolean;
      errors: string[];
    };
    expect(result.ok).toBe(false);
    expect(result.errors).toHaveLength(2);
    expect(studio.spec).toEqual(SPEC);
  });

  it('accepts JSON text input (Chrome before 155)', async () => {
    const { studio, context } = setup();
    await registerStudioTools(studio);
    await context.call('studio_set_colors', JSON.stringify({ colors: { secondary: '#ff0000' } }));
    expect(studio.spec.colors.secondary).toBe('#ff0000');
  });

  it('saves only when the person presses Save theme', async () => {
    const { studio, context } = setup();
    await registerStudioTools(studio);
    const saves: unknown[] = [];
    studio.addEventListener('theme-save', (event) => {
      saves.push((event as CustomEvent).detail);
      studio.status = 'Theme saved.';
    });
    const result = context.call('studio_save_theme');
    await nextFrame();
    expect(saves).toEqual([]);
    expect(studio.status).toBe('An AI assistant asks to save this theme. Press Save theme to confirm.');
    studio.shadowRoot?.querySelector<HTMLButtonElement>('[data-ref="save"]')?.click();
    expect(await result).toEqual({ ok: true, status: 'Theme saved.' });
    expect(saves).toEqual([{ spec: SPEC }]);
  });

  it('saves nothing, and clears its request, when the agent cancels or the person does not answer', async () => {
    const { studio, context } = setup();
    await registerStudioTools(studio);
    const onSave = vi.fn();
    studio.addEventListener('theme-save', onSave);
    const controller = new AbortController();
    const canceled = context.call('studio_save_theme', {}, { signal: controller.signal });
    controller.abort();
    expect(await canceled).toMatchObject({ ok: false });
    expect(studio.status).toBe('');
    vi.useFakeTimers();
    try {
      const ignored = context.call('studio_save_theme');
      await vi.advanceTimersByTimeAsync(61_000);
      expect(await ignored).toMatchObject({ ok: false });
    } finally {
      vi.useRealTimers();
    }
    expect(studio.status).toBe('');
    expect(onSave).not.toHaveBeenCalled();
  });

  it('unregisters on dispose and on abort', async () => {
    const { studio, context } = setup();
    const first = await registerStudioTools(studio);
    first.dispose();
    expect(context.tools.size).toBe(0);
    const controller = new AbortController();
    await registerStudioTools(studio, { signal: controller.signal });
    expect(context.tools.size).toBe(4);
    controller.abort();
    expect(context.tools.size).toBe(0);
  });

  it('summarizes a data-URL logo instead of returning it', async () => {
    const { studio, context } = setup();
    studio.spec = { ...SPEC, logos: { header: { src: `data:image/png;base64,${'A'.repeat(4096)}`, alt: 'Brand' } } };
    await registerStudioTools(studio);
    const theme = (await context.call('studio_get_theme')) as { logo: { src: string } };
    expect(theme.logo.src).toBe('image/png data URL, 4 KB');
  });
});
