// @ts-check
/**
 * In-page probe. `installProbe` is serialised by Playwright and evaluated in
 * the page, so it must be self-contained (no imports, no closures over Node
 * values). It installs `window.__corpus` with three methods:
 *
 *   select(max)        picks the element sample once and keeps the references
 *   snapshot()         per sampled element: box, font, visible colour paint
 *   logo(selector)     box and image of the logo slot
 *   intend(selectors)  pins the elements the logo rules match before apply
 *   logoPaint(marker)  every element painted with the tenant logo after apply
 *   headerLogos()      logo-like elements the page shows in its header, found without detect
 *
 * The probe only reads. It never writes attributes or styles to the page.
 */

/**
 * @typedef {[number, number, number, number]} Rgba
 * @typedef {{ sel: string, kind: string | null, status: string | null, inline: boolean,
 *   rect: number[], font: string[], paint: Record<string, string>, cols: Record<string, Rgba[]>,
 *   back?: Rgba | null }} ElementRecord
 * `back`: the background colour behind the element, from its nearest ancestor (across shadow
 * hosts) that paints one with at least 50% alpha; white when none does (the canvas); null when an
 * ancestor on the way paints a background image (the backdrop is not one colour).
 */

export function installProbe() {
  const w = /** @type {any} */ (window);
  if (w.__corpus) return;
  const SKIP = new Set(['script', 'style', 'link', 'meta', 'head', 'title', 'noscript', 'template', 'br', 'wbr', 'option']);
  const SVG_SHAPES = new Set(['svg', 'path', 'circle', 'rect', 'ellipse', 'line', 'polyline', 'polygon', 'text', 'use', 'g']);
  const INTERACTIVE = {
    tab: '[role="tab"][aria-selected="true"], [role="tab"].active, .nav-link.active, [aria-current="page"], [aria-current="true"]',
    button: 'button, [role="button"], input[type="submit"], input[type="button"], .btn, [class*="button" i]',
    link: 'a[href], [role="link"]',
    active: '.active, .selected, [aria-selected="true"], [aria-pressed="true"], [aria-checked="true"], [data-state="active"], [data-state="checked"]',
  };
  const STATUS_ATTR = /(danger|error|destructive|warn|success|alert|invalid|negative|critical|positive|severity)/i;
  const STATUS_TEXT = /^(delete|remove|error|danger|warning|success|failed|destructive)\b/i;
  const COLOR_TOKEN = /(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\([^()]*\)|#[0-9a-f]{3,8}\b/gi;

  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d', { willReadFrequently: true }));
  /** @type {Map<string, number[] | null>} */
  const cache = new Map();
  /** Any CSS colour to unpremultiplied sRGB bytes, via a 1px canvas. */
  const rgba = (/** @type {string} */ value) => {
    if (cache.has(value)) return cache.get(value) ?? null;
    let out = null;
    if (!/^(transparent|none|currentcolor)$/i.test(value)) {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = '#010203';
      ctx.fillStyle = value;
      if (ctx.fillStyle !== '#010203' || /^#010203$/i.test(value)) {
        ctx.fillRect(0, 0, 1, 1);
        const d = ctx.getImageData(0, 0, 1, 1).data;
        out = [d[0], d[1], d[2], Math.round((d[3] / 255) * 100) / 100];
      }
    }
    cache.set(value, out);
    return out;
  };
  const colorsIn = (/** @type {string} */ value) =>
    (value.match(COLOR_TOKEN) ?? []).map(rgba).filter((c) => c !== null && c[3] > 0);

  const matches = (/** @type {Element} */ el, /** @type {string} */ sel) => {
    try {
      return el.matches(sel);
    } catch {
      return false;
    }
  };
  const ownText = (/** @type {Element} */ el) => {
    let text = '';
    for (const node of Array.from(el.childNodes)) if (node.nodeType === 3) text += node.textContent ?? '';
    return text.trim();
  };
  const kindOf = (/** @type {Element} */ el) => {
    for (const [kind, sel] of Object.entries(INTERACTIVE)) if (matches(el, sel)) return kind;
    return null;
  };
  /** Status hint from the element and two ancestors: class, id, role, aria and data attributes, short own text. */
  const statusOf = (/** @type {Element} */ el) => {
    /** @type {Element | null} */
    let node = el;
    for (let depth = 0; node && depth < 3; depth++, node = node.parentElement) {
      const attrs = Array.from(node.attributes)
        .filter((a) => /^(class|id|role|aria-|data-)/.test(a.name) && a.name !== 'aria-hidden')
        .map((a) => `${a.name}=${a.value}`)
        .join(' ');
      const hit = attrs.match(STATUS_ATTR);
      if (hit) return `${depth ? 'ancestor ' : ''}${hit[0].toLowerCase()}`;
      if (node.getAttribute('aria-invalid') === 'true') return 'aria-invalid';
      const text = ownText(node);
      if (depth === 0 && text.length <= 30 && STATUS_TEXT.test(text)) return `text "${text}"`;
    }
    return null;
  };
  const describe = (/** @type {Element} */ el) => {
    const parts = [];
    /** @type {Element | null} */
    let node = el;
    for (let i = 0; node && i < 3 && node !== document.body; i++, node = node.parentElement) {
      const cls = typeof node.className === 'string' ? node.className : (node.getAttribute('class') ?? '');
      const classes = cls.split(/\s+/).filter(Boolean).slice(0, 2).map((c) => `.${c.slice(0, 30)}`).join('');
      parts.unshift(`${node.localName}${node.id ? `#${node.id.slice(0, 30)}` : ''}${classes}`);
      if (node.id) break;
    }
    const text = ownText(el).slice(0, 30);
    return parts.join(' > ') + (text ? ` "${text}"` : '');
  };
  const visible = (/** @type {Element} */ el) => {
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return false;
    return getComputedStyle(el).visibility === 'visible';
  };

  /** Parent element, crossing from a shadow root to its host. */
  const parentOf = (/** @type {Element} */ el) => el.parentElement ?? /** @type {any} */ (el.getRootNode()).host ?? null;
  /** Colour behind the element (see ElementRecord.back). */
  const backOf = (/** @type {Element} */ el) => {
    for (let node = parentOf(el); node; node = parentOf(node)) {
      const s = getComputedStyle(node);
      if (s.backgroundImage !== 'none') return null;
      const c = rgba(s.backgroundColor);
      if (c && c[3] >= 0.5) return c;
    }
    return [255, 255, 255, 1];
  };

  /** Colour properties that actually paint something on this element right now. */
  const paintOf = (/** @type {Element} */ el, /** @type {CSSStyleDeclaration} */ s) => {
    /** @type {Record<string, string>} */
    const paint = {};
    const svg = el instanceof SVGElement;
    const text = ownText(el).length > 0 || matches(el, 'input, textarea, select');
    if (text || (svg && el.localName === 'text')) paint.color = s.color;
    if (text && s.webkitTextFillColor !== s.color) paint['-webkit-text-fill-color'] = s.webkitTextFillColor;
    if (rgba(s.backgroundColor)?.[3]) paint['background-color'] = s.backgroundColor;
    if (s.backgroundImage !== 'none') paint['background-image'] = s.backgroundImage;
    for (const side of ['top', 'right', 'bottom', 'left']) {
      if (parseFloat(s.getPropertyValue(`border-${side}-width`)) > 0 && s.getPropertyValue(`border-${side}-style`) !== 'none') {
        paint[`border-${side}-color`] = s.getPropertyValue(`border-${side}-color`);
      }
    }
    if (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0) paint['outline-color'] = s.outlineColor;
    if (text && s.textDecorationLine !== 'none') paint['text-decoration-color'] = s.textDecorationColor;
    if (s.boxShadow !== 'none') paint['box-shadow'] = s.boxShadow;
    if (svg && SVG_SHAPES.has(el.localName)) {
      if (s.fill !== 'none') paint.fill = s.fill;
      if (s.stroke !== 'none') paint.stroke = s.stroke;
    }
    if (matches(el, 'input[type="checkbox"], input[type="radio"], input[type="range"], progress')) paint['accent-color'] = s.accentColor;
    return paint;
  };

  w.__corpus = {
    /** @type {Element[]} */
    els: [],
    /** @param {number} max */
    select(max) {
      /** @type {Element[]} */
      const all = [];
      const visit = (/** @type {ParentNode} */ root, /** @type {number} */ depth) => {
        for (const el of Array.from(root.querySelectorAll('*'))) {
          if (SKIP.has(el.localName)) continue;
          const inSvg = el.localName !== 'svg' && el.closest('svg');
          if (!inSvg || SVG_SHAPES.has(el.localName)) all.push(el);
          if (el.shadowRoot && depth < 3) visit(el.shadowRoot, depth + 1);
        }
      };
      visit(document.body, 0);
      const shown = all.filter(visible);
      const priority = shown.filter((el) => kindOf(el) || statusOf(el) || el.closest('header, nav, [role="banner"]'));
      const prioritySet = new Set(priority);
      const rest = shown.filter((el) => !prioritySet.has(el));
      const first = priority.slice(0, Math.floor(max * 0.6));
      const room = max - first.length;
      const stride = Math.max(1, rest.length / Math.max(1, room));
      const fill = [];
      for (let i = 0; i < rest.length && fill.length < room; i += stride) fill.push(rest[Math.floor(i)]);
      const chosen = new Set([...first, ...fill]);
      this.els = shown.filter((el) => chosen.has(el));
      return { candidates: all.length, visible: shown.length, sampled: this.els.length };
    },
    snapshot() {
      return this.els.map((/** @type {Element} */ el) => {
        if (!el.isConnected) return null;
        const s = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        const paint = paintOf(el, s);
        /** @type {Record<string, number[][]>} */
        const cols = {};
        for (const [prop, value] of Object.entries(paint)) cols[prop] = colorsIn(value);
        const round = (/** @type {number} */ n) => Math.round(n * 100) / 100;
        return {
          sel: describe(el),
          kind: kindOf(el),
          status: statusOf(el),
          inline: /color|background|border|fill/i.test(el.getAttribute('style') ?? ''),
          rect: [round(r.x), round(r.y), round(r.width), round(r.height)],
          font: [s.fontFamily, s.fontSize, s.fontWeight, s.lineHeight, s.letterSpacing],
          paint,
          cols,
          back: backOf(el),
        };
      });
    },
    /**
     * Pins the elements each logo rule's selector matches before apply: what
     * the theme intends to paint. Returns the match count per selector.
     * @param {string[]} selectors
     */
    intend(selectors) {
      /** @type {Set<Element>} */
      const set = (this.intended = new Set());
      return selectors.map((sel) => {
        try {
          const found = Array.from(document.querySelectorAll(sel));
          found.forEach((el) => set.add(el));
          return found.length;
        } catch {
          return 0;
        }
      });
    },
    /**
     * Every element (light DOM and open shadow roots) whose computed
     * background-image paints the tenant logo, with the facts that say
     * whether it is the host's own header logo. `marker` is a substring of the
     * tenant logo's URL.
     * @param {string} marker
     */
    logoPaint(marker) {
      const site = (/** @type {string} */ host) => host.split('.').slice(/\.(co|com|org|gov|ac|net)\.[a-z]{2}$/.test(host) ? -3 : -2).join('.');
      const own = site(location.hostname);
      const out = [];
      const visit = (/** @type {ParentNode} */ root, /** @type {number} */ depth) => {
        for (const el of Array.from(root.querySelectorAll('*'))) {
          if (el.shadowRoot && depth < 3) visit(el.shadowRoot, depth + 1);
          if (SKIP.has(el.localName) || !getComputedStyle(el).backgroundImage.includes(marker)) continue;
          const r = el.getBoundingClientRect();
          const link = /** @type {HTMLAnchorElement | null} */ (el.closest('a[href]'));
          let offSite = false;
          try {
            const url = link ? new URL(link.getAttribute('href') ?? '', document.baseURI) : null;
            offSite = !!url && /^https?:$/.test(url.protocol) && site(url.hostname) !== own;
          } catch {}
          out.push({
            sel: describe(el),
            intended: !!this.intended?.has(el),
            top: Math.round(r.top + scrollY),
            inHeader: !!el.closest('header, [role="banner"]'),
            inFooter: !!el.closest('footer, [role="contentinfo"]'),
            offSite,
            href: link ? (link.getAttribute('href') ?? '').slice(0, 80) : null,
          });
        }
      };
      visit(document, 0);
      return out;
    },
    /**
     * Logo-like elements the page shows in its header, judged without detect so a page
     * with no logo is not blamed for a missing slot. In the header (inside a header/banner
     * landmark, or with its top within 200 px of the document top) and visible, either an
     * image (img, svg, picture, or a background-image url) inside a link to the site's home
     * page, or any element whose class/id/alt/aria-label/title (or a parent's) says
     * logo/brand/wordmark/site-name/site-title.
     */
    headerLogos() {
      const HINT = /logo|brand|wordmark|site-?name|site-?title/i;
      const home = (/** @type {Element} */ el) => {
        const a = el.closest('a[href]');
        if (!a) return false;
        try {
          const url = new URL(a.getAttribute('href') ?? '', document.baseURI);
          return url.origin === location.origin && /^\/?(index\.\w+)?$/.test(url.pathname) && !url.hash;
        } catch {
          return false;
        }
      };
      const hinted = (/** @type {Element} */ el) => {
        /** @type {Element | null} */
        let node = el;
        for (let i = 0; node && i < 3; i++, node = node.parentElement) {
          const words = ['class', 'id', 'alt', 'aria-label', 'title'].map((a) => node?.getAttribute(a) ?? '').join(' ');
          if (HINT.test(words)) return true;
        }
        return false;
      };
      const out = [];
      for (const el of Array.from(document.querySelectorAll('body *'))) {
        if (SKIP.has(el.localName) || (el.closest('svg') && el.localName !== 'svg') || !visible(el)) continue;
        const r = el.getBoundingClientRect();
        const inHeader = !!el.closest('header, [role="banner"]') || r.top + scrollY < 200;
        if (!inHeader || r.width < 8 || r.height < 8 || el.closest('footer, [role="contentinfo"]')) continue;
        const image = matches(el, 'img, svg, picture') || /url\(/.test(getComputedStyle(el).backgroundImage);
        if ((image && home(el)) || hinted(el)) out.push(describe(el));
        if (out.length >= 10) break;
      }
      return out;
    },
    /** @param {string} selector */
    logo(selector) {
      // The first lookup pins the element: applying a theme may change the
      // attributes the slot selector matches on (e.g. alt), and the same box
      // must be measured before and after.
      let el = this.logoEl ?? null;
      try {
        el ??= document.querySelector(selector);
      } catch {}
      this.logoEl = el;
      const matchesNow = !!el && matches(el, selector);
      if (!el) return null;
      const s = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      const idx = this.els.indexOf(el);
      return { rect: [r.x, r.y, r.width, r.height], content: s.content, backgroundImage: s.backgroundImage, src: el.getAttribute('src'), alt: el.getAttribute('alt'), matchesNow, index: idx };
    },
  };
}
