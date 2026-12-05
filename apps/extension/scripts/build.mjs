import { cp, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = `${root}dist`;

// Keep tsc's declaration output (dist/.types) out of the unpacked extension.
await rm(out, { recursive: true, force: true });
await cp(`${root}public`, out, { recursive: true });

await build({
  absWorkingDir: root,
  entryPoints: ['src/background.ts', 'src/sidepanel.ts'],
  outdir: out,
  bundle: true,
  format: 'esm',
  target: 'chrome116',
  minify: true,
});

// Content scripts are classic scripts, so this one bundle is an IIFE.
await build({
  absWorkingDir: root,
  entryPoints: ['src/content.ts'],
  outdir: out,
  bundle: true,
  format: 'iife',
  target: 'chrome116',
  minify: true,
});
