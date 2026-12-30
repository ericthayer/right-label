/**
 * SVG logo safety, DOM-free: an allowlist sanitizer and a strict checker
 * built on one small XML tokenizer, so the studio (browser), the extension
 * and a product's server (Node, edge) reach byte-identical results.
 *
 * Deliberately not DOMParser-based: XML parsers differ between engines and
 * test DOMs (namespaces, CDATA, entities), and a sanitizer that walks one
 * engine's tree then trusts another engine's re-parse is the classic bypass.
 * Instead the tokenizer is strict (anything it cannot read unambiguously is
 * rejected, not guessed at) and the output is re-serialized canonically
 * from what was kept: double-quoted, escaped attributes; escaped text; no
 * DOCTYPE, comments or processing instructions. Any XML parser reads that
 * output the same way.
 *
 * Kept: an allowlist of shape, paint, gradient, clip/mask, text and filter
 * elements and their geometry/presentation attributes. Removed: `script`,
 * `foreignObject`, `iframe`/`embed`/`object`, `feImage`, SMIL animation
 * (`animate`, `set` … can retarget `href`), event-handler attributes, any
 * `href`/`xlink:href` that is not a `#fragment` (or, on `<image>`, a
 * base64 raster data URL), CSS with `@import`, non-fragment `url()`,
 * escapes or legacy script hooks, prefixed (editor) elements and attributes.
 * `<a>` is unwrapped. A DOCTYPE with an internal subset (entities: XXE,
 * billion laughs) fails the whole file, and so do fragment references that
 * multiply into too many drawn elements (svg-references.ts).
 */
import { MAX_LOGO_BYTES } from './logo-src.js';
import { SvgReferences, type SvgNode } from './svg-references.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const XLINK_NS = 'http://www.w3.org/1999/xlink';
const MAX_DEPTH = 256;
const MAX_ELEMENTS = 50_000;

const words = (text: string): ReadonlySet<string> => new Set(text.split(/\s+/).filter(Boolean));

const ELEMENTS = words(`
  svg g defs symbol use switch title desc
  path rect circle ellipse line polyline polygon image
  text tspan textPath
  linearGradient radialGradient stop pattern clipPath mask marker style
  filter feBlend feColorMatrix feComponentTransfer feComposite feConvolveMatrix
  feDiffuseLighting feDisplacementMap feDistantLight feDropShadow feFlood
  feFuncA feFuncB feFuncG feFuncR feGaussianBlur feMerge feMergeNode
  feMorphology feOffset fePointLight feSpecularLighting feSpotLight feTile feTurbulence
`);

/** Elements removed with their children kept in their place. Anything else not in ELEMENTS goes with its subtree. */
const UNWRAP = words('a');

const ATTRIBUTES = words(`
  id class style transform lang tabindex role focusable
  aria-label aria-labelledby aria-describedby aria-hidden
  xml:space xml:lang href
  x y x1 y1 x2 y2 cx cy r rx ry fx fy fr d points width height
  viewBox preserveAspectRatio version baseProfile
  offset gradientUnits gradientTransform spreadMethod
  patternUnits patternContentUnits patternTransform
  clipPathUnits maskUnits maskContentUnits
  markerUnits markerWidth markerHeight refX refY orient
  dx dy rotate textLength lengthAdjust startOffset method spacing side pathLength
  type media
  alignment-baseline baseline-shift clip clip-path clip-rule color
  color-interpolation color-interpolation-filters color-rendering
  direction display dominant-baseline fill fill-opacity fill-rule filter
  flood-color flood-opacity font-family font-size font-size-adjust font-stretch
  font-style font-variant font-weight image-rendering letter-spacing lighting-color
  marker-end marker-mid marker-start mask mask-type opacity overflow paint-order
  pointer-events shape-rendering stop-color stop-opacity stroke stroke-dasharray
  stroke-dashoffset stroke-linecap stroke-linejoin stroke-miterlimit stroke-opacity
  stroke-width text-anchor text-decoration text-rendering transform-origin
  unicode-bidi vector-effect visibility word-spacing writing-mode isolation
  mix-blend-mode enable-background
  filterUnits primitiveUnits in in2 result stdDeviation edgeMode mode operator
  k1 k2 k3 k4 values tableValues slope intercept amplitude exponent
  kernelMatrix kernelUnitLength order divisor bias targetX targetY preserveAlpha
  surfaceScale diffuseConstant specularConstant specularExponent azimuth elevation
  pointsAtX pointsAtY pointsAtZ limitingConeAngle scale xChannelSelector
  yChannelSelector radius baseFrequency numOctaves seed stitchTiles z
`);

/** Dropped silently: namespace bookkeeping the canonical output re-adds itself. */
const NAMESPACE_DECLARATIONS: Readonly<Record<string, string>> = { xmlns: SVG_NS, 'xmlns:xlink': XLINK_NS };

const FRAGMENT = /^#[^\s"'<>\\()]*$/;
const RASTER_DATA = /^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/=\s]*$/i;
const ENTITY = /&(?:(amp|lt|gt|quot|apos)|#([0-9]{1,7})|#x([0-9a-fA-F]{1,6}));/g;
const NAMED: Readonly<Record<string, string>> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
/** Attributes that are never CSS or a URL, so not CSS-checked. */
const PLAIN_TEXT = words('id class lang role xml:lang aria-label aria-labelledby aria-describedby');
const CSS_AT_RULES = words('media keyframes -webkit-keyframes supports');

export interface SvgSanitizeResult {
  /** False when the file cannot be made safe; `svg` is then empty and `problems` says why. */
  readonly ok: boolean;
  /** The canonical, sanitized SVG markup. */
  readonly svg: string;
  /** What was taken out, deduplicated, e.g. `<script>`, `onload attribute`. */
  readonly removed: readonly string[];
  readonly problems: readonly string[];
}

export interface SvgCheckResult {
  readonly ok: boolean;
  /** Everything that makes the file unsafe as given. */
  readonly problems: readonly string[];
}

/**
 * Why a piece of CSS (a `<style>` body, a `style` or presentation attribute) is unsafe, or null.
 *
 * @internal Shared between Right Label packages; not covered by semver (docs/api.md).
 */
export function cssProblem(css: string): string | null {
  if (css.includes('\\')) return 'CSS escapes';
  const lower = css.toLowerCase();
  for (const needle of ['javascript:', 'expression(', '-moz-binding', 'behavior:', 'image-set(', 'image(', 'cross-fade(', 'element(', '</']) {
    if (lower.includes(needle)) return needle.replace(/[(:]$/, '');
  }
  for (const match of lower.matchAll(/@([a-z-]+)/g)) {
    const rule = match[1] ?? '';
    if (!CSS_AT_RULES.has(rule)) return `@${rule}`;
  }
  for (const match of lower.matchAll(/url\s*\(\s*(['"]?)\s*([^'")\s]*)/g)) {
    if (!(match[2] ?? '').startsWith('#')) return 'external url()';
  }
  return null;
}

const BARE_AMPERSAND = /&(?!(?:amp|lt|gt|quot|apos|#[0-9]{1,7}|#x[0-9a-fA-F]{1,6});)/;

/** Decodes the five XML entities and character references; null for any other `&` or an invalid code point. */
function decodeEntities(text: string): string | null {
  if (!text.includes('&')) return text;
  if (BARE_AMPERSAND.test(text)) return null;
  let bad = false;
  const decoded = text.replace(ENTITY, (_whole, name?: string, dec?: string, hex?: string): string => {
    if (name !== undefined) return NAMED[name] ?? '';
    const code = dec !== undefined ? Number.parseInt(dec, 10) : Number.parseInt(hex ?? '', 16);
    if (code === 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) bad = true;
    return bad ? '' : String.fromCodePoint(code);
  });
  return bad ? null : decoded;
}

const escapeText = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escapeAttribute = (text: string): string =>
  escapeText(text).replace(/"/g, '&quot;').replace(/\t/g, '&#9;').replace(/\n/g, '&#10;').replace(/\r/g, '&#13;');

/** Why attribute `name=value` on `element` must go, or null to keep it. `value` is decoded. */
function attributeProblem(element: string, name: string, value: string): string | null {
  if (/^on/i.test(name)) return `${name} attribute`;
  if (name === 'href') {
    if (FRAGMENT.test(value)) return null;
    if (element === 'image' && RASTER_DATA.test(value)) return null;
    return `external href on <${element}>`;
  }
  if (!ATTRIBUTES.has(name)) return `${name} attribute`;
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value)) return `${name} attribute`;
  if (PLAIN_TEXT.has(name)) return null;
  const css = cssProblem(value);
  return css === null ? null : `${name} attribute (${css})`;
}

interface Tag {
  readonly name: string;
  readonly attributes: ReadonlyArray<readonly [string, string]>;
  readonly selfClosing: boolean;
}

const NAME = /[A-Za-z_][\w.:-]*/y;
const ATTRIBUTE = /\s+([A-Za-z_][\w.:-]*)\s*=\s*(?:"([^"<]*)"|'([^'<]*)')/y;
const TAG_END = /\s*(\/?)>/y;

function sticky(pattern: RegExp, text: string, at: number): RegExpExecArray | null {
  pattern.lastIndex = at;
  return pattern.exec(text);
}

/** Reads a start tag at `at` (just after `<`). Null when it is not a well-formed start tag. */
function readStartTag(text: string, at: number): { tag: Tag; end: number } | null {
  const name = sticky(NAME, text, at);
  if (name === null) return null;
  let pos = at + name[0].length;
  const attributes: Array<readonly [string, string]> = [];
  for (;;) {
    const end = sticky(TAG_END, text, pos);
    if (end !== null) return { tag: { name: name[0], attributes, selfClosing: end[1] === '/' }, end: pos + end[0].length };
    const attribute = sticky(ATTRIBUTE, text, pos);
    if (attribute === null) return null;
    attributes.push([attribute[1] ?? '', attribute[2] ?? attribute[3] ?? '']);
    pos += attribute[0].length;
  }
}

class Failure extends Error {}

interface Frame {
  readonly name: string;
  /** Written to the output (false: dropped or unwrapped). */
  readonly emitted: boolean;
  /** Inside a dropped subtree. */
  readonly dropped: boolean;
  /** The nearest kept element: itself, or for an unwrapped one its parent. */
  readonly node?: SvgNode | undefined;
  /** Text collected for a kept `<style>`. */
  css?: string;
}

/**
 * Sanitizes SVG markup against the allowlist. `ok: false` when the file is
 * not well-formed, too large, uses entity declarations, or is not an SVG.
 */
export function sanitizeSvg(input: string): SvgSanitizeResult {
  const removed = new Set<string>();
  const fail = (problem: string): SvgSanitizeResult => ({ ok: false, svg: '', removed: [...removed], problems: [problem] });
  if (typeof input !== 'string') return fail('The SVG is not text.');
  if (new TextEncoder().encode(input).length > MAX_LOGO_BYTES) {
    return fail(`The SVG is larger than ${String(MAX_LOGO_BYTES / 1024)} KB.`);
  }
  const text = input.replace(/^﻿/, '');
  const out: string[] = [];
  const stack: Frame[] = [];
  const references = new SvgReferences();
  let root: SvgNode | undefined;
  let rootSeen = false;
  let doctypeSeen = false;
  let elements = 0;
  let pos = 0;
  try {
    while (pos < text.length) {
      const top = stack.at(-1);
      const lt = text.indexOf('<', pos);
      if (lt !== pos) {
        const raw = text.slice(pos, lt === -1 ? text.length : lt);
        pos += raw.length;
        if (top === undefined) {
          if (raw.trim() !== '') throw new Failure('There is text outside the <svg> element.');
          continue;
        }
        const decoded = decodeEntities(raw);
        if (decoded === null) throw new Failure('The SVG uses an undeclared entity (only &amp; &lt; &gt; &quot; &apos; and character references are allowed).');
        if (top.dropped) continue;
        if (top.css !== undefined) top.css += decoded;
        else out.push(escapeText(decoded));
        continue;
      }
      if (text.startsWith('<!--', pos)) {
        const end = text.indexOf('-->', pos + 4);
        if (end === -1) throw new Failure('The SVG has an unterminated comment.');
        pos = end + 3;
        continue;
      }
      if (text.startsWith('<![CDATA[', pos)) {
        const end = text.indexOf(']]>', pos + 9);
        if (end === -1 || top === undefined) throw new Failure('The SVG has a misplaced or unterminated CDATA section.');
        const data = text.slice(pos + 9, end);
        pos = end + 3;
        if (top.dropped) continue;
        if (top.css !== undefined) top.css += data;
        else out.push(escapeText(data));
        continue;
      }
      if (text.startsWith('<?', pos)) {
        const end = text.indexOf('?>', pos + 2);
        if (end === -1) throw new Failure('The SVG has an unterminated processing instruction.');
        const body = text.slice(pos + 2, end);
        // The XML declaration is dropped silently; anything else (xml-stylesheet …) is reported.
        if (!(pos === 0 && /^xml\s/.test(body))) removed.add(`<?${body.split(/\s/)[0] ?? ''}?> instruction`);
        pos = end + 2;
        continue;
      }
      if (/^<!DOCTYPE/i.test(text.slice(pos, pos + 9))) {
        const end = text.indexOf('>', pos);
        const decl = end === -1 ? '' : text.slice(pos, end + 1);
        // Checked first: the entity search below reads the whole file, so it may run only once.
        if (doctypeSeen) throw new Failure('The SVG has more than one DOCTYPE.');
        doctypeSeen = true;
        if (end === -1 || decl.includes('[') || /<!ENTITY/i.test(text)) {
          throw new Failure('The SVG declares entities in a DOCTYPE, which is not allowed.');
        }
        if (rootSeen) throw new Failure('The SVG has a DOCTYPE after its root element.');
        removed.add('DOCTYPE');
        pos = end + 1;
        continue;
      }
      if (text.startsWith('<!', pos)) throw new Failure('The SVG has a markup declaration (<!…>), which is not allowed.');
      if (text.startsWith('</', pos)) {
        const close = sticky(/<\/([A-Za-z_][\w.:-]*)\s*>/y, text, pos);
        if (close === null || top === undefined || close[1] !== top.name) throw new Failure('The SVG is not well-formed XML (mismatched end tag).');
        stack.pop();
        pos += close[0].length;
        closeElement(top, out, removed, references, false);
        continue;
      }
      const start = readStartTag(text, pos + 1);
      if (start === null) throw new Failure('The SVG is not well-formed XML.');
      pos = start.end;
      const { tag } = start;
      if (top === undefined) {
        if (rootSeen) throw new Failure('The SVG has more than one root element.');
        if (tag.name !== 'svg') throw new Failure('The file is not an SVG (its root element is not <svg>).');
        const xmlns = tag.attributes.find(([name]) => name === 'xmlns')?.[1];
        if (xmlns !== undefined && xmlns !== SVG_NS) throw new Failure('The file is not an SVG (wrong namespace).');
        rootSeen = true;
      }
      if (++elements > MAX_ELEMENTS || stack.length >= MAX_DEPTH) throw new Failure('The SVG is too complex.');
      const frame = openElement(tag, top, stack.length === 0, out, removed, references);
      root ??= frame.node;
      if (tag.selfClosing) closeElement(frame, out, removed, references, true);
      else stack.push(frame);
    }
  } catch (error) {
    if (error instanceof Failure) return fail(error.message);
    throw error;
  }
  if (!rootSeen || stack.length > 0) return fail('The SVG is not well-formed XML (unclosed elements).');
  const tooMuch = root === undefined ? null : references.problem(root);
  if (tooMuch !== null) return fail(tooMuch);
  return { ok: true, svg: out.join(''), removed: [...removed], problems: [] };
}

function openElement(
  tag: Tag,
  parent: Frame | undefined,
  isRoot: boolean,
  out: string[],
  removed: Set<string>,
  references: SvgReferences,
): Frame {
  const { name } = tag;
  if (parent?.dropped === true) return { name, emitted: false, dropped: true };
  const declared = tag.attributes.find(([attribute]) => attribute === 'xmlns')?.[1];
  const foreign = declared !== undefined && declared !== SVG_NS;
  if (parent?.css !== undefined) {
    removed.add(`<${name}> in <style>`);
    return { name, emitted: false, dropped: true };
  }
  if (!foreign && UNWRAP.has(name)) {
    removed.add(`<${name}> (unwrapped)`);
    return { name, emitted: false, dropped: false, node: parent?.node };
  }
  if (foreign || !ELEMENTS.has(name)) {
    removed.add(`<${name}>`);
    return { name, emitted: false, dropped: true };
  }
  const kept: string[] = [];
  const attributes: Array<readonly [string, string]> = [];
  const seen = new Set<string>();
  let hasHref = false;
  for (const [rawName, rawValue] of tag.attributes) {
    if (seen.has(rawName)) throw new Failure('The SVG repeats an attribute on one element.');
    seen.add(rawName);
    const value = decodeEntities(rawValue);
    if (value === null) throw new Failure('The SVG uses an undeclared entity in an attribute.');
    if (NAMESPACE_DECLARATIONS[rawName] === value) continue;
    // SVG 2 `href` replaces `xlink:href`: same check, and no xlink namespace needed.
    const attribute = rawName === 'xlink:href' ? 'href' : rawName;
    if (attribute.startsWith('xmlns') || (attribute.includes(':') && !attribute.startsWith('xml:'))) {
      removed.add(`${rawName} attribute`);
      continue;
    }
    const problem = attributeProblem(name, attribute, value);
    if (problem !== null) {
      removed.add(problem);
      continue;
    }
    if (attribute === 'href') {
      if (hasHref) continue;
      hasHref = true;
    }
    attributes.push([attribute, value]);
    kept.push(` ${attribute}="${escapeAttribute(value)}"`);
  }
  out.push(`<${name}${isRoot ? ` xmlns="${SVG_NS}"` : ''}${kept.join('')}${tag.selfClosing ? '/>' : '>'}`);
  const node = references.add(name, attributes, parent?.node);
  return name === 'style' ? { name, emitted: true, dropped: false, node, css: '' } : { name, emitted: true, dropped: false, node };
}

function closeElement(frame: Frame, out: string[], removed: Set<string>, references: SvgReferences, selfClosing: boolean): void {
  if (!frame.emitted || selfClosing) return;
  if (frame.css !== undefined) {
    const problem = cssProblem(frame.css);
    if (problem === null) {
      out.push(escapeText(frame.css));
      references.addStyle(frame.css);
    } else removed.add(`<style> content (${problem})`);
  }
  out.push(`</${frame.name}>`);
}

/**
 * Strict check, for content that should already be safe (a stored spec, a
 * server-side upload check): ok only when the sanitizer would remove nothing.
 * Never repairs; anything not provably safe is a problem.
 */
export function isSafeSvg(text: string): SvgCheckResult {
  const result = sanitizeSvg(text);
  if (!result.ok) return { ok: false, problems: result.problems };
  return { ok: result.removed.length === 0, problems: result.removed.map((item) => `Not allowed in a logo SVG: ${item}.`) };
}
