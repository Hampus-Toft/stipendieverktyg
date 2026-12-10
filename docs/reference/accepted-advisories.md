# Accepted advisories

Every security advisory that we leave unfixed on purpose is listed here, as required by [ADR 0005](../explanation/decisions/0005-dependency-security-policy.md). If an item is not in this table, the audit must not report it.

When you add a row, give the advisory or notice ID, the package, why it is safe, the date and who decided. When an item no longer applies, delete its row in the same PR that removes the reason.

| ID or finding | Package | Ships in the app? | Why it is accepted | Guard | Date | Decided by |
|---|---|---|---|---|---|---|
| Crypto polyfills bundled in `dist/exceljs.min.js` (`elliptic`, `pbkdf2`, `sha.js`, `cipher-base`, `browserify-sign`) | `exceljs` 4.4.0 | Yes, as code that never runs | Only used for worksheet password protection, which the app never calls. `npm audit` cannot see inside the pre-built file and `overrides` cannot change it. | `app/test/security.test.ts` (#35) | 2026-12-09 | Hampus Toft |
| RUSTSEC-2025-0141 (unmaintained, no known vulnerability) | `bincode` 1.3.3, through `tauri-plugin-persisted-scope` | Yes | Only reads a file the app itself wrote into its own data folder. Revisit when the Tauri plugin stops using it. | Weekly `cargo audit` | 2026-12-09 | Hampus Toft |
| RUSTSEC-2026-0543 (unmaintained, no known vulnerability) | `chrono` 0.4.45 | No | Optional dependency of `serde_with` whose feature is not enabled, so it is never compiled (`cargo tree -i chrono --target all` finds nothing). | Weekly `cargo audit` | 2026-12-09 | Hampus Toft |
| zizmor: `setup-node` caching without `package-manager-cache` | `actions/setup-node` v4 | No | False positive: the input exists only from v5, and v4 caches only when `cache:` is set, which our workflows don't. | None needed | 2026-12-09 | Hampus Toft |

There are no accepted dev-only advisories.

## Running the audits yourself

```bash
cd app
npm audit                 # everything
npm audit --omit=dev      # only what ships in the app

cargo install cargo-audit --locked   # once
cd src-tauri && cargo audit

pipx run zizmor .github/workflows    # from the repository root
```
