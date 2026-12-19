# Security Audit (`npm audit`)

Date: 2026-12-18

## Summary

- **Production dependencies (`npm audit --omit=dev`)**: **0 vulnerabilities** (`info: 0, low: 0, moderate: 0, high: 0, critical: 0`).
- **Critical vulnerabilities**: **0** (both before and after adding exact-pinned `@capacitor/*@7.6.11` devDependencies).
- **Non-breaking fix applied**: Ran `npm install --package-lock-only` to sync `package-lock.json` with `@capacitor/core@7.6.11`, `@capacitor/cli@7.6.11`, and `@capacitor/android@7.6.11`, then ran `npm audit fix` (without `--force`).

## Remaining Advisories

| Package | Version | Severity | Scope | Reachable at Runtime? | Introduced By | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| `tar` | `7.5.24` (`<=8.0.1`) | High | Dev-only | **No** | `@capacitor/cli@7.6.11` | Transitive CLI dependency used only during local/CI Capacitor project commands. Not bundled in the web app, Android APK/AAB, or Electron desktop apps. `npm audit fix` (without `--force`) cannot upgrade `tar` beyond the range pinned by `@capacitor/cli@7.6.11`. Track future `@capacitor/cli` releases for a patched `tar` version. |

## Additional Hardening Verified in Part 3

- **Android release signing**: Removed fallback keystore password and `keytool -genkeypair`; `v*` tag builds fail fast if any of the 4 required GitHub secrets is missing, decode the keystore to `$RUNNER_TEMP`, pass credentials via `env:` only, verify APK and AAB signatures, and delete temporary keystore files in `if: always()`.
- **GitHub Releases**: Default workflow permissions set to `contents: read` (`contents: write` only on `publish-release`). Rolling `latest` delete/recreate removed. Release publishing gated strictly on `refs/tags/v*`; debug APKs are uploaded only on non-tag branch runs (7-day retention) and never attached to releases.
- **Electron desktop shell**: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`; `setWindowOpenHandler` opens only `https:` URLs via `shell.openExternal` and denies all other window opens; `will-navigate` blocks off-origin navigation; `jivanos:open-external-pdf` refuses non-`https:` remote URLs.
- **Loopback OAuth note**: The desktop Google OAuth flow in `electron/main.cjs` still invokes `shell.openExternal` on an ephemeral `http://localhost:<port>/oauth-bridge?state=<nonce>` server bound strictly to `127.0.0.1` for the local authorization handoff.
