// Checks that a pull request title follows Conventional Commits
// (https://www.conventionalcommits.org/en/v1.0.0/). PRs are squash-merged, so
// the title becomes the commit subject on main.
//
// Usage: PR_TITLE="feat(runtime): add x" node .github/scripts/check-pr-title.mjs
//        node .github/scripts/check-pr-title.mjs "feat(runtime): add x"
// Exits 0 when the title is valid, 1 otherwise. No dependencies.

export const TYPES = [
  'feat',
  'fix',
  'perf',
  'refactor',
  'docs',
  'test',
  'build',
  'ci',
  'chore',
  'style',
  'revert',
];

// type, optional (scope), optional "!" for a breaking change, ": ", then a
// subject that does not start with a space.
const PATTERN = new RegExp(`^(${TYPES.join('|')})(\\([a-z0-9][a-z0-9._/-]*\\))?!?: \\S.*$`);

export function checkTitle(title) {
  const trimmed = (title ?? '').trim();
  if (trimmed === '') return 'The title is empty.';
  // GitHub's own revert PRs: `Revert "feat: x"`.
  if (/^Revert ".+"$/.test(trimmed)) return null;
  if (!PATTERN.test(trimmed)) {
    return (
      `"${trimmed}" is not a Conventional Commits title.\n` +
      'Expected `type(scope): subject` or `type: subject`, with an optional `!` before the colon for a breaking change.\n' +
      `Types: ${TYPES.join(', ')}. Scope is optional, lowercase, e.g. runtime, detect, cli, studio, server, core, extension, site.\n` +
      'Example: `fix(detect): keep status colours out of brand roles`'
    );
  }
  return null;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const title = process.argv[2] ?? process.env.PR_TITLE;
  const error = checkTitle(title);
  if (error) {
    console.error(error);
    console.error('\nEdit the pull request title; this check runs again on edit. See CONTRIBUTING.md.');
    process.exit(1);
  }
  console.log(`OK: ${title.trim()}`);
}
