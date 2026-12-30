# WebMCP: Right Label for AI agents

[WebMCP](https://webmachinelearning.github.io/webmcp/) is a draft browser API
that lets a page offer **tools** to an AI agent running in the browser. Right
Label registers tools so an agent can read and edit a theme through the same
controls a person uses, and the person sees every change on screen.

## Status (December 2026)

| | |
|---|---|
| Spec | W3C Web Machine Learning Community Group draft. Not a W3C Standard. The 29 Dec 2026 draft replaces `modelContext` with `window.toolManager`, which Right Label **does not support yet**: a browser that ships only the new API registers no tools. |
| Chrome | Origin trial (from Chrome 149). The API is `document.modelContext`; early builds used `navigator.modelContext`. |
| Edge | Microsoft lists a WebMCP origin trial. |
| Firefox, Safari | No support. |

Everything here is feature-detected. Where the API is absent nothing
registers, no tool code downloads, and nothing else changes.

To try it on your own origin, enable WebMCP in Chrome (origin trial token
or the testing flag in `chrome://flags`) and use an agent or the Model Context
Tool Inspector extension.

## Studio tools

```ts
import { defineStudioElement } from '@right-label/studio';

defineStudioElement();
const studio = document.querySelector('right-label-studio')!;
if ('modelContext' in document || 'modelContext' in navigator) {
  const { registerStudioTools } = await import('@right-label/studio/webmcp');
  const tools = await registerStudioTools(studio);
  // later: tools.dispose()
}
```

| Tool | Does | Annotations |
|---|---|---|
| `studio_get_theme` | Theme name, colors per role, logo (data URLs summarized, never returned), what the host uses today per role, themeable coverage, contrast notices. | read-only, untrusted content |
| `studio_set_colors` | `{ colors?: { primary?, secondary?, accent?, surface?, text? }, name? }`. A color string sets, `null` clears. Fires `theme-change`, so your live preview follows. Returns the updated theme and contrast notices. | modifies, untrusted content |
| `studio_reset_theme` | Discards unsaved edits (same as Reset). | modifies, untrusted content |
| `studio_save_theme` | Asks the person to save: the studio's status line says so, and `theme-save` fires only when they press **Save theme**. Gives up after a minute. | consequential |

Logo upload is not a tool: logos go through the file picker and the logo
safety policy ([logo-safety.md](logo-safety.md)).

## Security

- Tool input is untrusted. Colors are parsed by core (no `var()`, no
  `url()`), unknown roles are rejected, and a rejected call changes nothing.
- An agent cannot save on its own; the confirmation is a press of the studio's
  button, not a promise by the agent. An agent that drives the mouse can still
  press it, as it can press anything.
- Save goes through your `theme-save` handler; server-side validation
  (`validateThemeSpec`) still applies.
- Tools are same-origin only (no `exposedTo`). The page's CSP is unaffected:
  no inline script, no `eval`.

## Landing page demo

The landing page (`apps/site`) registers `demo_list_customers`,
`demo_show_customer`, `demo_apply_colors` and `demo_detect_brand`, plus the
studio tools once "Build your own theme" is opened. They press the same
buttons a visitor does, so the status line announces each change.

## Not covered

- The runtime (`@right-label/runtime`) registers no tools. It runs inside
  your product; whether agents may theme it is your product's decision, and
  the first-paint budget leaves no room. Use `registerTools` from
  `@right-label/studio/webmcp` with your own tools if you want that.
- The Chrome extension: content scripts run in an isolated world and cannot
  register page tools.
