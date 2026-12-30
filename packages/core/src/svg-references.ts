/**
 * How much an SVG draws once its internal references are followed.
 *
 * `<use href="#a">`, `mask="url(#a)"` and the like draw the target again at
 * every reference, so a few nested levels of ten references each turn 1 KB of
 * markup into millions of drawn elements and hang the browser: billion laughs
 * without entities. This counts those elements from the markup alone, in time
 * linear in the file size. It never undercounts on purpose: where it cannot
 * tell which elements a CSS rule matches, it assumes all of them.
 */

/** Elements an SVG may draw through references. Far above real logos, far below what slows a browser. */
export const MAX_REFERENCED_ELEMENTS = 10_000;

/** Longest chain of nested elements and references followed; also keeps the walk off the call stack limit. */
const MAX_CHAIN = 1_000;

const ANY = '*';
/** Applied per descendant, because the property inherits. Everything else applies once, to its own element. */
const INHERITED = /^(?:fill|stroke|marker(?:-start|-mid|-end)?)$/;
/** Resolved once per use and holding only color stops, so a reference costs nothing extra. */
const GRADIENTS: ReadonlySet<string> = new Set(['linearGradient', 'radialGradient']);

interface Edges {
  /** Ids drawn once for this element. */
  readonly once: string[];
  /** Ids drawn for this element and each of its descendants. */
  readonly inherited: string[];
}

export interface SvgNode extends Edges {
  readonly name: string;
  readonly children: SvgNode[];
  /** Selector keys that can match this element: `*`, its name, `.class` and `#id`, in lower case (quirks mode ignores case). */
  readonly keys: readonly string[];
}

const STRICT_URL = /url\(\s*(?:"#[^\s"'(){};/*]*"|'#[^\s"'(){};/*]*'|#[^\s"'(){};/*]*)\s*\)/gi;

/** Ids in `url(#…)`, or null when any `url(` is written in a way this module will not interpret. */
function urlIds(css: string): string[] | null {
  const found = css.match(STRICT_URL) ?? [];
  if (found.length !== (css.match(/url\(/gi)?.length ?? 0)) return null;
  return found.map((url) => url.slice(url.indexOf('#') + 1).replace(/["'\s)]+$/, ''));
}

export class SvgReferences {
  readonly #ids = new Map<string, SvgNode[]>();
  readonly #rules = new Map<string, Edges>();
  /** `mask: inherit` and `all: inherit` make every property behave as an inherited one. */
  #inheritsAll = false;
  #unreadable = false;

  /** Records an element. `attributes` are the kept ones, decoded. */
  add(name: string, attributes: ReadonlyArray<readonly [string, string]>, parent: SvgNode | undefined): SvgNode {
    const keys = [ANY, name.toLowerCase()];
    const node: SvgNode = { name, children: [], keys, once: [], inherited: [] };
    for (const [attribute, value] of attributes) {
      if (attribute === 'id') {
        keys.push(`#${value.toLowerCase()}`);
        const same = this.#ids.get(value);
        if (same) same.push(node);
        else this.#ids.set(value, [node]);
      } else if (attribute === 'class') {
        for (const token of value.split(/\s+/)) if (token !== '') keys.push(`.${token.toLowerCase()}`);
      } else if (attribute === 'href') {
        if (value.startsWith('#')) node.once.push(value.slice(1));
      } else if (attribute === 'style') {
        this.#declarations(value, node);
      } else {
        this.#declaration(attribute, value, node);
      }
    }
    parent?.children.push(node);
    return node;
  }

  /** Records the text of a kept `<style>`. */
  addStyle(css: string): void {
    if (/inherit/i.test(css)) this.#inheritsAll = true;
    if (!/url\(/i.test(css)) return;
    if (urlIds(css) === null) {
      this.#unreadable = true;
      return;
    }
    // Comments go; strings keep their text unless it could be mistaken for structure.
    const plain = css.replace(/\/\*[\s\S]*?(?:\*\/|$)|"([^"\n]*)"|'([^'\n]*)'/g, (_whole, double?: string, single?: string): string => {
      const text = double ?? single;
      if (text === undefined) return ' ';
      if (/[{};]|\/\*/.test(text)) this.#unreadable = true;
      return text;
    });
    if (/["']/.test(plain)) this.#unreadable = true;

    const open: string[] = [];
    let text = '';
    for (const token of plain.split(/([{}])/)) {
      if (token !== '{' && token !== '}') {
        text = token;
        continue;
      }
      const cut = token === '{' ? text.lastIndexOf(';') + 1 : text.length;
      this.#rule(open, text.slice(0, cut));
      if (token === '{') open.push(text.slice(cut).trim());
      else open.pop();
      text = '';
    }
    this.#rule(open, text);
  }

  /** Why the SVG rooted at `root` may not be drawn, or null when it is fine. */
  problem(root: SvgNode): string | null {
    if (this.#unreadable) return 'The SVG has url() references that cannot be checked.';
    // Each element, id and rule is costed once, so repeated ids and shared classes stay linear.
    const costs = new Map<SvgNode, number>();
    const idCosts = new Map<string, number>();
    const ruleCosts = new Map<Edges, { once: number; inherited: number }>();
    const active = new Set<SvgNode>();
    let problem: string | null = null;

    const idsCost = (ids: readonly string[]): number => {
      let sum = 0;
      for (const id of ids) {
        let known = idCosts.get(id);
        if (known === undefined) {
          known = 0;
          for (const target of this.#targets(id)) known += GRADIENTS.has(target.name) && target.once.length === 0 ? 1 : cost(target);
          idCosts.set(id, known);
        }
        sum += known;
      }
      return sum;
    };
    const ruleCost = (rule: Edges): { once: number; inherited: number } => {
      let known = ruleCosts.get(rule);
      if (!known) ruleCosts.set(rule, (known = { once: idsCost(rule.once), inherited: idsCost(rule.inherited) }));
      return known;
    };
    const cost = (node: SvgNode): number => {
      const known = costs.get(node);
      if (known !== undefined) return known;
      if (problem !== null) return 0;
      if (active.has(node)) {
        problem = 'The SVG has a reference that leads back to itself.';
        return 0;
      }
      if (active.size >= MAX_CHAIN) {
        problem = 'The SVG is too complex.';
        return 0;
      }
      active.add(node);
      let own = 1;
      for (const child of node.children) own += cost(child);
      let once = idsCost(node.once);
      let inherited = idsCost(node.inherited);
      for (const key of node.keys) {
        const rule = this.#rules.get(key);
        if (!rule) continue;
        const drawn = ruleCost(rule);
        once += drawn.once;
        inherited += drawn.inherited;
      }
      active.delete(node);
      const total = this.#inheritsAll ? (own + once) * (1 + once + inherited) : (own + once) * (1 + inherited);
      costs.set(node, total);
      return total;
    };

    const drawn = cost(root);
    if (problem !== null) return problem;
    let written = 0;
    const count = [root];
    for (let node = count.pop(); node !== undefined; node = count.pop()) {
      written++;
      count.push(...node.children);
    }
    return drawn - written > MAX_REFERENCED_ELEMENTS ? 'The SVG repeats its own parts too many times to draw safely.' : null;
  }

  /** Elements a fragment can name. Browsers also try the percent-decoded form. */
  #targets(id: string): readonly SvgNode[] {
    const direct = this.#ids.get(id) ?? [];
    if (!id.includes('%')) return direct;
    try {
      const decoded = decodeURIComponent(id);
      return decoded === id ? direct : [...direct, ...(this.#ids.get(decoded) ?? [])];
    } catch {
      return direct;
    }
  }

  #declarations(css: string, edges: Edges): void {
    for (const declaration of css.replace(/\/\*[\s\S]*?(?:\*\/|$)/g, ' ').split(';')) {
      const colon = declaration.indexOf(':');
      if (colon !== -1) this.#declaration(declaration.slice(0, colon).trim().toLowerCase(), declaration.slice(colon + 1), edges);
      else if (/url\(/i.test(declaration)) this.#unreadable = true;
    }
  }

  #declaration(property: string, value: string, edges: Edges): void {
    if (/inherit/i.test(value)) this.#inheritsAll = true;
    if (!/url\(/i.test(value)) return;
    const ids = urlIds(value);
    // A custom property can carry the reference to any other property through var().
    if (ids === null || property.startsWith('--')) this.#unreadable = true;
    else (INHERITED.test(property) ? edges.inherited : edges.once).push(...ids);
  }

  /** Files the declarations of one block under every selector key they may apply to. */
  #rule(open: readonly string[], declarations: string): void {
    if (!/url\(/i.test(declarations)) return;
    const edges: Edges = { once: [], inherited: [] };
    this.#declarations(declarations, edges);
    const keyframes = open.some((prelude) => /^@(?:-webkit-)?keyframes/i.test(prelude));
    const selector = keyframes ? undefined : open.filter((prelude) => !prelude.startsWith('@')).at(-1);
    for (const key of selectorKeys(selector)) {
      let rule = this.#rules.get(key);
      if (!rule) this.#rules.set(key, (rule = { once: [], inherited: [] }));
      rule.once.push(...edges.once);
      rule.inherited.push(...edges.inherited);
    }
  }
}

/** One key per selector in the list, never narrower than the selector itself. */
function selectorKeys(selector: string | undefined): ReadonlySet<string> {
  if (selector === undefined || /[&()[\]|]/.test(selector)) return new Set([ANY]);
  const keys = new Set<string>();
  for (const part of selector.toLowerCase().split(',')) {
    const last = part.trim().split(/[\s>+~]+/).at(-1) ?? '';
    const compound = last.replace(/:.*$/, '');
    keys.add(/[.#][^.#]+$/.exec(compound)?.[0] ?? (/^[a-z][\w-]*$/.test(compound) ? compound : ANY));
  }
  return keys;
}
