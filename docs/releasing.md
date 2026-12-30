# Releasing to npm

The packages are published **publicly on npm** by the npm account `ethayer594`: six under the `@right-label` scope, and `right-label`, which only runs `@right-label/cli`. They share one version number. First release: 0.1.0, 2026-12-30.

Releases run from `.github/workflows/release.yml` (Changesets; see CONTRIBUTING.md, "How releases happen"). Publishing is gated on the repository variable `NPM_PUBLISH`.

## Each release

1. Merge PRs that carry changesets. The workflow opens or updates the "chore: version packages" PR.
2. On that PR, click **Approve workflows to run**: a bot opened it, so CI waits for a maintainer. Repeat after every merge to `main` that updates it.
3. Merge it once CI passes. The workflow tests, builds and packs, then waits.
4. Open the run → **Review deployments** → `npm` → **Approve and deploy**. This publishes; a version number can never be reused.
5. Check that npm serves the new version of **every** package: `npm view <package> version`. New versions can take a few minutes: npm released the 0.1.0 packages one by one, 1 to 5 minutes after the publish. If one is still missing after that, look for it on npmjs.com → account settings → **Staged Packages** and approve it. Until all are out, packages that depend on the missing one do not install.

## Adding a package

A package must exist on npm before it can have a trusted publisher, so publish its first version by hand, **before** the release that includes it:

1. `pnpm --filter <package> pack`, then `npm publish <tarball> --access public` with two-factor authentication. Leave `provenance` out of its `publishConfig`: npm can only create provenance in CI, and the workflow turns it on there.
2. npm shows a `0.0.0-stage` placeholder first and replaces it by itself within minutes; see step 5 above.
3. Set up its trusted publisher and publishing access as below.
4. Add it to `fixed` in `.changeset/config.json`.

## Settings

**npm, for every package** (npmjs.com → package → *Settings*):

- *Trusted publishing*: GitHub Actions, owner `ericthayer`, repository `right-label`, workflow `release.yml`, environment `npm`. Check **Allow `npm publish`** (the workflow runs it) and leave `npm dist-tag` unchecked. **A new trusted publisher expires unless a publish succeeds within 2 days**, so add them just before a release. npm does not check the values until then.
- *Publishing access*: "Require two-factor authentication and disallow tokens".

**GitHub:**

- *Rules → Rulesets*, `main`: require a pull request and passing checks, block force pushes. Whoever can push to `main` can publish.
- *Environments → `npm`*: required reviewer (a maintainer), deployments from `main` only. No npm token: 0.1.0 used a short-lived `NPM_TOKEN` because the packages did not exist yet; delete it and revoke it on npm once every package has a trusted publisher.
- *Secrets and variables → Actions → Variables*: `NPM_PUBLISH` = `true`.

## Checks already in place

- Actions are pinned to commit SHAs, and only the publish step sees the npm token.
- Every package has `repository` (with `directory`, needed for provenance), `publishConfig.access: public`, `files: ["dist"]`, `sideEffects: false`, LICENSE and README.
- `exports.test.ts` in each package pins the public export list (see docs/api.md).
- `npm pack --dry-run` ships only `dist/`, `LICENSE`, `README.md` and `package.json`.
