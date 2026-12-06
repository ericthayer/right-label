// @ts-check
/**
 * Joins before/after screenshots into one downscaled side-by-side image.
 *
 *   node tools/corpus/shots.mjs <out-dir> id[:label] [id[:label] ...]
 *
 * Writes <out-dir>/<nn>-<id>-<label>.png (before left, after right, 50%).
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const { chromium } = createRequire(import.meta.url)('playwright');
const [target, ...items] = process.argv.slice(2);
if (!target || items.length === 0) {
  console.error('usage: node tools/corpus/shots.mjs <out-dir> id[:label] ...');
  process.exit(1);
}
mkdirSync(target, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1450, height: 480 }, deviceScaleFactor: 1 });
const img = (/** @type {string} */ id, /** @type {string} */ which) =>
  `data:image/png;base64,${readFileSync(path.join(here, 'out', id, `${which}.png`)).toString('base64')}`;
let n = 0;
for (const item of items) {
  const [id, label = 'pair'] = item.split(':');
  const cell = (/** @type {string} */ which) =>
    `<figure><figcaption>${id} — ${which}</figcaption><img src="${img(id, which)}"></figure>`;
  await page.setContent(
    `<style>body{margin:0;display:flex;gap:10px;background:#222;font:13px sans-serif;color:#eee}figure{margin:0}figcaption{padding:4px 6px}img{width:720px;height:450px;display:block}</style>${cell('before')}${cell('after')}`,
  );
  const file = path.join(target, `${String(++n).padStart(2, '0')}-${id}-${label}.png`);
  await page.screenshot({ path: file, fullPage: true });
  console.log(file);
}
await browser.close();
