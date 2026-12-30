# Integration guide

How to add tenant branding to an existing product, in the order that finds
problems earliest. Each step links to the page with the full details. Runnable
Next.js, Angular and Nuxt versions of the result are in
[`examples/`](../examples/README.md).

| Step | Output | Who |
|---|---|---|
| 1. Check the fit | Known limits, before any code | Frontend |
| 2. Pin the token map | `token-map.json`, reviewed and committed | Frontend + design |
| 3. Store and validate themes | One `ThemeSpec` per tenant behind your API | Backend |
| 4. Render and apply | Tenant colors and logo from the first frame | Frontend + backend |
| 5. Add the studio | A branding section in settings | Frontend |
| 6. Gate CI | A deploy that breaks the map fails | Platform |
| 7. Roll out | A flag per tenant, and a way back | Product |

## 1. Check the fit

Open your product's busiest screen, signed in, and paste this into the DevTools
console. It reads the page, sends nothing anywhere, and prints only counts and
yes/no answers, so the output is safe to share.

```js
(() => {
  const all = (root) => [...root.querySelectorAll('*')].flatMap((el) => [el, ...(el.shadowRoot ? all(el.shadowRoot) : [])]);
  const elements = all(document);
  const sheets = [...document.styleSheets, ...document.adoptedStyleSheets];
  const readable = sheets.filter((s) => { try { return !!s.cssRules; } catch { return false; } });
  const css = readable.map((s) => [...s.cssRules].map((r) => r.cssText).join('\n')).join('\n');
  console.table({
    'dark mode (prefers-color-scheme)': /prefers-color-scheme:\s*dark/.test(css),
    'dark mode (class or attribute)': /(\.dark\b|\.[\w-]*(theme|mode)-dark\b|\.dark-(theme|mode)\b|\[data-[\w-]*(theme|mode|scheme)[^\]]*dark)/i.test(css),
    'open shadow roots': elements.filter((el) => el.shadowRoot).length,
    'iframes': elements.filter((el) => el.localName === 'iframe').length,
    'canvas elements (charts)': elements.filter((el) => el.localName === 'canvas').length,
    'elements with inline color styles': elements.filter((el) => /(color|background|border|fill|stroke)[\w-]*\s*:/.test(el.getAttribute('style') ?? '')).length,
    'stylesheets': sheets.length,
    'stylesheets the page cannot read': sheets.length - readable.length,
    'color variables declared': new Set(css.match(/--[\w-]+(?=:\s*(#|rgb|hsl|oklch))/g)).size,
    'header or banner landmark': !!document.querySelector('header, [role="banner"]'),
  });
})();
```

| Result | What it means |
|---|---|
| Dark mode is `true` | A theme holds **one** set of colors, used in both modes. Separate dark values are not supported yet (roadmap M2-4). Check the tenant's colors in both modes, or launch in light mode only. |
| Open shadow roots | CSS variables declared on the page inherit into shadow roots, so components built on them do follow the theme. Hard-coded colors and logos **inside** a shadow root are not reached yet (roadmap M2-3). |
| Iframes | Each iframe is its own page. Apply the theme inside the ones you own; third-party ones keep their colors. |
| Canvas elements | Pixels cannot be themed. Pass the tenant's colors to the chart library yourself. |
| Inline color styles | Never overridden, unless they use a mapped CSS variable. Move brand colors out of `style` attributes. |
| Stylesheets the page cannot read | Cross-origin, served without CORS. Their hard-coded colors are missed. Serve them with `Access-Control-Allow-Origin`, or from your own origin. |
| Few or no color variables | Theming relies on rewriting hard-coded colors, which happens only once the runtime loads (see [what is in the first paint](first-paint.md#what-is-in-the-first-paint)). |
| No header landmark | The header logo may be swapped on load instead of in the first frame. Wrapping the bar in `<header>` fixes it. |

If your app sends a Content Security Policy, read
[content-security-policy.md](content-security-policy.md) now: the server's
`<style>` needs your per-request nonce, and `img-src` must allow tenant logos.

## 2. Pin the token map

```sh
npm i -D @right-label/cli playwright && npx playwright install chromium
npx right-label scan https://staging.example.com/ https://staging.example.com/settings \
  --storage-state auth.json --out token-map.json
```

- Scan **staging, with a test account that holds no customer data**. `auth.json`
  holds live session cookies: keep it out of git and delete it afterward.
- Put the most representative screen first; the first page wins conflicts.
- Review the map with a designer. Remove any status or chart color that landed
  in a role, and keep one `header` logo slot with a stable selector.

The map describes your CSS (variable names, selectors, colors). It holds no
page text and no user data, but treat it like the rest of your private source.
Details: [pinned-maps.md](pinned-maps.md).

## 3. Store and validate themes

Store one `ThemeSpec` per tenant as JSON, and run `validateThemeSpec` from
`@right-label/server` on **every** save. The studio's own checks do not protect
your API. Never store the token map per tenant. Details:
[studio.md](studio.md#saving-themes-per-tenant).

## 4. Render and apply

On the server, put `renderThemeHead(spec, tokenMap, { nonce, baseUrl })` in
`<head>`. In the browser, call `applyTheme(spec, { tokenMap })` with the
**same** map. The runtime takes over from the server's style without a repaint.
Details: [first-paint.md](first-paint.md).

Skip both for a tenant without a theme, so those tenants get exactly the
product they have today.

If you cache HTML, vary the cache by tenant. A shared cache entry would show
one customer another customer's brand.

## 5. Add the studio

`<right-label-studio variant="embedded">` goes in the settings page, loaded
only there. Restrict saving to the role that may brand the tenant, on the
server. Details: [studio.md](studio.md).

## 6. Gate CI

```sh
npx right-label check "$PREVIEW_URL" "$PREVIEW_URL/settings" --map token-map.json --storage-state auth.json
```

Exit code 0 means the map still fits, 1 means it drifted, and 2 means the check
could not run. Run it on every pull request that can change CSS or the header.
Details: [pinned-maps.md](pinned-maps.md#4-check-in-ci).

## 7. Roll out

1. Put steps 4 and 5 behind a flag per tenant.
2. Brand an internal tenant first. Check sign-in, the busiest screen, forms
   with errors, dialogs, charts, and emails or PDF exports (which Right Label
   does not theme).
3. Check that error, warning and success colors did not change, and that text
   on brand colors is readable.
4. Turn it on for the first customers.

**Way back:** turn the flag off. Nothing in your CSS, markup or fonts was
changed, so the page returns to your own brand on the next load. Without a
reload, call `remove()` on the handle `applyTheme` returned.
