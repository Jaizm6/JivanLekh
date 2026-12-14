# Changelog

All notable changes to **JivanLekh-Next** are documented in this file.

## [3.4.11] - 2026-12-14

### Native & Release Preparation
- Synchronized package version (`3.4.11`) across web, Electron desktop, Android builds, and GitHub Releases.
- Scoped the GitHub Actions native build workflow (`.github/workflows/build-native-apps.yml`) to **Android (`.apk` / `.aab`)** and **Windows (`Setup` installer & `Portable` `.exe`)** while Linux and macOS targets remain paused until stabilization.
- Assigned distinct Windows installer (`JivanLekh-Windows-Setup-3.4.11.exe`) and portable (`JivanLekh-Windows-Portable-3.4.11.exe`) artifact names in `electron-builder.yml`.
- Added in-app **Changelog** viewer (`Settings → About → Changelog`) and automated GitHub Release notes sourced from `CHANGELOG.md`.

### Free & Open Source Housekeeping
- Made the app 100% free with no account, trial, license-key, or payment gates.
- Removed the discontinued `jivanlekh_cloud` provider and added one-time safe migration/import for previous cloud sync users to Google Drive.
- Licensed the repository under the **MIT License** (`LICENSE`), added `SECURITY.md`, `PRIVACY.md`, `THIRD_PARTY_NOTICES.md`, `public/assets/ASSETS.md`, and a Warranty/Backup Disclaimer in `README.md` and `Settings → About → Privacy & security`.
- Self-hosted all fonts (`Caveat`, `DM Sans`, `JetBrains Mono`, `Plus Jakarta Sans`) via `@fontsource/*` with zero external requests at page load.
- Replaced hand-drawn third-party storage provider artwork with neutral `lucide-react` icons and plain provider names.
- Cleaned `package.json` `dependencies` to runtime-only packages (30 third-party production dependencies).

### Storage, Sync & Security Hardening
- Separated safety snapshots (`jivanlekh_safety_snapshots_v1`, newest 3 retained) from manual backup slots and sealed safety snapshot payloads at rest with the device master key.
- Hardened snapshot locks with timeout safety and read-back verification across localStorage and IndexedDB writes.
- Verified device master key persistence before sealing notes and added per-label storage error banners so write failures never clear unrelated alerts.
- Tightened user-facing encryption descriptions across the UI (`XChaCha20-Poly1305` for note vault locks & encrypted backups; optional `AES-256-GCM` for sync encryption; plain disclosure of device key storage limits).
