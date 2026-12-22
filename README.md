# WealthNest

**Track. Invest. Grow.** WealthNest is a local-first personal investment tracker by VISIRA. It is a manually updated Progressive Web App (PWA) built with vanilla HTML, CSS, and JavaScript modules. It does not connect to banks, execute trades, fetch live prices, or sync data between devices.

## Features

- Track investments across Stocks, Mutual Fund, Gold / Silver, Fixed Deposit, Recurring Deposit, PPF, EPFO, NPS, Bonds, LIC, Crypto, and Real Estate.
- Record transactions, review holdings and portfolio groups, and filter transaction history.
- Create reminders for due dates. Reminders appear inside the app and do not create transactions or send background notifications.
- Back up and restore local JSON data, and export transaction history as CSV.
- Optional app lock provides a privacy screen; it does not encrypt stored data.
- Install the PWA and use its cached app shell offline after the first successful load.

## Run locally

Serve this folder over localhost; do not open the HTML file directly. On Windows, run:

```powershell
.\serve-wealthnest.ps1
```

Or use Python:

```sh
python -m http.server 8000
```

Then open `http://localhost:8000` (or the URL printed by the Windows server script). PWA installation and service workers require localhost or HTTPS.

## Project structure

- `index.html` — PWA entry point.
- `wealthnest-app.html` — app shell, styles, and screen containers.
- `offline.html` — offline fallback page.
- `js/app.js` — UI rendering, navigation, event handling, and local app state.
- `js/icons.js` — shared inline SVG icon registry and reference to the master brand artwork.
- `wealthnest-logo.png` — master WealthNest logo artwork. `scripts/generate-icons.ps1` derives PWA, Apple touch, favicon SVG, and ICO assets from this image.
- `js/calculations.js`, `js/category-fields.js`, `js/reminders.js` — calculation, form-field, and reminder utilities.
- `js/backup.js`, `js/legacy-import.js`, `js/backup-folder.js` — backup, restore, export, and migration support.
- `js/pwa.js`, `js/service-worker.js`, `service-worker.mjs` — install/update behavior, caching, and offline support.
- `fonts/` — local font files; no remote font service is required.
- `tests/` — Node.js built-in test suite.

There is no React, Tailwind, or front-end bundler in this app. Runtime JavaScript modules are kept in `js/`.

## Data, privacy, and backups

App data is stored in browser local storage for the exact origin, including its hostname and port. Changing browser/device or clearing site data can remove access to that data. Download a JSON backup regularly and store it somewhere safe. Restoring replaces the current local data; export a backup first. CSV files are for reporting and cannot be restored into WealthNest.

Backup JSON files can contain private financial information. Do not commit them to a public repository or include them in a GitHub Pages deployment. The PIN is not encryption, and downloaded backups are unencrypted. WealthNest does not create automatic backup snapshots; use Device Backup to download or save a backup yourself. A snapshot created by an older version may remain in browser storage, but the current app does not read or update it.

## Valuations and projections

Values and transactions are entered manually. A purchase without a separate current value uses its transaction amount as a placeholder. For sells and withdrawals, enter the relevant basis/value information requested by that category’s form. Stock basket charges are included in the basket calculation. Mutual Fund NAV and units can be entered or calculated from the available amount and the other supplied value.

Fixed and recurring deposit projections use simple-interest assumptions. They are illustrations, not live account balances or guaranteed maturity values, and do not model compounding, taxes, or missed contributions.

## Tests

Run the automated suite with:

```sh
npm test
```

The suite uses Node.js’s built-in test runner (`node --test`).

## GitHub Pages deployment

GitHub Pages must publish the static app files (`index.html`, `wealthnest-app.html`, `offline.html`, `manifest.webmanifest`, logo and generated icons, `js/`, and `fonts/`). This app does not require `npm ci` or `npm run build`; the repository workflow should upload these static files as the Pages artifact. Never publish local backup JSON files.

The included GitHub Actions workflow stages only the app shell and required assets, then publishes that static directory. It deliberately excludes local backup JSON files. After publishing an update, open the hosted site online once so the service worker can install the new assets. Close existing app tabs, then reopen the installed PWA to let it activate the updated cache.
