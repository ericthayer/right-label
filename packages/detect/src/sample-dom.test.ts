import { describe, expect, it } from 'vitest';
import { contextOf, variantOf } from './sample-dom.js';

function element(html: string): Element {
  const host = document.createElement('div');
  host.innerHTML = html;
  const first = host.firstElementChild;
  if (!first) throw new Error(html);
  return first;
}

describe('contextOf', () => {
  it('spots syntax highlighting', () => {
    for (const html of ['<pre></pre>', '<code></code>', '<span class="token keyword"></span>', '<span class="hljs-string"></span>', '<div class="shiki"></div>', '<div class="highlight"></div>', '<code class="language-ts"></code>']) {
      expect(contextOf(element(html), null, false), html).toBe('code');
    }
  });

  it('spots status UI by class, role, data attributes and destructive labels', () => {
    for (const html of ['<div class="alert alert-danger"></div>', '<p class="is-invalid"></p>', '<div role="alert"></div>', '<button data-variant="danger"></button>', '<span data-severity="warn"></span>', '<input aria-invalid="true">']) {
      expect(contextOf(element(html), null, false), html).toBe('status');
    }
    expect(contextOf(element('<button>Delete project</button>'), null, true)).toBe('status');
    expect(contextOf(element('<p>Delete project</p>'), null, false)).toBeNull();
  });

  it('leaves ordinary elements alone and inherits a parent context', () => {
    for (const html of [
      '<button class="btn btn-primary">Save</button>',
      '<a class="information">Docs</a>',
      '<div data-state="open"></div>',
      '<button class="bg-primary aria-invalid:border-destructive data-[variant=danger]:bg-red-600 dark:hljs-x">Go</button>',
    ]) {
      expect(contextOf(element(html), null, true), html).toBeNull();
    }
    expect(contextOf(element('<span></span>'), 'code', false)).toBe('code');
  });
});

describe('variantOf', () => {
  it('spots severity and palette variants that are not a brand role', () => {
    for (const html of [
      '<button class="p-button p-button-help">Help</button>',
      '<button class="p-button p-button-contrast">Go</button>',
      '<button class="btn--help">Go</button>',
      '<button class="ui purple button">Go</button>',
      '<button data-p-severity="help">Help</button>',
      '<div data-palette="pink"></div>',
      '<div data-color-palette="cyan"></div>',
    ]) {
      expect(variantOf(element(html), false), html).toBe(true);
    }
  });

  it('leaves brand roles, styles and ordinary classes alone, and inherits a parent variant', () => {
    for (const html of [
      '<button class="p-button">Save</button>',
      '<button class="p-button p-button-secondary" data-p-severity="secondary">Go</button>',
      '<button data-palette="primary">Go</button>',
      '<button class="ui primary button">Go</button>',
      '<a class="helpful text-purple-600 bg-blue-500 hover:purple">Docs</a>',
      '<button data-variant="outline">Go</button>',
    ]) {
      expect(variantOf(element(html), false), html).toBe(false);
    }
    expect(variantOf(element('<span></span>'), true)).toBe(true);
  });
});
