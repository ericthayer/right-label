---
"@right-label/core": patch
"@right-label/server": patch
"@right-label/cli": patch
---

Security review fixes. `sanitizeSvg`, `isSafeSvg` and `validateThemeSpec` reject SVG logos whose nested references would hang the browser, and no longer slow down on repeated DOCTYPEs. `renderThemeHead` output is safe as a `String.replace` replacement. The CLI strips terminal escapes and CI commands from its output and treats every non-global IPv6 address as private.
