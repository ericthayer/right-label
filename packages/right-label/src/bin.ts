#!/usr/bin/env node
/**
 * `npx right-label` without anything installed fetches the package of this
 * name. It exists so that the name runs `@right-label/cli` and nobody else's code.
 */
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

// The dependency is pinned to the exact version, so its bin is always beside its entry.
const cli = pathToFileURL(createRequire(import.meta.url).resolve('@right-label/cli'));
await import(new URL('bin.js', cli).href);
