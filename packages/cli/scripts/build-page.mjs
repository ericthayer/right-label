// Bundles src/page/entry.ts (with detect and core inlined from source) into
// dist/page.js, the script `right-label` injects into the page under test.
// Run after `tsc -b` (root `pnpm build` does both).
import { mkdirSync } from 'node:fs';
import { chmod } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const here = path.dirname(fileURLToPath(import.meta.url));
const pkg = path.resolve(here, '..');
const packages = path.resolve(pkg, '..');
mkdirSync(path.join(pkg, 'dist'), { recursive: true });
await build({
  entryPoints: [path.join(pkg, 'src/page/entry.ts')],
  outfile: path.join(pkg, 'dist/page.js'),
  bundle: true,
  minify: true,
  format: 'iife',
  globalName: 'RightLabelCli',
  target: 'es2022',
  logLevel: 'warning',
  alias: {
    '@right-label/core': path.join(packages, 'core/src/index.ts'),
    '@right-label/detect': path.join(packages, 'detect/src/index.ts'),
  },
});
await chmod(path.join(pkg, 'dist/bin.js'), 0o755).catch(() => undefined);
