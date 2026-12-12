#!/usr/bin/env node
/**
 * Builds the published packages and packs them into examples/.packs/ as
 * tarballs, so the examples can `npm install` them before they are on npm
 * (roadmap M3-2). pnpm rewrites `workspace:*` to real versions when packing,
 * which plain `file:../../packages/x` links cannot do.
 *
 *   pnpm install && node examples/pack.mjs
 *
 * Each example's package.json lists every tarball it needs, including the
 * transitive ones (core, detect), so npm never asks the registry for them.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, '..');
const out = join(here, '.packs');
const PACKAGES = ['core', 'detect', 'runtime', 'server'];

const run = (cmd, args, cwd = repo) => execFileSync(cmd, args, { cwd, stdio: 'inherit' });

run('pnpm', ['exec', 'tsc', '-b', ...PACKAGES.map((name) => `packages/${name}`)]);
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
for (const name of PACKAGES) {
  run('pnpm', ['pack', '--pack-destination', out], join(repo, 'packages', name));
}
// Version-free names, so the examples' package.json survive version bumps.
for (const file of readdirSync(out)) {
  const match = /^right-label-([a-z]+)-.*\.tgz$/.exec(file);
  if (match) renameSync(join(out, file), join(out, `${match[1]}.tgz`));
}
console.log(`Packed ${PACKAGES.join(', ')} into ${out}`);
