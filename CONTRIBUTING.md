# Contributing to Right Label

## Setup

Node 22 or later and pnpm (the version is pinned in `package.json`; `corepack enable` picks it up).

```sh
pnpm install
pnpm test     # type-check and unit tests
pnpm build
```

## Pull request titles

Pull requests are squash-merged, so the PR title becomes the commit on `main`. Titles follow [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/):

```
type(scope): subject
```

- **type**: `feat`, `fix`, `perf`, `refactor`, `docs`, `test`, `build`, `ci`, `chore`, `style` or `revert`.
- **scope** (optional, lowercase): the package or app, such as `core`, `detect`, `runtime`, `server`, `cli`, `studio`, `extension`, `site` or `corpus`.
- **`!`** before the colon marks a breaking change, for example `feat(runtime)!: rename applyTheme options`.

Examples: `fix(detect): keep status colours out of brand roles`, `docs: add the CSP guide`, `ci: cache Playwright browsers`.

The **PR title** check (`.github/workflows/pr-title.yml`) enforces this. If it fails, edit the title; the check runs again. To try a title locally:

```sh
node .github/scripts/check-pr-title.mjs "feat(runtime): add x"
```

Commit messages inside a branch are not checked, since only the PR title reaches `main`.

## Changesets

Versions and changelogs are managed with [Changesets](https://changesets.dev). A changeset is a small Markdown file in `.changeset/` that says which packages a change releases, the bump type, and the text that goes into `CHANGELOG.md`.

**Add a changeset when a PR changes the behaviour or API of a published package** (`packages/*`). Skip it for changes that do not reach users of the packages: tests, CI, docs in `docs/`, `apps/*` and `tools/*`.

```sh
pnpm changeset
```

Pick the packages, the bump type and write a summary for the people who use the package (what changed and what they need to do, not how it was implemented). Commit the generated file with your PR. One PR can hold several changesets.

Bump types while we are on 0.x:

- `patch`: bug fixes and internal changes users can see.
- `minor`: new features, and breaking changes (call them out in the summary).
- `major`: reserved for 1.0.0.

All published packages (`@right-label/core`, `detect`, `runtime`, `server`, `cli`, `studio`) are versioned together (`fixed` in `.changeset/config.json`): a changeset for any one of them moves all six to the same version, so the pilot only has to know one version number. The private workspaces (`apps/extension`, `apps/site`, `tools/corpus`) are never versioned or published.

`pnpm changeset status` shows what the pending changesets would release.

## How releases happen

The **Release** workflow (`.github/workflows/release.yml`) runs on every push to `main`:

1. If `main` has changesets, it opens or updates a PR titled **chore: version packages**. That PR bumps the versions, writes each package's `CHANGELOG.md` and deletes the changesets it used. It is updated as more changes land.
2. Merging the version PR is the release decision.
3. Publishing to the registry runs after that merge, **but only when the repository variable `NPM_PUBLISH` is `true`**. It is not set yet, so nothing is published; the registry, authentication and provenance setup are still to be decided (roadmap M3-2). When it is enabled, the publish job builds, tests, packs and publishes with npm provenance, then pushes `@right-label/<package>@<version>` tags and GitHub releases.

To version locally (for example to preview the changelog) run `pnpm version-packages`, but do not commit the result; the workflow owns version bumps.
