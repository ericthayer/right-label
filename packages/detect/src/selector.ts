/** Stable selector generation over plain node descriptions. Pure. */

/** One element on the path from the target (index 0) up to the document element. */
export interface SelectorNode {
  readonly tag: string;
  readonly id?: string;
  readonly classes: readonly string[];
  /** Attributes worth selecting on: `aria-label`, `role`, `href`, `data-testid`, `rel`, `sizes`, `type`. */
  readonly attributes: Readonly<Record<string, string>>;
  /** 1-based position among siblings with the same tag. */
  readonly nthOfType: number;
}

const GENERATED_CLASS: readonly RegExp[] = [
  /^css-[a-z0-9]{4,}(-.+)?$/i, // emotion, MUI
  /^sc-[a-z0-9]+$/i, // styled-components
  /^(jss|makeStyles-|jsx-|svelte-|astro-|s-|ng-tns-|ng-c|_ng)[\w-]*\d[\w-]*$/, // JSS, styled-jsx, Svelte, Astro, Angular
  /^_[\w-]+_[a-z0-9]{4,}_\d+$/i, // Vite CSS modules: _logo_1k3d2_1
  /^[a-z]+-module__/i,
  /^(data-v-|v-)[0-9a-f]{6,}$/i,
];
const LOGO_WORD = /logo|brand/i;
const SEMANTIC_TAGS = new Set(['header', 'nav', 'footer', 'main', 'aside']);

function looksRandom(part: string): boolean {
  if (part.length < 5) return false;
  const digits = (part.match(/\d/g) ?? []).length;
  const letters = (part.match(/[a-z]/gi) ?? []).length;
  // Mixed letters and digits, e.g. `1abc23`, `a1b2c3d`; plain words with a trailing number are fine.
  if (digits >= 2 && letters >= 2 && !/^[a-z]+\d+$/i.test(part)) return true;
  // Atomic CSS-in-JS hashes: `1awozwy`.
  if (/^\d[a-z0-9]{5,}$/i.test(part) && letters >= 3) return true;
  // styled-components component ids: `bdVaJa`, `kXyzQw`.
  const inner = part.slice(1);
  return /^[a-z][a-zA-Z]{4,7}$/.test(part) && (inner.match(/[A-Z]/g) ?? []).length >= 2;
}

function isHashLike(text: string): boolean {
  const mixedCase = /[a-z]/.test(text) && /[A-Z]/.test(text.slice(1));
  const mixedDigits = /\d/.test(text) && /[a-z]/i.test(text) && !/^[a-z]+\d{1,2}$/i.test(text);
  return mixedCase || mixedDigits;
}

/** True for class names (and ids) minted by a build tool or CSS-in-JS runtime. */
export function isGeneratedClassName(name: string): boolean {
  if (GENERATED_CLASS.some((pattern) => pattern.test(name))) return true;
  // CSS modules: `Button_root__3xK2a`, `header__logo___2Hk9s`. BEM (`card__title`) has a plain word there.
  const suffix = /_{2,3}([a-zA-Z0-9-]{5,10})$/.exec(name)?.[1];
  if (suffix !== undefined && isHashLike(suffix)) return true;
  return name.split(/[-_]+/).some(looksRandom);
}

/** True for ids that change between renders or builds. */
export function isGeneratedId(id: string): boolean {
  return /^(:r|radix-|headlessui-|ember\d|mui-\d|react-aria|mat-|cdk-|__)/.test(id) || /\d{4,}/.test(id) || isGeneratedClassName(id);
}

function isSimpleIdent(name: string): boolean {
  return /^[a-zA-Z_][\w-]*$/.test(name);
}

export function escapeIdent(ident: string): string {
  return ident.replace(/^(\d)/, '\\3$1 ').replace(/[^\w- -￿\\ ]/g, '\\$&');
}

export function attributeSelector(name: string, value: string): string {
  return `[${name}="${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\a ')}"]`;
}

/** Classes fit for a selector: hand-written, plain identifiers, logo-ish ones first. */
export function stableClasses(classes: readonly string[]): string[] {
  const usable = classes.filter((name) => isSimpleIdent(name) && !isGeneratedClassName(name));
  return [...usable.filter((name) => LOGO_WORD.test(name)), ...usable.filter((name) => !LOGO_WORD.test(name))];
}

function shortAttribute(node: SelectorNode, name: string, max = 60): string | null {
  const value = node.attributes[name];
  return value !== undefined && value !== '' && value.length <= max ? attributeSelector(name, value) : null;
}

/** Ways to name the target itself, most stable first. */
export function targetSegments(node: SelectorNode): string[] {
  const out: string[] = [];
  if (node.id !== undefined && !isGeneratedId(node.id)) out.push(`#${escapeIdent(node.id)}`);
  for (const name of ['data-testid', 'data-test', 'data-qa']) {
    const attr = shortAttribute(node, name);
    if (attr) out.push(`${node.tag}${attr}`);
  }
  const classes = stableClasses(node.classes);
  for (const name of classes.filter((c) => LOGO_WORD.test(c))) out.push(`${node.tag}.${name}`);
  // Never `alt` or `src`: the logo swap rewrites them, and the slot must keep matching its element.
  for (const name of ['aria-label', 'rel', 'sizes', 'type']) {
    const attr = shortAttribute(node, name);
    if (attr) out.push(`${node.tag}${attr}`);
  }
  for (const name of classes.filter((c) => !LOGO_WORD.test(c)).slice(0, 2)) out.push(`${node.tag}.${name}`);
  out.push(node.tag);
  return out;
}

/** The best stable name for an ancestor, or null when it has none worth anchoring on. */
export function anchorSegment(node: SelectorNode): string | null {
  if (node.id !== undefined && !isGeneratedId(node.id)) return `#${escapeIdent(node.id)}`;
  if (node.attributes['role'] === 'banner') return '[role="banner"]';
  if (SEMANTIC_TAGS.has(node.tag)) return node.tag;
  if (node.tag === 'a' && node.attributes['href'] === '/') return 'a[href="/"]';
  const label = node.tag === 'a' ? shortAttribute(node, 'aria-label') : null;
  if (label) return `a${label}`;
  const testId = shortAttribute(node, 'data-testid');
  if (testId) return testId;
  const classes = stableClasses(node.classes);
  const logo = classes.find((name) => LOGO_WORD.test(name));
  if (logo !== undefined) return `.${logo}`;
  return classes[0] !== undefined && !/^(flex|grid|container|row|col|wrapper|inner|d-|w-|h-|p-|m-)/.test(classes[0]) ? `${node.tag}.${classes[0]}` : null;
}

/** A child-combinator path from the nearest stable id (or the root) down to the target. */
export function structuralSelector(path: readonly SelectorNode[]): string {
  const parts: string[] = [];
  for (const node of path) {
    if (node !== path[0] && node.id !== undefined && !isGeneratedId(node.id)) {
      parts.unshift(`#${escapeIdent(node.id)}`);
      return parts.join(' > ');
    }
    parts.unshift(node.tag === 'html' || node.tag === 'body' ? node.tag : `${node.tag}:nth-of-type(${node.nthOfType})`);
  }
  return parts.join(' > ');
}

/**
 * Builds a selector for `path[0]` and checks it. `matchesOnlyTarget` must
 * return true when a selector matches the target and nothing else. Prefers an
 * id, then attributes and hand-written classes anchored on semantic ancestors,
 * and falls back to a structural path. Null when nothing verifies.
 */
export function buildSelector(path: readonly SelectorNode[], matchesOnlyTarget: (selector: string) => boolean): string | null {
  const target = path[0];
  if (!target) return null;
  const verify = (selector: string): boolean => {
    try {
      return matchesOnlyTarget(selector);
    } catch {
      return false;
    }
  };
  const segments = targetSegments(target);
  // A bare tag may be unique today, but says nothing about the element: only use it under an anchor.
  for (const segment of segments) if (segment !== target.tag && verify(segment)) return segment;
  const anchors: { segment: string; depth: number }[] = [];
  path.slice(1).forEach((node, index) => {
    const segment = anchorSegment(node);
    if (segment !== null && anchors.length < 6) anchors.push({ segment, depth: index + 1 });
  });
  for (const segment of segments) {
    for (const anchor of anchors) {
      const selector = `${anchor.segment}${anchor.depth === 1 ? ' > ' : ' '}${segment}`;
      if (verify(selector)) return selector;
    }
  }
  for (const segment of segments) {
    for (let inner = 0; inner < anchors.length; inner++) {
      for (let outer = inner + 1; outer < anchors.length; outer++) {
        const selector = `${anchors[outer]?.segment ?? ''} ${anchors[inner]?.segment ?? ''} ${segment}`;
        if (verify(selector)) return selector;
      }
    }
  }
  const structural = structuralSelector(path);
  return verify(structural) ? structural : null;
}
