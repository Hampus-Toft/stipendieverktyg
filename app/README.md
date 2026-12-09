# Stipendieverktyg — app

The desktop app's source: TypeScript on [Tauri](https://tauri.app). Read
[../docs/ARCHITECTURE.md](../docs/ARCHITECTURE.md) first; it explains the
design (ports and adapters), the data formats and every dependency.

## Commands

| Command | What it does |
|---|---|
| `npm install` | Install dependencies |
| `npm test` | Unit, contract, parity, architecture and paper end-to-end tests |
| `npm run typecheck` | Type-check everything |
| `npm run build` | Build the app's web page into `dist/` |
| `npm run test:ui` | Run the built page in Chrome, end to end (after `npm run build`) |
| `npm run app:dev` | Start the desktop app with live reload |
| `npm run app:build` | Build installers for this computer |
| `npm run cli -- create <folder>` | New project folder with the starter workbook |
| `npm run cli -- build <project>` | Build all forms (`--no-scan-marks` to omit scan marks) |
| `npm run cli -- import <term> --templates <project>` | Import a term's applications |
| `npm run icons` | Regenerate the app icons |

Building the desktop app needs [Rust](https://rustup.rs); on Linux also
`libwebkit2gtk-4.1-dev libappindicator3-dev librsvg2-dev patchelf`.

## Where things are

```
src/kernel/        our own logic, no libraries (ports, model, use cases, rules)
src/adapters/      one folder per library, each implementing a port
src/composition/   which adapter fills which port (app: tauri.ts, Node: node.ts)
src/ui/            the app window (index.html is in this folder)
src-tauri/         the native shell (Rust): window, file and dialog plugins
test/              tests; fixtures/ holds sample applications and the Python reference output
scripts/           command line, UI smoke test, generators
resources/         starter blankettdefinitioner.xlsx shipped with the app
```

Every file starts with a banner explaining what it is; hover any function in
your editor to see its documentation.
