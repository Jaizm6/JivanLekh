# Changelog

All notable changes to **JivanLekh-Next** are documented in this file.

## [3.4.14] - 30-12-2026

### Imports & Editor Polish
- Improved Joplin (`.jex`) and other note importers with proper record separation, attachment/image import and link rewriting, HTML-to-block conversion, working internal note links with backlinks, duplicate prevention, undo import, and safe repair for previously imported notes.
- Made code, quote, callout, table, math, checklist, attachment, and drawing blocks compact and removed inline header rows from all six drawing/diagram blocks in favor of floating corner controls and cropped previews.
- Fixed the Jeevan Draw header palm icon so pressing it cleanly toggles canvas pan/drag mode and restores the previous tool when turned off.

### Build & Release Fixes
- Added automatic GitHub Release version resolution in CI: when a push to `main`/`master` hits an existing `vX.Y.Z` tag pointing to an older commit, the workflow automatically increments the patch version across the web bundle, Android APK/AAB, Windows/Linux installers, GitHub Release tag/title, date, and source code archives so releases never overwrite yesterday's tag.
- Synced `package.json`, `package-lock.json`, `CHANGELOG.md`, and in-app changelog to `3.4.14` (`30-12-2026`).

## [3.4.13] - 29-12-2026

### Storage & Stability
- Moved workspace storage (`notes`, `notebooks`, `tags`, `settings`) from `localStorage` to **IndexedDB** with automatic verified migration, fallback protection, interrupted-migration recovery, close/background save safety, and persistent storage status/usage display in Settings.
- Fixed drawing preview sync after erasing or editing across all six drawing block types and Zen mode, added newer-note restore overwrite protection, and verified full backup/restore and import flows.

### Build & Release Fixes
- Fixed Windows CI startup crash (`Cannot find native binding` / `npm/cli#4828`) by installing missing platform optional native bindings (`rolldown`, `esbuild`, `@tailwindcss/oxide`, `lightningcss`) at pinned versions after `npm ci`.
- Added `description`, `author` email, and Linux `maintainer` metadata required by `electron-builder` for `.deb` packaging.
- Bumped version to `3.4.13` (`29-12-2026`) so GitHub Releases publishes a fresh dated release instead of overwriting `v3.4.12`, and included the `DD-MM-YYYY` release date in generated release notes.

## [3.4.12] - 25-12-2026

### Automatic Native Builds & Direct Releases
- Configured GitHub Actions to build and publish signed **Android (`.apk` / `.aab`)**, **Windows (`Setup` & `Portable` `.exe`)**, and **Linux (`AppImage` & `.deb`)** installers directly under **GitHub Releases** as **Latest** (`JivanLekh v3.4.12`) on every push to `main`/`master` as well as on `v*` tags.
- Kept strict signing checks and read-only default permissions; Debug APKs are never attached to GitHub Releases.

### Fixes & UX Improvements
- Fixed Android and PWA system bar / safe-area insets so the page header sits cleanly below the status bar and stays fully tappable.
- Improved side drawer swipe gestures (left 30% thumb start zone on top-level pages, 10 px axis lock, vertical scroll preservation, table/code/canvas exclusions, and Android Back button close-first behavior).
- Fixed duplicate `distanceThreshold` declaration in `src/utils/motion.ts` and synced `package-lock.json` for clean `npm ci` builds.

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
