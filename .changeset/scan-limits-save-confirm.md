---
"@right-label/cli": patch
"@right-label/studio": patch
---

`right-label scan` and `check` stop with exit code 2 when a page stops answering, instead of hanging, and each stylesheet download has a hard time limit. The studio's `studio_save_theme` tool for AI agents now asks the person, and saves only when they press Save theme.
