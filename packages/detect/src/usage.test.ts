import { describe, expect, it } from 'vitest';
import { sample } from './test-helpers.js';
import { aggregateUsage, brandWeight, entryArea } from './usage.js';

describe('aggregateUsage', () => {
  const usage = aggregateUsage(
    [
      sample({ background: 'rgb(255, 255, 255)', backgroundArea: 1000 }),
      sample({ background: 'rgb(13, 110, 253)', backgroundArea: 100, text: 'rgb(255, 255, 255)', textArea: 20, textBackground: 'rgb(13, 110, 253)', interactive: true }),
      sample({ background: '#0d6efd', backgroundArea: 50, interactive: true }),
      sample({ text: 'rgb(33, 37, 41)', textArea: 300, textBackground: 'rgb(255, 255, 255)', border: 'rgb(222, 226, 230)', borderArea: 10 }),
      sample({ background: 'rgba(0, 0, 0, 0)', backgroundArea: 500, text: 'not-a-colour', textArea: 5 }),
      sample({ backgroundImage: 'linear-gradient(rgb(255, 0, 0), rgb(0, 0, 255))', backgroundArea: 40 }),
    ],
    { background: 'rgb(255, 255, 255)', text: 'rgb(33, 37, 41)' },
  );

  it('sums area per canonical colour and ignores transparent or unparseable values', () => {
    expect([...usage.entries.keys()].sort()).toEqual(['#0000ff', '#0d6efd', '#212529', '#dee2e6', '#ff0000', '#ffffff']);
    expect(usage.entries.get('#0d6efd')).toMatchObject({ backgroundArea: 150, interactiveBackgroundArea: 150 });
    expect(usage.entries.get('#ffffff')).toMatchObject({ backgroundArea: 1000, textArea: 20, interactiveTextArea: 20 });
    expect(usage.entries.get('#dee2e6')?.borderArea).toBe(10);
    expect(usage.entries.get('#ff0000')?.backgroundArea).toBe(20);
  });

  it('records what is written on each background', () => {
    expect([...(usage.onColor.get('#0d6efd') ?? [])]).toEqual([['#ffffff', 20]]);
    expect([...(usage.onColor.get('#ffffff') ?? [])]).toEqual([['#212529', 300]]);
  });

  it('keeps the page colours', () => {
    expect(usage.pageBackground?.hex).toBe('#ffffff');
    expect(usage.bodyText?.hex).toBe('#212529');
    expect(aggregateUsage([], { background: null, text: null })).toMatchObject({ pageBackground: null, bodyText: null });
  });

  it('weights interactive use above plain area', () => {
    const blue = usage.entries.get('#0d6efd');
    if (!blue) throw new Error('missing entry');
    expect(entryArea(blue)).toBe(150);
    expect(brandWeight(blue)).toBe(450);
  });
});

describe('status and code contexts', () => {
  it('do not count as controls', () => {
    const usage = aggregateUsage(
      [
        sample({ background: 'rgb(219, 40, 40)', backgroundArea: 4000, text: 'rgb(255, 255, 255)', textArea: 800, interactive: true, context: 'status' }),
        sample({ text: 'rgb(207, 34, 46)', textArea: 600, interactive: true, context: 'code' }),
        sample({ background: 'rgb(219, 40, 40)', backgroundArea: 4000, interactive: true }),
      ],
      { background: null, text: null },
    );
    expect(usage.entries.get('#db2828')).toMatchObject({ interactiveBackgroundArea: 4000, interactiveCount: 1, statusArea: 4000 });
    expect(usage.entries.get('#cf222e')).toMatchObject({ interactiveTextArea: 0, interactiveCount: 0, codeArea: 600 });
  });
});
