# Project guidance

- When changing existing code, remove dead code made obsolete by the change, including unused CSS selectors, event handlers, imports, and assets. Keep cleanup scoped to the changed area instead of doing unrelated rewrites.
- Keep every WealthNest UI icon path in `js/icons.js` and render icons through `icon(name)`. Add new icons to that registry instead of writing inline SVG paths in screens or components.
