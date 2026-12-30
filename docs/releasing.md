# Releasing to npm

Decision (2026-12-13): the six packages are published **publicly on npm** under the `@right-label` scope, owned by the npm account `ethayer594`.

Releases run from `.github/workflows/release.yml` (Changesets; see CONTRIBUTING.md, "How releases happen"). Publishing is gated on the repository variable `NPM_PUBLISH`.

## One-time setup (maintainer)

npm only lets you add a trusted publisher to a package that already exists, so the first release uses a short-lived token and every later release uses OIDC trusted publishing.

1. **Create the npm organization `right-label`** (free plan, public packages) while signed in as `ethayer594`: npmjs.com → avatar → *Add Organization*. This reserves the `@right-label` scope.
2. **Create a granular access token** on npmjs.com (*Access Tokens* → *Generate New Token* → *Granular*):
   - Permissions: *Read and write*, scoped to the `@right-label` organization.
   - Expiration: 7 days.
   - Leave *Bypass two-factor authentication* on for this token, or CI cannot publish.
3. **Protect `main`:** *Settings → Rules → Rulesets* → new branch ruleset for `main`: require a pull request and passing checks, and block force pushes. Whoever can push to `main` can publish.
4. **Create the `npm` environment:** *Settings → Environments → New environment* → `npm`:
   - *Required reviewers*: yourself, so every publish waits for your approval.
   - *Deployment branches*: `main` only.
   - *Environment secrets*: `NPM_TOKEN` = the token. **Not a repository secret**: any workflow on any branch can read those, which skips the approval.
5. **Turn publishing on:** *Settings → Secrets and variables → Actions → Variables*: `NPM_PUBLISH` = `true`.
6. **Merge the "chore: version packages" PR.** The release workflow then builds, tests, packs and publishes all six packages with provenance, tags `@right-label/<package>@<version>` and creates GitHub releases.

## After the first release

7. For each package (`core`, `detect`, `runtime`, `server`, `cli`, `studio`), open npmjs.com → package → *Settings → Trusted publishing* and add a GitHub Actions publisher:
   - Owner `ericthayer`, repository `right-label`, workflow `release.yml`, environment `npm`.
8. In the same settings page, set *Publishing access* to "Require two-factor authentication and disallow tokens".
9. **Do not skip:** delete the `NPM_TOKEN` environment secret in GitHub and revoke the token on npmjs.com.

From then on, a release is: merge PRs that carry changesets → merge the "chore: version packages" PR → the workflow publishes.

## Checks already in place

- Actions are pinned to commit SHAs, and only the publish step sees the npm token.
- Every package has `repository` (with `directory`, needed for provenance), `publishConfig.access: public`, `files: ["dist"]`, `sideEffects: false`, LICENSE and README.
- `exports.test.ts` in each package pins the public export list (see docs/api.md).
- `npm pack --dry-run` ships only `dist/`, `LICENSE`, `README.md` and `package.json`.
