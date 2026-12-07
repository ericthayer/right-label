import { describe, expect, it } from 'vitest';
import { probePage } from './probe.js';

function page(css: string, body: string): Document {
  document.head.innerHTML = `<style>${css}</style>`;
  document.body.innerHTML = body;
  return document;
}

describe('probePage', () => {
  it('reports declared values per exact scope, including selector lists', async () => {
    const root = page(':root { --primary: #2563eb; } .dark, .theme-x { --primary: #1e40af; } .btn { color: #1d4ed8; }', '');
    const probe = await probePage(root, {
      variables: [
        { name: '--primary', scope: ':root' },
        { name: '--primary', scope: '.dark' },
        { name: '--missing', scope: ':root' },
      ],
      selectors: [],
    });
    expect(probe.variables.map((v) => v.values)).toEqual([['#2563eb'], ['#1e40af'], []]);
    expect(probe.colors).toEqual(expect.arrayContaining(['#2563eb', '#1e40af', '#1d4ed8']));
  });

  it('counts selector matches and flags invalid selectors', async () => {
    const root = page('', '<header><img class="logo" alt=""></header><i class="x"></i><i class="x"></i>');
    const probe = await probePage(root, { variables: [], selectors: ['img.logo', '.x', '.none', 'a[b'] });
    expect(probe.slots.map((s) => s.matches)).toEqual([1, 2, 0, -1]);
  });
});
