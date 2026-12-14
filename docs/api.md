# API reference

The public API of every Right Label package, frozen for the first release
(roadmap M2-1). Anything not listed here is internal, even when it can be
imported.

- [Stability promise](#stability-promise)
- [`@right-label/core`](#right-labelcore): schema, validation, colour, the CSS compiler
- [`@right-label/detect`](#right-labeldetect): reads a live page's colour tokens and logos
- [`@right-label/runtime`](#right-labelruntime): applies a theme; `<right-label-theme>`
- [`@right-label/server`](#right-labelserver): the theme in the first HTML response; validation for your API
- [`@right-label/studio`](#right-labelstudio): the theme editor, `<right-label-studio>`
- [`@right-label/cli`](#right-labelcli): `right-label scan` / `check`
- [Internal exports](#internal-exports)

All packages are ES modules with TypeScript types, `"sideEffects": false`
(importing defines nothing; call `defineThemeElement()` /
`defineStudioElement()` to register the custom elements) and MIT licensed.

## Stability promise

| Phase | Versions | Rule |
|---|---|---|
| Pilot | `0.x` | A breaking change bumps the minor version (`0.3` → `0.4`) and is listed in the changelog with a migration note. Patch releases (`0.3.1`) never break. |
| After the pilot | `1.0` and up | [Semantic versioning](https://semver.org): breaking changes only in a major release. |

**Covered** (changing these is breaking): every export listed on this page
(name, signature, behaviour as documented); the `ThemeSpec` and `TokenMap`
JSON formats (`SCHEMA_VERSION`); custom element tag names, attributes,
properties, methods, events and event `detail`; the studio's `--rl-*` custom
properties and `actions` slot; the CLI's commands, flags, exit codes and
`check --json` shape; the `path` values that `validateThemeSpec` reports.

**Not covered**: anything marked `@internal` (see [Internal exports](#internal-exports));
the `@right-label/runtime/logo` subpath; the exact CSS text that
`compileTheme` and the server emit (it is deterministic for a given version,
not across versions); human-readable messages (`validateThemeSpec` messages,
contrast notices, CLI output text); what detection finds on a given page
(heuristics improve in minor releases); the studio's internal markup and
shadow DOM.

**Security exception**: the logo policy and `validateThemeSpec` may tighten in
a minor release when that closes a security hole. The changelog says so, and
`docs/logo-safety.md` explains how to bring stored specs back within the
policy.

---

## `@right-label/core`

Theme schema, validation, colour maths and the CSS compiler. Pure: no DOM, no
I/O. Runs in browsers, Node, Deno, Bun and edge runtimes.

```sh
npm i @right-label/core
```

### Types

| Type | Description |
|---|---|
| `ThemeSpec` | `{ version: 1; name: string; colors: Partial<Record<ColorRole, string>>; logos: Partial<Record<LogoSlotKind, LogoAsset>> }`. A brand's intent: colours by role, logos by slot, no host selectors. What you store per tenant. |
| `LogoAsset` | `{ src: string; alt?: string }`. `src` must meet the [logo policy](logo-safety.md). |
| `ColorRole` | `'primary' \| 'secondary' \| 'accent' \| 'surface' \| 'text'` |
| `LogoSlotKind` | `'header' \| 'favicon' \| 'other'` |
| `TokenMap` | `{ version: 1; pinned: boolean; roles: Partial<Record<ColorRole, RoleBinding>>; logoSlots: readonly LogoSlot[]; coverage?: number }`. How one host app expresses colour and where its logos are. Detected (auto mode) or committed (pinned mode, [pinned-maps.md](pinned-maps.md)). |
| `RoleBinding` | `{ source: string; variables: readonly VariableBinding[]; literals: readonly string[]; foreground?: string; foregroundVariables?: readonly VariableBinding[]; textOn?: readonly { text: string; background: string }[] }`. How one role appears on the host. `textOn` lists where the host writes the role as text (a colour of its ramp on the colour behind it, readable on the host); `compileTheme` keeps those pairs readable after mapping (see `ContrastWarning`). |
| `VariableBinding` | `{ name: string; scope: string; value: string; channel?: 'h' \| 's' \| 'l'; hostScope?: string }`. A custom property that carries a role's colour. `hostScope` marks a binding placed on a rule's selector rather than where the host declares the variable (a grey primary that is also the text colour); `right-label check` looks it up at `hostScope`. |
| `LogoSlot` | `{ kind: LogoSlotKind; selector: string; technique: LogoTechnique; width: number; height: number; matches?: number }`. Where a logo lives on the host. |
| `LogoTechnique` | `'img' \| 'inline-svg' \| 'background-image' \| 'link-icon' \| 'text'` |
| `LogoReplacement` | `{ slot: LogoSlot; asset: LogoAsset }` |
| `CompiledTheme` | `{ css: string; literals: Readonly<Record<string, string>>; logos: readonly LogoReplacement[]; warnings: readonly ContrastWarning[] }`. Output of `compileTheme`. |
| `ContrastWarning` | `{ role: ColorRole; foreground: string; background: string; ratio: number; required: number; fixed: boolean }`. A text/background pair the new colours put below the required contrast. Also reported, with `required: 3`, for a brand role's `textOn` pair the mapping makes unreadable (below 3:1 and to half or less of the host's); in `fix` mode the role's target moves, in lightness only, to the nearest shade that keeps its pairs readable. |
| `CompileOptions` | `{ minContrast?: number; contrastMode?: 'warn' \| 'fix'; important?: boolean }`. Defaults: 4.5, `'fix'`, false. |
| `ColorProperty` | One of `COLOR_PROPERTIES`. |
| `Oklch` | `{ l: number; c: number; h: number; alpha: number }`. A colour in OKLCH. |
| `ThemeSpecValidation` | `{ ok: true; spec: ThemeSpec; errors: [] } \| { ok: false; errors: readonly ThemeSpecError[] }` |
| `ThemeSpecError` | `{ path: string; message: string }`. `path` is dotted from the spec's root (`colors.primary`, `logos.header.src`); `''` for the value as a whole. |
| `LogoImageType` | `'image/png' \| 'image/jpeg' \| 'image/gif' \| 'image/webp' \| 'image/svg+xml'` |
| `LogoSrcResult` | `{ ok: true; src: string; removed: readonly string[] } \| { ok: false; problems: readonly string[] }` |
| `SvgSanitizeResult` | `{ ok: boolean; svg: string; removed: readonly string[]; problems: readonly string[] }` |
| `SvgCheckResult` | `{ ok: boolean; problems: readonly string[] }` |

### Constants

| Constant | Value and meaning |
|---|---|
| `SCHEMA_VERSION` | `1`. Version of the `ThemeSpec` and `TokenMap` formats. |
| `COLOR_ROLES` | `['primary', 'secondary', 'accent', 'surface', 'text']` |
| `LOGO_SLOT_KINDS` | `['header', 'favicon', 'other']` |
| `LOGO_TECHNIQUES` | `['img', 'inline-svg', 'background-image', 'link-icon', 'text']` |
| `COLOR_PROPERTIES` | The only CSS properties Right Label ever writes (colour, background, border, outline, fill, stroke, box-shadow and similar). Fonts, layout and behaviour are out of scope by construction. |
| `SERVER_STYLE_ATTRIBUTE` | `'data-right-label-ssr'`. Marks the server-rendered `<style>` that the runtime adopts. |
| `MAX_LOGO_BYTES` | `262144` (256 KB). Largest decoded logo file. |
| `MAX_LOGO_DIMENSION` | `2048`. Largest raster logo width or height in pixels. |
| `MAX_LOGO_SRC_LENGTH` | `786688`. Longest `LogoAsset.src` string. |
| `LOGO_IMAGE_TYPES` | The five accepted `data:` image types. |
| `MAX_THEME_NAME_LENGTH` | `200`. Longest `ThemeSpec.name` `validateThemeSpec` accepts. |
| `MAX_COLOR_LENGTH` | `100`. Longest colour string `validateThemeSpec` accepts. |
| `MAX_LOGO_ALT_LENGTH` | `300`. Longest `LogoAsset.alt` `validateThemeSpec` accepts. |

### Functions

| Function | Description |
|---|---|
| `validateThemeSpec(value: unknown): ThemeSpecValidation` | The gate for storing a spec: structure, readable colours, logo policy with content checks, string lengths, no unknown keys. Every problem with its path. Repairs nothing. See [Validating on the server](#validating-on-the-server). |
| `isThemeSpec(value: unknown): value is ThemeSpec` | Structural check only (types and known keys). Used by renderers; use `validateThemeSpec` before storing. |
| `isTokenMap(value: unknown): value is TokenMap` | Structural check for an untrusted token map. |
| `emptyThemeSpec(name?: string): ThemeSpec` | A spec with no colours or logos. `name` defaults to `'Untitled'`. |
| `compileTheme(spec: ThemeSpec, tokenMap: TokenMap, options?: CompileOptions): CompiledTheme` | Turns a spec and a map into override CSS, a colour table, logo replacements and contrast warnings. Treats both inputs as untrusted; output is deterministic. |
| `parseColor(input: string): Oklch \| null` | Parses hex, `rgb()`, `hsl()`, `hwb()`, `oklch()`, `oklab()`, `color(srgb …)`, `transparent` and named colours. `null` for anything that needs a cascade (`var()`, `color-mix()`, `currentColor`). |
| `toHex(color: Oklch): string` | Canonical lowercase `#rrggbb` or `#rrggbbaa`, gamut-mapped into sRGB. |
| `contrastRatio(a: Oklch, b: Oklch): number` | WCAG 2.x contrast ratio, 1 to 21. Alpha ignored. |
| `logoSrcProblem(src: unknown): string \| null` | Why a string is not an acceptable logo source (URL checks only), or `null`. |
| `isLogoSrc(src: unknown): src is string` | `logoSrcProblem(src) === null`. |
| `logoSrcProblems(src: unknown): string[]` | Every way `src` breaks the logo policy, decoded content included (size, image type, dimensions, SVG safety). |
| `sanitizeLogoSrc(src: unknown): LogoSrcResult` | Brings a logo within the policy where possible: an SVG `data:` URL is sanitised and re-encoded; anything else is checked as is. |
| `sanitizeSvg(input: string): SvgSanitizeResult` | Sanitises SVG markup against the allowlist ([logo-safety.md](logo-safety.md#svg-sanitiser)). |
| `isSafeSvg(text: string): SvgCheckResult` | Strict check: ok only when `sanitizeSvg` would remove nothing. |
| `svgDataUrl(svg: string): string` | A canonical base64 `data:image/svg+xml` URL for SVG markup. |

### Validating on the server

Run `validateThemeSpec` in your API layer before you store a tenant's theme.
It is pure and synchronous, has no DOM dependency, and is also exported by
`@right-label/server`.

```ts
import { validateThemeSpec } from '@right-label/server'; // or '@right-label/core'

app.put('/api/tenants/:id/theme', async (req, res) => {
  const result = validateThemeSpec(req.body);
  if (!result.ok) return res.status(422).json({ errors: result.errors });
  await db.themes.upsert(req.params.id, result.spec);
  res.status(204).end();
});
```

A rejected spec answers, for example:

```json
{
  "errors": [
    { "path": "colors.primary", "message": "\"var(--brand)\" is not a colour Right Label can read. Use hex, rgb(), hsl(), hwb(), oklch(), oklab() or a CSS colour name; var(), color-mix() and currentColor are not accepted." },
    { "path": "logos.header.src", "message": "Logo URLs must use https: (got http:)." }
  ]
}
```

What it checks:

| Path | Rule |
|---|---|
| `''` | The value is a JSON object. |
| `version` | Exactly `SCHEMA_VERSION` (1). |
| `name` | A string of at most `MAX_THEME_NAME_LENGTH` characters, no control characters. May be empty. |
| `colors` | An object. |
| `colors.<role>` | `<role>` is one of `COLOR_ROLES`; the value is a string of at most `MAX_COLOR_LENGTH` characters that `parseColor` reads. |
| `logos` | An object. |
| `logos.<slot>` | `<slot>` is one of `LOGO_SLOT_KINDS`; the value is an object with only `src` and `alt`. |
| `logos.<slot>.src` | Present, and `logoSrcProblems` finds nothing: `https:` (or loopback `http:`), same-origin path, or a `data:` PNG, JPEG, GIF, WebP or SVG within `MAX_LOGO_BYTES` and `MAX_LOGO_DIMENSION`, really of that type, and for SVG passing `isSafeSvg`. |
| `logos.<slot>.alt` | Optional; a string of at most `MAX_LOGO_ALT_LENGTH` characters, no control characters. |
| any other key | Rejected (`fonts`, `__proto__`, …), so nothing beyond the v1 schema is stored. |

All problems are reported at once, in that order. `path` values are stable
(covered by semver); messages are written for the person who submitted the
theme and may be reworded in any release.

Every string is length-limited, so a valid spec is bounded: at most three
logos of `MAX_LOGO_SRC_LENGTH` characters each, plus short fields. Set your
request body limit before parsing. A theme saved from the studio stores one
uploaded logo (at most 256 KB, base64) as both header and favicon, about
700 KB of JSON at most, so a 1 MB limit fits every studio-made theme. Specs
written by hand with percent-encoded or non-ASCII logo sources can be several
MB; size the limit for what you accept.

`validateThemeSpec` repairs nothing. To accept an SVG logo with something
unsafe in it, run `sanitizeLogoSrc` on its `src` first and store the result.

---

## `@right-label/detect`

Reads a live document and describes how it expresses colour and where its
logos are. Browser only (needs the DOM and CSSOM). The runtime loads it on
demand in auto mode; pinned-mode apps never need it.

```sh
npm i @right-label/detect
```

| Export | Description |
|---|---|
| `detectTokenMap(root: Document, options?: DetectOptions): Promise<TokenMap>` | Scans the page and returns an unpinned token map. Never rejects. |
| `detectWithReport(root: Document, options?: DetectOptions): Promise<DetectionReport>` | As `detectTokenMap`, plus statistics on how much of the page was readable. Never rejects. |
| `detectLogoSlots(root: Document): readonly LogoSlot[]` | Logo candidates only, best first. |
| `DetectOptions` | `{ fetchStylesheet?: (href: string) => Promise<string> }`. Supplies the text of cross-origin stylesheets the page cannot read. |
| `DetectionReport` | `{ tokenMap: TokenMap; stats: DetectionStats }` |
| `DetectionStats` | `{ stylesheets; unreadableStylesheets; rules; colorVariables; sampledElements; truncated; cappedBindings; offHueVariables; nothingToTheme? }`. Counts from one run. `nothingToTheme` is present when no brand role (primary, secondary or accent) was found: `{ reason: 'neutral' \| 'unreachable'; colors: string[] }`, where `neutral` means the page paints no chromatic colour from its stylesheets and `unreachable` means its brand colours (`colors`) are set only by HTML attributes or inline styles, which a theme cannot override. |

---

## `@right-label/runtime`

Applies a theme to a live page: one constructable stylesheet for colours and
logos, plus the favicon `href` and logo accessible names. Keeps the theme on
through host re-renders. Browser only.

```sh
npm i @right-label/runtime
```

| Export | Description |
|---|---|
| `applyTheme(spec: ThemeSpec, options?: ApplyOptions): Promise<ThemeHandle>` | Applies `spec`; resolves once the first themed paint is in place. Adopts and removes a server-rendered `<style data-right-label-ssr>`. |
| `ApplyOptions` | `DetectOptions & { tokenMap?: TokenMap; root?: Document; observe?: boolean; nonce?: string }`. Without `tokenMap` the map is detected (auto mode). `observe` (default true) re-applies after host changes. `nonce` is for the `<style>` fallback in browsers without constructable stylesheets. |
| `ThemeHandle` | `{ tokenMap: TokenMap; warnings: readonly ContrastWarning[]; update(spec: ThemeSpec): void; remove(): void }`. `update` swaps the spec without re-detecting; `remove` restores the host's own branding. |
| `RightLabelThemeElement` | The class behind `<right-label-theme>`. `RightLabelThemeElement.tagName` is `'right-label-theme'`. |
| `defineThemeElement(registry?: CustomElementRegistry): void` | Registers `<right-label-theme>` (once; safe to call again). |

### `<right-label-theme>`

Declarative `applyTheme` for apps that prefer markup. Renders nothing (it sets
`hidden` on itself).

```html
<right-label-theme src="/api/tenant/theme.json" token-map="/token-map.json"></right-label-theme>
<script type="module">
  import { defineThemeElement } from '@right-label/runtime';
  defineThemeElement();
</script>
```

| Attribute | Meaning |
|---|---|
| `src` | URL of the tenant's `ThemeSpec` JSON. Changing it fetches and applies the new theme in place. Removing it removes the theme. |
| `token-map` | Optional URL of a pinned `TokenMap` JSON. Without it the map is detected. |
| `nonce` | CSP nonce, passed on as `ApplyOptions.nonce`. |

| Event | `detail` | When |
|---|---|---|
| `theme-applied` | `readonly ContrastWarning[]` | After each successful apply or update. |
| `theme-error` | the error | A fetch failed, or a response is not a `ThemeSpec` / `TokenMap`. |

Neither event bubbles: listen on the element. Removing the element from the
document removes the theme.

---

## `@right-label/server`

Renders the theme into `<head>` on the server, at the edge or at build time,
so the first paint is already branded; and validates themes for your API.
DOM-free and Node-free. Guide: [first-paint.md](first-paint.md).

```sh
npm i @right-label/server
```

| Export | Description |
|---|---|
| `renderThemeHead(spec: unknown, tokenMap: unknown, options?: ThemeHeadOptions): string` | One `<style data-right-label-ssr>` element to inline in `<head>`, or `''` when there is nothing to override or an input is malformed. Throws `TypeError` for a malformed nonce. |
| `renderThemeCss(spec: unknown, tokenMap: unknown, options?: ThemeCssOptions): string` | The stylesheet text only, for frameworks that render their own `<style>` (mark it with `SERVER_STYLE_ATTRIBUTE`). |
| `ThemeCssOptions` | `{ baseUrl?: string }`. The page URL, so relative logo sources resolve as the runtime resolves them. |
| `ThemeHeadOptions` | `ThemeCssOptions & { nonce?: string }`. CSP nonce, base64 or base64url. |
| `SERVER_STYLE_ATTRIBUTE` | Re-exported from core. |
| `validateThemeSpec`, `ThemeSpecValidation`, `ThemeSpecError`, `MAX_THEME_NAME_LENGTH`, `MAX_COLOR_LENGTH`, `MAX_LOGO_ALT_LENGTH` | Re-exported from core, so one package covers save and serve. See [Validating on the server](#validating-on-the-server). |

---

## `@right-label/studio`

The theme editor as a Web Component, for a product's settings page or a side
panel. Browser only. Embedding guide: [studio.md](studio.md).

```sh
npm i @right-label/studio
```

| Export | Description |
|---|---|
| `RightLabelStudioElement` | The class behind `<right-label-studio>`. `RightLabelStudioElement.tagName` is `'right-label-studio'`. |
| `defineStudioElement(registry?: CustomElementRegistry): void` | Registers `<right-label-studio>` (once; safe to call again). |
| `StudioVariant` | `'panel' \| 'embedded'` |
| `StudioEventMap` | `{ 'theme-change': ThemeChangeEvent; 'theme-save': ThemeSaveEvent; 'theme-export': ThemeExportEvent; 'logo-capture': LogoCaptureEvent }` |
| `StudioEventType` | `keyof StudioEventMap` |
| `ThemeChangeEvent`, `ThemeSaveEvent`, `ThemeExportEvent` | `CustomEvent<{ spec: ThemeSpec }>` |
| `LogoCaptureEvent` | `CustomEvent<null>` |
| `TOKEN_NAMES` | Names of the studio's design tokens; each is settable as `--rl-<name>`. |
| `TokenName`, `Palette` | A token name; a full set of token values. |
| `DARK`, `LIGHT` | The default palettes (`theme` unset and `theme="light"`). |

### `<right-label-studio>`

| Attribute | Property | Meaning |
|---|---|---|
| `variant` | `variant: StudioVariant` | `panel` (default): full-height side panel with a sticky footer and Export. `embedded`: a section inside a settings page; no Export, Save first. |
| `theme` | | `light` for the light palette; unset is dark. |
| `origin` | `origin: string` | The app being themed, shown in the panel header. |
| | `spec: ThemeSpec` | The theme being edited. Setting it does not fire `theme-change` and becomes the Reset point. An invalid value becomes `emptyThemeSpec()`. |
| | `tokenMap: TokenMap \| null` | The host's map: current colours, logo slots, coverage. Needed for contrast notices and the "Nothing to theme" notice (a map with no brand role). |
| | `currentLogoSrc: string \| null` | The host's own logo, for the "Current" tile. |
| | `canCapture: boolean` | Shows "Capture from site", which fires `logo-capture`. |
| | `status: string` | Text announced politely (e.g. "Theme saved."). |

| Method | Description |
|---|---|
| `showLogoError(message: string): void` | Shows an error under the logo section; `''` clears it. |
| `applyEdit(spec: ThemeSpec): void` | Edits the theme as the user would: fires `theme-change` and keeps the Reset point. For tools acting for the user, such as WebMCP. An invalid value is ignored. |
| `reset(): void` | Returns to the spec the host last set, as the Reset button does (fires `theme-change`). |

| Event | `detail` | When |
|---|---|---|
| `theme-change` | `{ spec }` | Every edit, at most once per animation frame. For live preview. |
| `theme-save` | `{ spec }` | The user pressed Save theme. The host validates and persists. |
| `theme-export` | `{ spec }` | The user pressed Export (panel variant). The host downloads or copies. |
| `logo-capture` | `null` | The user pressed Capture from site (only shown with `canCapture`). |

All four bubble and are `composed`.

| Slot | Content |
|---|---|
| `actions` | Extra host buttons in the footer. |

CSS: set any `--rl-<name>` from `TOKEN_NAMES` on the element or an ancestor to
restyle the editor. Other host page styles do not reach into its shadow DOM.

### `@right-label/studio/webmcp`

Exposes the studio to AI agents through [WebMCP](webmcp.md) where the browser
supports it; a no-op elsewhere. A separate entry, so pages that never register
tools never load it.

| Export | Description |
|---|---|
| `registerStudioTools(studio, options?: { signal?: AbortSignal }): Promise<ToolRegistration>` | Registers `studio_get_theme`, `studio_set_colors`, `studio_reset_theme`, `studio_save_theme` for one `<right-label-studio>`. Aborting `signal` unregisters them. |
| `studioTools(studio): WebMcpTool[]` | The same tools, unregistered, to combine with a host's own. |
| `studioSnapshot(studio): StudioSnapshot` | The studio's state as `studio_get_theme` returns it. |
| `registerTools(tools, options?: { doc?: Document; signal?: AbortSignal }): Promise<ToolRegistration>` | Registers any tools on the page's ModelContext. Failed tools are left out of `names`; never throws. |
| `getModelContext(doc?: Document): ModelContextLike \| null` | `document.modelContext`, else `navigator.modelContext` (early Chrome origin trial), else `null`. |
| `inputRecord(input: unknown): Record<string, unknown>` | Agent input as a plain object (parses JSON text from Chrome before 155). |
| `COLORS_SCHEMA`, `NAME_SCHEMA` | JSON Schemas for colour edits by role and a theme name. |
| `parseEdits(input): ParsedEdits`, `withEdits(spec, edits): ThemeSpec` | Validates `{ colors?, name? }` from an agent; applies it to a spec. |
| `ToolRegistration` | `{ supported: boolean; names: readonly string[]; dispose(): void }` |
| `WebMcpTool`, `ToolAnnotations`, `JsonSchema`, `ModelContextLike`, `StudioSnapshot`, `ColorEdits`, `ParsedEdits` | Types. |

---

## `@right-label/cli`

`right-label scan` writes a pinned token map from a running app;
`right-label check` fails CI when the app has drifted from it. The command
line is the main interface: `right-label --help` and
[pinned-maps.md](pinned-maps.md) cover commands, flags and exit codes. Node 20+, with Playwright as an optional peer
dependency.

```sh
npm i -D @right-label/cli playwright && npx playwright install chromium
```

Programmatic exports, for tools that read or write map files:

| Export | Description |
|---|---|
| `parseMapFile(text: string, path: string): MapFile` | Parses and validates map file text. Throws an `Error` with a readable message for invalid JSON, a non-map, or a map that is not pinned. |
| `readMapFile(path: string): Promise<MapFile>` | Reads and parses a map file. Same errors. |
| `serializeMap(map: TokenMap): string` | The map as the CLI writes it: 2-space JSON with a trailing newline. |
| `MapFile` | `{ tokenMap: TokenMap; check: CheckSettings }` |
| `CheckSettings` | `{ ignoreLiterals: readonly string[] }`. The optional `check` key in a map file. |
| `CheckSummary` | The shape of `right-label check --json`: `{ ok; errors; warnings; urls; map; findings: readonly Finding[] }`. |
| `Finding` | `{ severity: 'error' \| 'warning'; code: DriftCode; message: string; urls: readonly string[] }` |
| `DriftCode` | `'variable-missing' \| 'variable-changed' \| 'source-changed' \| 'logo-invalid' \| 'logo-missing' \| 'logo-ambiguous' \| 'new-literals' \| 'logo-resized' \| 'stale-literals' \| 'unreadable-stylesheets'` |
| `ExitCode` | `0 \| 1 \| 2`: ok, drift, usage or load error. |

---

## Internal exports

These are exported because Right Label's own packages share them. They are
marked `@internal` in their JSDoc, are not covered by the stability promise,
and may change or move in any release. Do not import them.

| Package | Internal |
|---|---|
| `@right-label/core` | `HEADER_LANDMARK`, `ACHROMATIC_CHROMA`, `clampToGamut`, `remapColor`, `ensureContrast`, `isSafeVariableName`, `isSafeScope`, `parseVariableValue`, `serializeValue`, `ValueFormat`, `ParsedValue`, `HSL_CHANNELS`, `HslChannel`, `channelOfName`, `channelStem`, `parseChannelValue`, `groupSplitChannels`, `ChannelGroup`, `serializeChannel`, `isStatusName`, `isStatusSelector`, `cssProblem`, `LOGO_DATA_URL`, `decodeDataUrl`, `rasterSize`, `logoBytesProblem`, `DecodedDataUrl`, `ImageSize` |
| `@right-label/runtime` | The whole `@right-label/runtime/logo` subpath (used by `@right-label/server`) |

Each package has an `exports.test.ts` that pins its runtime export list, so an
export cannot be added or removed without updating that test and this page.
