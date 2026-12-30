import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/** Runs the built files; `pnpm test` compiles them first. */
function runBin(pkg: string, ...args: string[]): { status: number | null; stdout: string; stderr: string } {
  const bin = join(process.cwd(), 'packages', pkg, 'dist/bin.js');
  const { status, stdout, stderr } = spawnSync(process.execPath, [bin, ...args], { encoding: 'utf8' });
  return { status, stdout, stderr };
}

describe('right-label', () => {
  it('passes arguments, output and exit codes through to @right-label/cli', () => {
    const help = runBin('right-label', '--help');
    expect(help.status).toBe(0);
    expect(help.stdout).toContain('right-label scan');
    expect(help).toEqual(runBin('cli', '--help'));
    const wrong = runBin('right-label', 'nonsense');
    expect(wrong.status).toBe(2);
    expect(wrong).toEqual(runBin('cli', 'nonsense'));
  });
});
