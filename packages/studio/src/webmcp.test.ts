import { afterEach, describe, expect, it } from 'vitest';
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
  call(name: string, input: unknown = {}): Promise<unknown> {
    const tool = this.tools.get(name);
    if (tool === undefined) throw new Error(`no tool ${name}`);
    return tool.execute(input, {});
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
    expect(context.tools.get('studio_save_theme')?.annotations?.consequentialHint).toBe(true);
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

  it('rejects unknown roles and unreadable colours without applying anything', async () => {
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

  it('saves through theme-save so the host persists it', async () => {
    const { studio, context } = setup();
    await registerStudioTools(studio);
    studio.addEventListener('theme-save', () => {
      studio.status = 'Theme saved.';
    });
    expect(await context.call('studio_save_theme')).toEqual({ ok: true, status: 'Theme saved.' });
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

  it('summarises a data-URL logo instead of returning it', async () => {
    const { studio, context } = setup();
    studio.spec = { ...SPEC, logos: { header: { src: `data:image/png;base64,${'A'.repeat(4096)}`, alt: 'Brand' } } };
    await registerStudioTools(studio);
    const theme = (await context.call('studio_get_theme')) as { logo: { src: string } };
    expect(theme.logo.src).toBe('image/png data URL, 4 KB');
  });
});
