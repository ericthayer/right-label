# Embedding the studio

`<right-label-studio>` is the theme editor: logo upload and five brand colors,
with live contrast checks. This guide puts it in your product's settings page
so each customer (tenant) can brand their own workspace, and covers how to
store and serve what they save. Reference for every property and event:
[api.md](api.md#right-labelstudio).

```sh
npm i @right-label/studio @right-label/runtime @right-label/server
```

## Quick start

```html
<section aria-labelledby="branding-heading">
  <h2 id="branding-heading">Branding</h2>
  <right-label-studio variant="embedded" theme="light"></right-label-studio>
</section>
```

```ts
import { defineStudioElement, type ThemeChangeEvent, type ThemeSaveEvent } from '@right-label/studio';
import { applyTheme } from '@right-label/runtime';
import tokenMap from './token-map.json'; // your pinned map (pinned-maps.md)

defineStudioElement();
const studio = document.querySelector('right-label-studio')!;
const saved = await fetch('/api/tenant/theme').then((r) => (r.ok ? r.json() : null));

studio.tokenMap = tokenMap;
if (saved) studio.spec = saved; // without one (or with an invalid one) the studio starts empty
studio.currentLogoSrc = '/static/logo.svg'; // your own logo, for the "Current" tile

// Live preview on the settings page itself.
const preview = await applyTheme(studio.spec, { tokenMap });
studio.addEventListener('theme-change', (event) => {
  preview.update((event as ThemeChangeEvent).detail.spec);
});

studio.addEventListener('theme-save', async (event) => {
  const { spec } = (event as ThemeSaveEvent).detail;
  const response = await fetch('/api/tenant/theme', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(spec),
  });
  if (response.ok) {
    studio.spec = spec; // the saved theme becomes the Reset point
    studio.status = 'Theme saved.';
    return;
  }
  const { errors } = await response.json();
  const logo = errors.find((e: { path: string }) => e.path.startsWith('logos.'));
  if (logo) studio.showLogoError(logo.message);
  studio.status = `Not saved: ${errors[0].message}`;
});
```

Import the studio only on the settings page (a dynamic `import()` is fine): the
rest of your app needs only the runtime.

## Variants

| `variant` | Use | Layout |
|---|---|---|
| `embedded` | A section of a settings page | Flows with the page, transparent background. Save comes first; Export is hidden. Section headings are level 3, so put an `h2` above the element. |
| `panel` (default) | A side panel or drawer that holds only the studio | Full height with a sticky footer: Reset, Export, Save theme. Section headings are level 2. |

`theme="light"` switches to the light palette; leave it unset for dark. Match
it to the page behind the element, because the embedded variant shows the
page's own background (see [accessibility](#accessibility)). To fit your
design system, set any `--rl-<name>` custom property (`TOKEN_NAMES` lists
them; `DARK` and `LIGHT` are the defaults) on the element or an ancestor:

```css
right-label-studio {
  --rl-primary-fill: #0b5cff;
  --rl-focus: #0b5cff;
}
```

## Properties

Set these as **properties**, not attributes (they take objects). Properties set
before `defineStudioElement()` runs are picked up when the element upgrades.

| Property | Type | Notes |
|---|---|---|
| `spec` | `ThemeSpec` | The tenant's saved theme. Setting it fires no event and makes it the Reset point. An invalid value becomes an empty theme. |
| `tokenMap` | `TokenMap \| null` | Your app's pinned map. It gives the studio your current colors, the coverage meter and contrast notices, and a "Nothing to theme" notice when it holds no primary, secondary or accent. Without it, colors can still be edited but nothing is checked. |
| `currentLogoSrc` | `string \| null` | Your own logo, shown as "Current" next to the tenant's. |
| `origin` | `string` | Shown in the panel header (reflects the `origin` attribute). Usually your product's name or host. |
| `variant` | `'panel' \| 'embedded'` | Reflects the `variant` attribute. |
| `canCapture` | `boolean` | Shows "Capture from site". Only useful when you can find a logo on a page the tenant points at (the Chrome extension does); leave it off in a settings page. |
| `status` | `string` | A polite live region. Use it to confirm saves and report failures. |

Method: `showLogoError(message)` shows a message under the logo section;
`showLogoError('')` clears it.

The `actions` slot adds your own buttons to the footer, for example a link to
your help center or a "Restore our default branding" action:

```html
<right-label-studio variant="embedded">
  <button slot="actions" type="button" id="remove-branding">Use default branding</button>
</right-label-studio>
```

## Events

All events bubble and are `composed`, so a listener on an ancestor works.
`detail.spec` is the whole theme, not a patch.

| Event | `detail` | Fired when | What the host does |
|---|---|---|---|
| `theme-change` | `{ spec }` | Every edit, at most once per animation frame | Preview: `handle.update(spec)` on a runtime handle. Do not save here. |
| `theme-save` | `{ spec }` | The user presses Save theme | Send it to your API, which validates and stores it. Then set `studio.spec = spec` and `studio.status`. |
| `theme-export` | `{ spec }` | The user presses Export (panel variant only) | Offer the JSON as a download or copy it. |
| `logo-capture` | `null` | The user presses Capture from site (only with `canCapture`) | Find a logo, run `sanitizeLogoSrc` on it, and set `studio.spec` with it in `logos.header` and `logos.favicon`. Report failures with `showLogoError`. |

Reset is handled inside the studio: it returns to the last `spec` you set and
fires `theme-change`, so your preview follows.

TypeScript: `addEventListener` is not overloaded for these names, so cast to
the event types (`ThemeChangeEvent`, `ThemeSaveEvent`, `ThemeExportEvent`,
`LogoCaptureEvent`) or index `StudioEventMap`, as in the quick start.

## Saving themes per tenant

### What to persist

Store **one `ThemeSpec` per tenant**, as JSON, exactly as `theme-save` gives it
and `validateThemeSpec` accepts it. That is the whole contract: a spec holds
brand intent only (colors by role, logos by slot) and no selectors of your
app, so it survives your deploys.

| Store | Where | Why |
|---|---|---|
| The tenant's `ThemeSpec` | Your database, keyed by tenant | The only per-tenant state. |
| Your own metadata (who saved it, when, a revision number) | Next to it, outside the spec | `validateThemeSpec` rejects keys outside the schema, so do not put them inside. |
| The token map | Your repository, one per app version ([pinned-maps.md](pinned-maps.md)) | It describes your app, not the tenant. Never store it per tenant. |

Do not store compiled CSS as the source of truth. It depends on the spec, the
map and the package version. Cache `renderThemeCss` output if you like, keyed
by tenant, spec revision, map version and `@right-label/server` version.

A spec looks like this:

```json
{
  "version": 1,
  "name": "Acme",
  "colors": { "primary": "#0b5cff", "accent": "#f97316" },
  "logos": {
    "header": { "src": "data:image/svg+xml;base64,PHN2Zy…", "alt": "Acme" },
    "favicon": { "src": "data:image/svg+xml;base64,PHN2Zy…" }
  }
}
```

### Validate on save

Validate in your API, every time. The studio sanitizes uploads, but your
endpoint accepts whatever a client sends.

```ts
import { validateThemeSpec } from '@right-label/server';

app.put('/api/tenant/theme', express.json({ limit: '1mb' }), async (req, res) => {
  const tenant = await requireBrandingAdmin(req); // your auth: who may brand this tenant
  const result = validateThemeSpec(req.body);
  if (!result.ok) return res.status(422).json({ errors: result.errors });
  await db.themes.upsert(tenant.id, { spec: result.spec, updatedBy: req.user.id, updatedAt: new Date() });
  res.status(204).end();
});
```

`errors` is a list of `{ path, message }`: `path` (`colors.primary`,
`logos.header.src`) is stable and fit for mapping to fields; `message` is a
sentence for the user. A 1 MB body limit fits every theme saved from the
studio ([api.md](api.md#validating-on-the-server) has the details and every
rule).

**Logos.** Uploaded logos arrive as `data:` URLs inside the spec. Storing them
inline is simplest. To serve them from your CDN instead, upload the decoded
file, replace `src` with its `https:` URL, then validate and store. Either way,
your CSP `img-src` must allow where logos load from (`data:` or the CDN).

**Reset to your branding.** Delete the tenant's row (or store
`emptyThemeSpec()`), and serve no theme.

**Upgrades.** A spec whose `version` is not the current `SCHEMA_VERSION` fails
validation. When a release changes the schema or tightens the logo policy, the
changelog says so; run `validateThemeSpec` over stored specs (or
`sanitizeLogoSrc` over their logos) as part of that upgrade.

### Serve it

Render the stored spec into the first HTML response so the page never flashes
your own brand, then let the runtime take over in the browser. Details:
[first-paint.md](first-paint.md).

```ts
import { renderThemeHead } from '@right-label/server';

const theme = await db.themes.get(tenant.id); // null when the tenant has none
const pageUrl = new URL(req.originalUrl, `https://${req.get('host')}`).href; // resolves relative logo paths
const head = theme ? renderThemeHead(theme.spec, tokenMap, { nonce: res.locals.cspNonce, baseUrl: pageUrl }) : '';
html = html.replace('</head>', () => `${head}</head>`); // a function, so `$` in the theme stays literal
```

In the browser, apply the same spec with the same pinned map, either from
script:

```ts
import { applyTheme } from '@right-label/runtime';
await applyTheme(spec, { tokenMap });
```

or declaratively, from a JSON endpoint that returns the tenant's stored spec:

```html
<right-label-theme src="/api/tenant/theme" token-map="/token-map.json"></right-label-theme>
```

Render the element only for tenants that have a theme. If the endpoint
answers with an error, the element fires `theme-error` and the page keeps your
own branding.

The runtime adopts the server's `<style>` and removes it once its own sheet is
in place, so nothing repaints. Serve the theme endpoint with
`Content-Type: application/json`, behind the same tenant authorization as the
rest of the app, and with a cache lifetime that matches how quickly a saved
theme must appear (the revision number makes a good `ETag`).

## Accessibility

The studio was audited against WCAG 2.2 AA; results, fixes and the open
screen-reader checks are in [accessibility.md](accessibility.md). As the host:

- Put a heading above the embedded studio (`h2`); its sections are level 3.
- Match `theme` to the page behind it. The embedded variant is transparent, and
  a dark studio on a light page (or the reverse) can fail contrast.
- Confirm saves and report failures through `studio.status` (a polite live
  region) and logo problems through `showLogoError` (an alert). The studio
  announces nothing after a successful upload or save on its own.
- One studio per page. Two give duplicate "Logo" and "Colors" regions.
- If you restyle it with `--rl-*`, keep text at 4.5:1, and control borders
  and the focus ring at 3:1, against their backgrounds.

## Content Security Policy

The studio works under a strict CSP; the full matrix is in
[content-security-policy.md](content-security-policy.md#studio). In short:

- `style-src`: nothing. Its styles are a constructable stylesheet in its
  shadow root.
- `img-src`: `data:` (uploaded logos are previewed as data URLs) and the
  origin of `currentLogoSrc`.
- `script-src`: wherever you serve the studio bundle.
- Trusted Types enforcement (`require-trusted-types-for 'script'`) is not
  supported: the studio fills its template through `innerHTML` from a
  constant string.

The live preview (runtime) and first paint (server) have their own rows in
that document; the server's `<style>` needs your per-request nonce.
