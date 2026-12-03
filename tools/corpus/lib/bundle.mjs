// @ts-check
/** Bundles detect + core + runtime from source into one browser IIFE (`window.RightLabel`). */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';

/**
 * @param {string} repo  repository root
 * @param {string} outfile
 * @returns {string} bundle text
 */
export function buildBundle(repo, outfile) {
  const entry = [
    "export { detectWithReport } from '@right-label/detect';",
    "export { applyTheme } from '@right-label/runtime';",
  ].join('\n');
  const aliases = ['core', 'detect', 'runtime'].map(
    (name) => `--alias:@right-label/${name}=${path.join(repo, 'packages', name, 'src/index.ts')}`,
  );
  execFileSync(
    'pnpm',
    ['exec', 'esbuild', '--bundle', '--format=iife', '--global-name=RightLabel', '--target=chrome120', '--log-level=warning', `--outfile=${outfile}`, '--sourcefile=corpus-entry.ts', '--loader=ts', ...aliases],
    { cwd: repo, input: entry, stdio: ['pipe', 'inherit', 'inherit'] },
  );
  return readFileSync(outfile, 'utf8');
}
