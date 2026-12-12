import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RightLabelThemeElement, defineThemeElement } from './element.js';
import { TOKEN_MAP, mountHost, spec, themeCss } from './test-helpers.js';

const detectTokenMap = vi.hoisted(() => vi.fn());
vi.mock('@right-label/detect', () => ({ detectTokenMap }));

interface Pending {
  readonly url: string;
  respond(body: unknown, status?: number): void;
}

let requests: Pending[] = [];

function stubFetch(): void {
  requests = [];
  vi.stubGlobal('fetch', (url: string) => {
    return new Promise<Response>((resolve) => {
      requests.push({
        url,
        respond: (body, status = 200) => resolve(new Response(JSON.stringify(body), { status })),
      });
    });
  });
}

function request(path: string): Pending {
  const found = requests.findLast((pending) => pending.url.endsWith(path));
  if (!found) throw new Error(`no request for ${path}`);
  return found;
}

function mount(attributes: Record<string, string>): { element: RightLabelThemeElement; events: CustomEvent[] } {
  const element = document.createElement('right-label-theme') as RightLabelThemeElement;
  const events: CustomEvent[] = [];
  for (const type of ['theme-applied', 'theme-error']) {
    element.addEventListener(type, (event) => events.push(event as CustomEvent));
  }
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  document.body.append(element);
  return { element, events };
}

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 20));

beforeEach(() => {
  defineThemeElement();
  mountHost();
  stubFetch();
  detectTokenMap.mockReset();
});

afterEach(() => {
  document.querySelectorAll('right-label-theme').forEach((element) => element.remove());
  vi.unstubAllGlobals();
});

describe('defineThemeElement', () => {
  it('registers once and is idempotent', () => {
    defineThemeElement();
    defineThemeElement();
    expect(customElements.get('right-label-theme')).toBe(RightLabelThemeElement);
  });
});

describe('<right-label-theme>', () => {
  it('fetches the theme and a pinned token map, applies, and reports warnings', async () => {
    const { element, events } = mount({ src: '/theme.json', 'token-map': '/map.json' });
    expect(element.hidden).toBe(true);
    expect(element.childNodes).toHaveLength(0);
    request('/theme.json').respond(spec('#e11d48'));
    request('/map.json').respond(TOKEN_MAP);
    await vi.waitFor(() => expect(events).toHaveLength(1));
    expect(events[0]?.type).toBe('theme-applied');
    expect(events[0]?.detail).toEqual(expect.any(Array));
    expect(themeCss()).toContain('--primary: #e11d48');
    expect(detectTokenMap).not.toHaveBeenCalled();
    expect(element.childNodes).toHaveLength(0);
  });

  it('passes its nonce to the fallback <style>', async () => {
    vi.stubGlobal(
      'CSSStyleSheet',
      class {
        constructor() {
          throw new TypeError('Illegal constructor');
        }
      },
    );
    const element = document.createElement('right-label-theme') as RightLabelThemeElement;
    const events: Event[] = [];
    element.addEventListener('theme-applied', (event) => events.push(event));
    element.nonce = 'ZWxlbWVudA=='; // happy-dom does not reflect the attribute into the property
    element.setAttribute('token-map', '/map.json');
    element.setAttribute('src', '/theme.json');
    document.body.append(element);
    request('/theme.json').respond(spec('#e11d48'));
    request('/map.json').respond(TOKEN_MAP);
    await vi.waitFor(() => expect(events).toHaveLength(1));
    expect(document.querySelector<HTMLStyleElement>('style[data-right-label]')?.nonce).toBe('ZWxlbWVudA==');
  });

  it('detects when no token-map is given', async () => {
    detectTokenMap.mockResolvedValue(TOKEN_MAP);
    const { events } = mount({ src: '/theme.json' });
    request('/theme.json').respond(spec('#e11d48'));
    await vi.waitFor(() => expect(events.map((event) => event.type)).toEqual(['theme-applied']));
    expect(detectTokenMap).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['an invalid theme', { version: 1, name: 'x', colors: { primary: 3 }, logos: {} }, 200],
    ['a theme with unknown slots', { version: 1, name: 'x', colors: {}, logos: { hero: { src: 'x' } } }, 200],
    ['an HTTP error', { error: 'nope' }, 404],
  ])('dispatches theme-error for %s and applies nothing', async (_label, body, status) => {
    const { events } = mount({ src: '/theme.json', 'token-map': '/map.json' });
    request('/theme.json').respond(body, status);
    request('/map.json').respond(TOKEN_MAP);
    await vi.waitFor(() => expect(events).toHaveLength(1));
    expect(events[0]?.type).toBe('theme-error');
    expect(events[0]?.detail).toBeInstanceOf(Error);
    expect(document.adoptedStyleSheets).toHaveLength(0);
  });

  it('dispatches theme-error for a malformed token map', async () => {
    const { events } = mount({ src: '/theme.json', 'token-map': '/map.json' });
    request('/theme.json').respond(spec('#e11d48'));
    // Right envelope, but a slot without kind, technique or size.
    request('/map.json').respond({ version: 1, pinned: true, roles: {}, logoSlots: [{ selector: 'img' }] });
    await vi.waitFor(() => expect(events.map((event) => event.type)).toEqual(['theme-error']));
    expect(detectTokenMap).not.toHaveBeenCalled();
  });

  it('ignores a slow earlier response when src changes quickly', async () => {
    const { element, events } = mount({ src: '/a.json', 'token-map': '/map.json' });
    element.setAttribute('src', '/b.json');
    request('/b.json').respond(spec('#16a34a'));
    requests.filter((pending) => pending.url.endsWith('/map.json')).forEach((pending) => pending.respond(TOKEN_MAP));
    await vi.waitFor(() => expect(events).toHaveLength(1));
    request('/a.json').respond(spec('#e11d48'));
    await settle();
    expect(events).toHaveLength(1);
    expect(themeCss()).toContain('--primary: #16a34a');
    expect(themeCss()).not.toContain('#e11d48');
    expect(document.adoptedStyleSheets).toHaveLength(1);
  });

  it('re-applies in place when src changes, without re-detecting', async () => {
    detectTokenMap.mockResolvedValue(TOKEN_MAP);
    const { element, events } = mount({ src: '/a.json' });
    request('/a.json').respond(spec('#e11d48'));
    await vi.waitFor(() => expect(events).toHaveLength(1));
    element.setAttribute('src', '/b.json');
    request('/b.json').respond(spec('#16a34a'));
    await vi.waitFor(() => expect(events).toHaveLength(2));
    expect(themeCss()).toContain('--primary: #16a34a');
    expect(document.adoptedStyleSheets).toHaveLength(1);
    expect(detectTokenMap).toHaveBeenCalledTimes(1);
  });

  it('removes the theme when disconnected or when src is removed', async () => {
    const { element, events } = mount({ src: '/theme.json', 'token-map': '/map.json' });
    request('/theme.json').respond(spec('#e11d48'));
    request('/map.json').respond(TOKEN_MAP);
    await vi.waitFor(() => expect(events).toHaveLength(1));
    element.removeAttribute('src');
    await settle();
    expect(document.adoptedStyleSheets).toHaveLength(0);

    element.setAttribute('src', '/theme.json');
    request('/theme.json').respond(spec('#e11d48'));
    request('/map.json').respond(TOKEN_MAP);
    await vi.waitFor(() => expect(document.adoptedStyleSheets).toHaveLength(1));
    element.remove();
    expect(document.adoptedStyleSheets).toHaveLength(0);
  });

  it('applies nothing when disconnected before the response arrives', async () => {
    const { element, events } = mount({ src: '/theme.json', 'token-map': '/map.json' });
    element.remove();
    request('/theme.json').respond(spec('#e11d48'));
    request('/map.json').respond(TOKEN_MAP);
    await settle();
    expect(events).toHaveLength(0);
    expect(document.adoptedStyleSheets).toHaveLength(0);
  });
});
