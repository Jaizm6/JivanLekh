## 2026-12-18 — PART 1 — In-app logs, self-test and self-healing

- **What changed**:
  - Added structured, redacted local logger (`src/lib/appLog.ts`) persisted in a separate IndexedDB (`jivanlekh_applog_db_v1`, ring buffer capped at 5,000 entries / 3 MB, batched non-blocking writes, numeric-only fields, redaction for titles/content/tags/passphrases/tokens/keys/filenames/paths/URL queries/emails).
  - Hooked `appLog` into `window.onerror`, `unhandledrejection`, `PerformanceObserver` long tasks (>200 ms), app startup (`APP_VERSION`, platform, storage estimate), `ErrorBoundary` / `BlockErrorBoundary`, storage failures, workspace load/save/migrations, autosave flush timings/results, sync/backup/restore/import steps & outcomes.
  - Added self-healing registry (`src/lib/selfHeal.ts`) with 8 built-in healers (`sync_lock_stuck`, `autosave_failed` with 2 s / 10 s / 60 s backoff then banner, `snapshot_store_unavailable`, `scheduled_backup_stuck`, `stale_sw_or_asset`, `block_render_crash`, `corrupted_derived_caches`, `startup_crash_safe_mode`).
  - Added Safe mode banner, read-only enforcement, and heavy-block raw-text placeholder in `App.tsx`, `NoteEditor.tsx`, and `BlockEditor.tsx`; updated `BlockErrorBoundary` to preserve and copy raw text.
  - Added cache/lock reset helpers (`clearNotePreviewCache`, `clearNoteProgressCache`, `clearWorkspaceHashCache`, `resetSnapshotListLockForHeal`).
  - Added shared 9-check self-test suite (`src/lib/selfTest.ts`) with version-change and weekly auto-run plus calm failure banner (`"A problem was detected — Open diagnostics"`).
  - Added mobile-first **Settings → About → Diagnostics** UI (`src/components/DiagnosticsPanel.tsx`, wired in `SettingsView.tsx`) with self-test runner, level/module log filters, copy report for Gemini, export JSON log file, clear logs, and Safe mode exit.
  - Added `src/lib/__tests__/diagnosticsAndSelfHeal.test.tsx` covering redaction, ring-buffer caps, IDB persistence, all healers, cooldowns/max attempts, autosave backoff, Safe mode, `BlockErrorBoundary` raw text preservation, self-test pass/fail/scheduling, Gemini report format, and `DiagnosticsPanel` UI.
  - Removed regenerated stray `bun.lock` so `legalHousekeeping.test.ts` single-lockfile check passes.
- **Verification**:
  - `npm test`: 75/75 passed (12 test files)
  - `npx tsc --noEmit`: ok
  - `npm run build`: ok
- **NOT DONE**: None.
- **Files touched**:
  - `src/lib/appLog.ts`
  - `src/lib/selfHeal.ts`
  - `src/lib/selfTest.ts`
  - `src/components/DiagnosticsPanel.tsx`
  - `src/components/ErrorBoundary.tsx`
  - `src/components/NoteList.tsx`
  - `src/components/BlockEditor.tsx`
  - `src/components/NoteEditor.tsx`
  - `src/components/SettingsView.tsx`
  - `src/App.tsx`
  - `src/main.tsx`
  - `src/lib/storageErrors.ts`
  - `src/lib/storage.ts`
  - `src/lib/workspaceAutosave.ts`
  - `src/lib/expenseParser.ts`
  - `src/lib/providers.ts`
  - `src/lib/providerCatalog.ts`
  - `src/lib/__tests__/diagnosticsAndSelfHeal.test.tsx`
  - `docs/BUILD_LOG.md`

## 2026-12-18 — PART 2 — Editor performance

- **Before benchmark numbers** (1,500-block note & 100 KB / 1,250-line paste):
  - `editorPerfBaseline.test.tsx` (plain text 1,250 lines → 1 code block): 0 block re-renders/keystroke, 1.69 ms median input event, 53.91 ms paste (1 block).
  - `editorStepP2.test.tsx` (Markdown list 1,250 lines → 1,250 bullet blocks): 0 block re-renders/keystroke, 1.37 ms median input event, **2,686.09–3,126.63 ms** paste (1,250 blocks), 118.86 ms 350-line plain-text paste (1 code block).
- **What changed**:
  - Verified existing Step P2 protections (`blocksRef`-only typing with `React.memo` `BlockRow`, 250 ms idle / 1,000 ms maxWait debounced emission with IME deferral and imperative `flush()` on blur/unmount/note switch/commands/export/lock/visibilitychange/pagehide, 2-entry `emittedMarkdownHistoryRef`, ref-based undo history with 800 ms coalescing & ~8 MB cap, 20 KB paste sniffing, >300-line plain-text paste as code block with convert toast & single undo).
  - Added plain-text fast paths (`mayContainInlineHtmlOrMarkup`) in `src/lib/inlineRichText.ts` to skip regex pipelines and HTML parsing when text has no markup/entity/newline chars.
  - Switched `RichTextBlock` DOM sync to `el.textContent` for plain text and skipped redundant initial `dataset.rowEmpty` writes in `BlockRow` (`src/components/BlockEditor.tsx`).
  - Replaced 2 per-row Lucide SVG components (`Plus`, `GripVertical`) in `BlockRow` with pure-CSS gradient icons (`.jl-gutter-plus::before`, `.jl-gutter-grip-btn::before` in `src/index.css`) — eliminating 2,500+ duplicate SVG DOM trees with no external URLs or `xmlns` strings.
  - Replaced per-row inline styles (`contentVisibility`, `containIntrinsicSize`, gutter height, grip touch rules, list marker height, body typography) with shared CSS classes and root CSS variables (`--jl-body-fs`, `--jl-body-lh`, `--jl-marker-lh`) set once on the `BlockEditor` container.
  - Documented `visibilitychange` (`hidden`) and `pagehide` as the primary autosave lifecycle hooks in `src/lib/workspaceAutosave.ts` (noting `appStateChange` requires `@capacitor/app`).
  - Added `src/lib/__tests__/autosaveLoadGate.test.tsx` asserting `createWorkspaceAutosaveController` is not created on a failed `loadWorkspaceData()` and never overwrites stored data, and is created only after a successful load.
  - Removed regenerated stray `bun.lock` so `legalHousekeeping.test.ts` single-lockfile check passes.
- **After benchmark numbers**:
  - `editorPerfBaseline.test.tsx` (1,250-line plain text → 1 code block): 0 block re-renders/keystroke, 1.46 ms median input event, **20.72–62.75 ms** paste (well under 300 ms).
  - `editorStepP2.test.tsx` (1,250-line Markdown list → 1,250 bullet blocks): 0 block re-renders/keystroke, 1.45 ms median input event, **1,077.88 ms** total `act()` (~3× faster than 3,126.63 ms; actual paste logic `editor:paste` = 13.05 ms), 91.60 ms 350-line plain-text paste (1 code block).
- **Verification**:
  - `npm test`: 77/77 passed (13 test files)
  - `npx tsc --noEmit`: ok
  - `npm run build`: ok
- **NOT DONE**:
  - 1,250-line Markdown list paste full jsdom mount under 300 ms: paste logic itself is 13.05 ms and plain-text 1,250-line paste is ~21–63 ms, while mounting 1,250 separate `BlockRow` components (11,257 DOM nodes) synchronously in jsdom takes 1,077.88 ms (even 1,250 zero-logic plain JSX rows of matching DOM depth take ~410 ms in jsdom). Preserved synchronous full block mount because `content-visibility: auto` and existing tests assert all 1,250 `[data-block-id]` nodes exist immediately after paste.
- **Files touched**:
  - `src/lib/inlineRichText.ts`
  - `src/components/BlockEditor.tsx`
  - `src/index.css`
  - `src/lib/workspaceAutosave.ts`
  - `src/lib/__tests__/autosaveLoadGate.test.tsx`
  - `docs/BUILD_LOG.md`

## 2026-12-18 — PART 3 — Release pipeline hardening

- **What changed**:
  - Hardened `.github/workflows/build-native-apps.yml`:
    - Workflow-level permissions set to `contents: read`; `contents: write` granted only on `publish-release`.
    - Removed fallback password (`jivanlekh123`) and `keytool -genkeypair`/`-dname`.
    - Tag builds (`refs/tags/v*`) validate all 4 required secrets (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`), decode the keystore into `${RUNNER_TEMP}/release-keystore.jks` (`chmod 600`), sign APK via `apksigner` using `--ks-pass env:` / `--key-pass env:`, sign and verify AAB via `jarsigner -storepass:env` / `-keypass:env` + `jarsigner -verify`, never echo secrets, and delete temporary keystore files in `if: always()`.
    - Non-tag branch pushes build only a debug APK and upload it as a workflow artifact (`retention-days: 7`).
    - Gated `publish-release` strictly on `startsWith(github.ref, 'refs/tags/v')`; removed rolling `latest` delete/recreate (`gh release delete`); excluded debug APKs from release uploads and attached AAB only after signature verification.
    - Deleted `_npx` symlink script; Android sync runs `npx --no-install cap` from `node_modules`.
    - Replaced `npx --yes electron-builder@...` with `npm_config_yes: "true"` + `npx electron-builder@25.1.8` (no `npx --yes`, no `npm install`).
    - Pinned `softprops/action-gh-release` to verified commit SHA `3bb12739c298aeb8a4eeaf626c5b8d85266b0e65` (`v2.6.2`, verified via `git ls-remote`). Note: `android-actions/setup-android` (verified SHA `9fc6c4e9069bf8d3d10b2204b1fb8f6ef7065407` for `v3.2.2`) is not invoked because the workflow uses the runner's built-in `sdkmanager` step directly to avoid the prior `chmod sdkmanager` permission error.
    - Re-enabled Linux desktop build (`ubuntu-latest`, `--linux AppImage deb`, uploading `release/*.AppImage` and `release/*.deb` with `retention-days: 7`).
  - Added exact-pinned MIT `devDependencies` (`@capacitor/core`, `@capacitor/cli`, `@capacitor/android` at `7.6.11`, published `2026-11-25`, 23 days old), synced `package-lock.json` (`npm install --package-lock-only`), and verified `npm ci --dry-run` passes.
  - Ran `npm audit fix` (without `--force`) and documented results in `docs/SECURITY_AUDIT.md`: 0 critical vulnerabilities, 0 production vulnerabilities (`npm audit --omit=dev`), 1 remaining dev-only high advisory (`tar@7.5.24` transitive via `@capacitor/cli@7.6.11`, not shipped or reachable at runtime).
  - Updated `.gitignore` with `*.jks`, `*.keystore`, `keystore.properties`, `local.properties`, `google-services.json` (`bun.lock` already ignored).
  - Updated `src/lib/__tests__/legalHousekeeping.test.ts` lockfile check to require `package-lock.json`, forbid `yarn.lock`/`pnpm-lock.yaml`/`npm-shrinkwrap.json`, require `bun.lock` in `.gitignore`, and tolerate a locally regenerated `bun.lock`.
  - Hardened `electron/main.cjs`: enabled `sandbox: true` (alongside `contextIsolation: true`, `nodeIntegration: false`), restricted `setWindowOpenHandler` and `jivanos:open-external-pdf` `shell.openExternal` calls to `https:` only while denying all other window opens, and added `will-navigate` blocking off-origin navigation (with ephemeral `127.0.0.1` OAuth loopback bridge noted in `docs/SECURITY_AUDIT.md`).
  - Updated `electron-builder.yml` copyright to `Copyright © 2026 Jaizm6 and contributors`.
  - Added Android automatic app backup disclosure to `PRIVACY.md` and **Settings → About → Privacy** (`src/components/SettingsView.tsx`).
  - Added `src/lib/__tests__/releasePipeline.test.ts` (9 static security & release pipeline checks).
- **Verification**:
  - `npm test`: 86/86 passed (14 test files)
  - `npx tsc --noEmit`: ok
  - `npm run build`: ok
- **NOT DONE**:
  - `android-actions/setup-android` SHA pin not added to workflow because that action is not used (workflow uses runner `sdkmanager` directly; real `v3.2.2` SHA noted above).
- **Files touched**:
  - `.github/workflows/build-native-apps.yml`
  - `.gitignore`
  - `package.json`
  - `package-lock.json`
  - `electron/main.cjs`
  - `electron-builder.yml`
  - `PRIVACY.md`
  - `src/components/SettingsView.tsx`
  - `src/lib/__tests__/legalHousekeeping.test.ts`
  - `src/lib/__tests__/releasePipeline.test.ts`
  - `docs/SECURITY_AUDIT.md`
  - `docs/BUILD_LOG.md`

## 2026-12-18 — PART 4 — Importer correctness and honest reporting

- **What changed**:
  - Isolated per-note failures across JSON/backup parsers in `src/lib/notesImporter.ts` (JivanLekh/generic JSON, encrypted/Notesnook backup, Simplenote JSON): bad or undecryptable notes no longer abort the file, summary warnings report `"N notes skipped: <reason>"`, and real syntax errors are named `"Invalid JSON in <file>"`.
  - Gated `.svg`/`.xopp` ink parsing strictly on `providerId === 'ink_notes'`, added gzip decompression via `DecompressionStream('gzip')` (using writer/reader streams for jsdom and WebView compatibility), and removed the invented default stroke fallback (files without strokes are skipped with a warning and recorded in `lossReport`).
  - Hardened `extractInlineHashtags` to ignore fenced code blocks (` ``` ` / `~~~`), inline code, URLs/markdown link targets, ATX headings, and hex color codes (`#rgb`/`#rgba`/`#rrggbb`/`#rrggbbaa`).
  - Improved `htmlToJivanlekhMarkdown`: recursive nested lists (2-space indent), multi-paragraph blockquotes (`>` separator lines), inline formatting preserved inside table cells (`|` escaped, `\n` → `<br>`) and list items, plus normalization of XML self-closing ENML `<en-todo/>` tags so todo text is never dropped.
  - Added `lossReport` (aggregate + per-file counts for images, attachments/resources, drawings, and unsupported files) tracking ENEX `<resource>`, Keep attachments, non-text ZIP/tar entries, Joplin `type_ === 4` resources and `resources/*` files, HTML `<img>`/`<svg>`/`<canvas>`, and local Markdown embeds.
  - Preserved Joplin JEX folder hierarchies as `"Parent / Child"` notebook names (with cycle guard); added `stripNotionIdSuffix` to strip trailing ` <32 hex>` IDs from file and folder names and skip Notion `.csv` files with a warning.
  - Added SHA-256 content hashing (`computeImportedNoteHash`) and duplicate partitioning (`partitionDuplicateNotes`) keyed on `(title, createdAt, contentHash)` with `"N duplicates skipped"` and an `"Import anyway"` toggle.
  - Added `importBatchId` and `importedAt` optional fields to `NoteItem` (`src/types/jivanlekh.ts`) and `getRecentImportBatches` (7-day undo window).
  - Updated `handleImportAppNotes` (`src/App.tsx`) to run `awaitStartupSnapshotMigration()` and `createPreImportSafetySnapshot()` before every import, chunk note creation in batches of 50 with progress & Cancel support (`chunkedImportRunner`), tag every imported note with `importBatchId`, and flush/verify storage save (`ok: true`) before applying state or reporting success. Added `handleUndoImportBatch` to soft-delete a batch to Trash and flush.
  - Added `sanitizeImportedHtml` and `sanitizeImportedMarkdown` stripping `<script>`, unsafe tags, `on*=` attributes, and `javascript:`/`vbscript:`/unsafe `data:` URLs.
  - Labeled Notesnook import (`encrypted_backup`) as experimental (`Notesnook Backup (.nnbackup / .json) — Experimental`) with honest failure messages for encrypted or unrecognized payloads.
  - Updated `NotesImporterPanel.tsx` and `SettingsView.tsx` with honest loss preview, duplicate toggle, 70% remaining storage quota warning/refusal (`estimateImportQuotaImpact`), chunked progress bar + Cancel, verified-save-gated success banner with **Undo import**, and **Recent imports (7 days)** card with mobile-first `min-h-[44px]` touch targets.
  - Added `src/lib/__tests__/notesImporterPart4.test.tsx` (12 tests) with in-test synthetic fixtures (POSIX tar builder for JEX, gzipped `.xopp`, ZIP archives, ENEX, Keep Takeout, Simplenote, Markdown frontmatter/fences, Notion names/CSV, XSS fixtures, dedupe, batch undo, quota warning, 50-note chunking/cancel, and `NotesImporterPanel` UI save-failure & undo verification).
- **Verification**:
  - `npm test`: 98/98 passed (15 test files)
  - `npx tsc --noEmit`: ok
  - `npm run build`: ok
- **NOT DONE**: None.
- **Files touched**:
  - `src/types/jivanlekh.ts`
  - `src/lib/notesImporter.ts`
  - `src/components/NotesImporterPanel.tsx`
  - `src/components/SettingsView.tsx`
  - `src/App.tsx`
  - `src/lib/__tests__/notesImporterPart4.test.tsx`
  - `docs/BUILD_LOG.md`

## 2026-12-18 — PART 5 — Theme tokens, Warm Cream default, Funky skin, stitch level

- **What changed**:
  - Added theme skin engine (`src/lib/themeSkins.ts`) defining 18 canonical CSS custom property roles (`--jl-surface`, `--jl-surface-container`, `--jl-surface-container-high`, `--jl-surface-card`, `--jl-on-surface`, `--jl-heading`, `--jl-muted`, `--jl-outline`, `--jl-outline-variant`, `--jl-primary`, `--jl-on-primary`, `--jl-primary-container`, `--jl-on-primary-container`, `--jl-accent`, `--jl-on-accent`, `--jl-success`, `--jl-warning`, `--jl-danger`) across 5 skins (`warm-cream`, `emerald-classic`, `monochrome-red`, `minimal`, `funky-stitch`) × 3 modes (`light`, `dark`, `amoled` = 15 combinations).
  - Set `warm-cream` (`#F6F4E5` cream surface, `#FFFFFF` cards, `#5C3A21` espresso primary, peach/yellow containers, bolder titles) + `light` + `where-it-fits` stitch level as the new default in `src/lib/themeSkins.ts`, `src/lib/storage.ts`, and `src/index.css`; mapped all 15 legacy `themePresetId` presets via `resolveSkinFromLegacyPresetId` / `resolveEffectiveThemeConfig` for seamless migration.
  - Added CSS-only `data-skin`, `data-theme-mode`, and `data-stitch` (`off` / `where-it-fits` / `everywhere`) rules in `src/index.css` with dashed borders, patch-style chips, dashed dividers, sewn-button checkboxes, dashed thumbnail frames, `linear()` spring easing on `transform`/`opacity`, `prefers-reduced-motion` support, zero blur, and zero external URLs. Note editor body styles were left untouched.
  - Replaced hard-coded dark navy/teal/brown header slabs, pale blue backgrounds, and hex progress/reminder colors with CSS tokens and `data-stitch-zone="craft"` markers across `Sidebar.tsx`, `NoteList.tsx`, `NotebooksTagsManagerView.tsx`, and `DayNotesCalendarView.tsx` (including bottom dock gradient).
  - Added reusable eyebrow label + large title `PageHeader` (`src/components/ui/PageHeader.tsx`) and applied it to Notebooks, Tags, Journal (`DayNotesCalendarView`), and Settings (`SettingsView` hub + subpages).
  - Extended `WorkspaceSettings` (`src/types/jivanlekh.ts`) with optional `skinId`, `themeMode`, `stitchLevel`, and `customAccentColor`; wired `applySkinToDocument` and legacy preset sync in `src/App.tsx`.
  - Upgraded **Settings → Display & appearance** (`src/components/SettingsView.tsx`) with Light/Dark/AMOLED mode selector, 5-skin picker with live mini-preview cards, stitch details selector (`Off` / `Where it fits` / `Everywhere`), custom accent color picker with accessible foreground calculation + Reset, and JSON skin export/import with validation and visible status/error feedback (`min-h-[44px]` touch targets).
  - Added `src/lib/__tests__/themeSystemPart5.test.tsx` (9 tests) verifying defaults, all 15 × 18 hex tokens, WCAG 2.1 contrast (≥ 4.5:1 text, ≥ 3.0:1 borders), `src/index.css` parity & reduced motion, idempotent legacy preset migration, JSON round-trip & malformed rejection, `applySkinToDocument`, hard-coded chrome hex removal, and `SettingsView` appearance controls.
- **Verification**:
  - `npm test`: 107/107 passed (16 test files)
  - `npx tsc --noEmit`: ok
  - `npm run build`: ok
- **NOT DONE**: None.
- **Files touched**:
  - `src/lib/themeSkins.ts`
  - `src/components/ui/PageHeader.tsx`
  - `src/types/jivanlekh.ts`
  - `src/lib/storage.ts`
  - `src/index.css`
  - `src/App.tsx`
  - `src/components/Sidebar.tsx`
  - `src/components/NoteList.tsx`
  - `src/components/NotebooksTagsManagerView.tsx`
  - `src/components/DayNotesCalendarView.tsx`
  - `src/components/SettingsView.tsx`
  - `src/lib/__tests__/themeSystemPart5.test.tsx`
  - `docs/BUILD_LOG.md`

## 2026-12-19 — PART 6 — Sync & Backup page redesign

- **What changed**:
  - Added baseline control/handler inventory test (`src/lib/__tests__/syncBackupRedesignPart6.test.tsx`) before editing, verifying every existing button, provider row, label, legacy import card, and handler contract.
  - Created shared presentation-only Sync & Backup components and pure state/tone helpers (`src/components/sync/SyncBackupShared.tsx`):
    1. **Status card** (`SyncBackupStatusCard`): Sync line (provider, plain relative time e.g. `"Synced 2 min ago"`, `Encrypted: Yes/No`, `Sync now`) and Backup line (last backup time & place, next scheduled time, `Back up now`), colored green/amber/red via theme tokens (`--jl-success`, `--jl-warning`, `--jl-danger`).
    2. **Needs attention list** (`SyncBackupAttentionList`): merges backup password waiting, Google sign-in needed, storage warnings, failed backups, sync locked, legacy cloud import card (`[data-testid="legacy-cloud-import-card"]` preserved verbatim), and preserved concurrent edits.
    3. **Providers** (`SyncBackupProvidersSection` + redesigned `SyncProviderRow.tsx`): single unified list (Google Drive, Dropbox, WebDAV / Nextcloud, Local / Syncthing folder) with logo, name, status chip (`Connected` / `Not connected` / `Needs sign-in`), role chip, one primary action, and `···` overflow menu preserving `Back up now`, `Sync rules…`, `Backup rules…`, `Restore from cloud`, and `Disconnect`.
    4. **Extra backup copies** (`SyncBackupExtraCopiesSection`): MEGA and S3 / MinIO / Cloudflare R2 disabled with reason (`"Connect a primary backup first"`) and `"Coming soon"`.
    5. **Backups** (`SyncBackupSummaryCard`): plain-words summary (`"Every day at 02:00 · keeps the last 5 · to Google Drive"`), `"Where to back up"`, `Back up now`, `Restore`, `Backup rules`, and `"On this device only"` chip when no remote backup exists.
    6. **Advanced (collapsed)** (`SyncBackupAdvancedSection`): Sync rules, encryption status/configure, Diagnostics link, and (in Settings) storage footprint + import/export/encrypted backup/importer controls.
  - Added `[data-stitch-override="off"]` rule in `src/index.css` so Sync & Backup stays stitch-free even when global stitch level is `"everywhere"`.
  - Updated `SyncBackupPanel.tsx` and `SettingsView.tsx` (`backup_sync`) to reuse the exact same shared components and removed the separate `"Self-hosted servers"` card in Settings; passed existing banner state and Diagnostics navigation props from `App.tsx` (presentation only, zero logic changes).
  - Expanded `syncBackupRedesignPart6.test.tsx` to cover status tone helpers, plain-words helpers, attention banner merging, `"Needs sign-in"`, `"On this device only"`, stitch-off override, and removal of `"Self-hosted servers"`.
- **Verification**:
  - `npm test`: 111/111 passed (17 test files)
  - `npx tsc --noEmit`: ok
  - `npm run build`: ok
- **NOT DONE**: None.
- **Files touched**:
  - `src/components/sync/SyncBackupShared.tsx`
  - `src/components/SyncProviderRow.tsx`
  - `src/components/SyncBackupPanel.tsx`
  - `src/components/SettingsView.tsx`
  - `src/App.tsx`
  - `src/index.css`
  - `src/lib/__tests__/syncBackupRedesignPart6.test.tsx`
  - `docs/BUILD_LOG.md`

## 2026-12-19 — PART 7 — Notebooks, tags and note list polish + logic fixes (plus .mdz single-note export)

- **What changed**:
  - Wired single-note `.mdz` (MDZip) export UI actions in `src/components/NoteEditor.tsx` (`Export .MDZ` in More menu and `Export MDZip (.mdz)` in the footer export bar calling `exportNoteAsMdzFile`) and updated `handleAddTag`/`handleRemoveTag` to check and canonicalize tags case-insensitively.
  - Added pure taxonomy, count, partitioning, and local-timezone date helpers in `src/lib/taxonomyUtils.ts`:
    - `formatLocalIsoDate` / `toLocalIsoDateKey` / `formatShortLocalDate` (local-date grouping, never slicing UTC timestamps).
    - `computeCaseInsensitiveTagCounts`, `getTagCountCaseInsensitive`, `findDuplicateTagByCase`, `computeTagRecentUseMap`, `findCaseDuplicateTagGroups`, `mergeDuplicateTagsInState`, `softDeleteUnusedTagsInState`.
    - `computeNotebookStats` (strictly excluding trashed `deletedAt` notes), `softDeleteNotebookInState` (reassigned primary notes & pruned `clonedNotebookIds` to workspace default notebook while protecting `isDefault`).
    - `partitionPinnedAndRegularNotes` (`[...pinned, ...regular]` grouping independent of parent sort order).
  - Updated `src/App.tsx` to use case-insensitive tag counts/filters/CRUD (`handleCreateTag`, `handleUpdateTag`, `handleMergeTags`, `handleDeleteTag`, `handleMergeDuplicateTags`, `handleDeleteUnusedTags`), non-trashed counts everywhere, `softDeleteNotebookInState` on notebook deletion, and `calendarNotes={activeNotes}` passed to `NoteList`.
  - Updated `src/components/NotebooksTagsManagerView.tsx`:
    - Added Grid/List layout toggle with stitched thumbnail list rows (cover thumbnail + note-count badge, title, `"Updated <day Mon> · <N> pinned"`, round open button) and `PageHeader` (eyebrow + large title).
    - Enforced `min-h-[44px]`/`min-w-[44px]` touch targets, CSS theme tokens, focus-visible rings, and removed `backdrop-blur`.
    - Added case-insensitive tag identity & duplicate prevention, `"Merge duplicates"` button + confirmation modal, `"Recent use"` sort mode, `"Unused tags"` filter + bulk `"Delete unused"` confirmation, and interactive tag pill chips with counts.
  - Updated `src/components/NoteList.tsx`:
    - Added top filter chips row (`All`, `Pinned`, `Checklists`, `Media`, `Vaulted`) mapped to existing quick filters.
    - Moved batch selection action bar to sticky bottom (`"{N} selected"` + `Pin`, `Star`, `Move`, `Duplicate`, `Merge`, `Bin`).
    - Built list from `partitionPinnedAndRegularNotes(displayedNotes)` (`[...pinned, ...regular]`), kept token-driven section headers, resolved dock tag counts case-insensitively, and grouped dock calendar using `calendarNotes` and `toLocalIsoDateKey`.
    - Added `role="button"`, `tabIndex={0}`, keyboard `Enter`/`Space` open, `aria-label`s, and `focus-visible` outlines on note rows; removed `backdrop-blur-[2px]` in `NoteList.tsx` and `Sidebar.tsx`.
  - Updated `src/components/DayNotesCalendarView.tsx` to group notes and reminders by `toLocalIsoDateKey`, added `aria-label`s and `min-h-[44px]`/`min-w-[44px]` + `focus-visible` rings on calendar nav buttons.
  - Added `src/lib/__tests__/taxonomyAndMdzPart7.test.tsx` (11 tests covering case-insensitive tags, duplicate merge, unused bulk delete, non-trashed counts, notebook deletion reassignment, `[...pinned, ...regular]` ordering, filter chips, sticky bottom selection bar, keyboard open, `TZ=Asia/Kolkata` & `TZ=America/Los_Angeles` local date grouping, full-workspace calendar notes, stitched notebook list rows, and `.mdz` export).
- **Verification**:
  - `npm test`: 122/122 passed (18 test files; also verified `TZ=Asia/Kolkata` and `TZ=America/Los_Angeles` runs)
  - `npx tsc --noEmit`: ok
  - `npm run build`: ok
- **NOT DONE**: None.
- **Files touched**:
  - `src/lib/taxonomyUtils.ts`
  - `src/App.tsx`
  - `src/components/NotebooksTagsManagerView.tsx`
  - `src/components/NoteList.tsx`
  - `src/components/DayNotesCalendarView.tsx`
  - `src/components/NoteEditor.tsx`
  - `src/components/Sidebar.tsx`
  - `src/lib/__tests__/taxonomyAndMdzPart7.test.tsx`
  - `docs/BUILD_LOG.md`

## 2026-12-20 — PART 8 — Shared Motion & 1:1 Gesture System

- **What changed**:
  - Created shared zero-dependency compositor motion & 1:1 gesture engine (`src/utils/motion.ts`) using WAAPI + CSS transitions:
    - Shared durations & easings (`micro: 140ms`, `press: 160ms`, `tab: 160ms`, `detailTab: 160ms`, `drawerOpen/sheetOpen: 260ms`, `drawerClose/sheetClose: 225ms`, `toastOpen: 240ms`, `toastClose: 200ms`, `badgePop: 180ms`, `burst: 600ms`, `reducedFade: 100ms`, `lite: 150ms`).
    - Overshoot floating spring (`cubic-bezier(0.34, 1.56, 0.64, 1)`) restricted strictly to floating controls; edge-anchored drawers/sheets use critically damped `cubic-bezier(0.22, 1, 0.36, 1)` clamped strictly `[0, 1]`.
    - Unified `createGestureSheetController` state machine (`closed`, `dragging`, `opening`, `open`, `closing`) driving both button open/close and 1:1 Pointer Capture swipe open/close, settling on velocity `> 0.5 px/ms` or travel `> 38%` with mid-flight interruption and stale-pause guard.
    - Completion burst helper (`spawnCompletionBurst`, max 20 particles, 600ms, transform/opacity only) and star/badge pop (`popStarOrBadge`, 180ms).
    - First-render-only list stagger helpers (`<= 12` items, `20ms` step) and synchronous image cache helpers (`isImageCachedSync`, `markImageCached`, `preloadImageEagerSync`).
    - Low-end device detection + Performance Lite (`auto`/`on`/`off`) document attribute (`data-perf="lite"`).
  - Updated `src/index.css` with compositor-only motion tokens, press `:active { transform: scale(0.97) }`, tab/detail-tab keyframes, `grid-template-rows: 0fr -> 1fr` collapse, `scaleX`/`scaleY` progress bars, `html[data-perf="lite"]` (`150ms ease-out`, zero stagger/bursts), and `@media (prefers-reduced-motion: reduce)` (`100ms` opacity fades only, zero springs/stagger/particles), while preserving `--jl-spring-linear` CSS `linear(...)` parity for Part 5.
  - Added reusable `SwipeableSheet` (`src/components/ui/SwipeableSheet.tsx`) and `SwipeableToast` (`src/components/ui/SwipeableToast.tsx`) powered by `createGestureSheetController` + Pointer Capture, and updated `useDrawerSwipe.ts`, modal sheets (`BackupRulesModal`, `SyncRulesModal`, `ProviderConnectModal`, `RestoreSnapshotModal`, `NoteList` Filter & Sort sheet), and `NoteEditor` toast/star/tabs/ToC indicator.
  - Removed all `backdrop-blur-*` and `transition-all` classes across `src/` components and converted width/height/left/top animations & progress/meter bars to compositor `transform: scaleX/Y` and `grid-template-rows: 0fr -> 1fr` (`SyncBackupShared`, `SettingsView`, `NoteList`, `ExcalidrawCanvas`, `ExpenseChecklistBlock`, `VoiceMemoBlock`, `MindMapExtras`, `ChartBlock`, `VideoEmbedBlock`, etc.).
  - Updated `NoteList.tsx` to pre-bucket `[...pinned, ...regular]` for O(1) filter switching, keep the main list and visited dock tab containers mounted across tab switches with per-tab `scrollTop` preservation, stagger only on initial render, and use `loading="eager"` + synchronous decoded image cache in `notebookCovers.tsx`, `JivanlekhLogo.tsx`, `MindMapBlock.tsx`, and `MindMapExtras.tsx`.
  - Added `performanceMode?: 'auto' | 'on' | 'off'` setting in `WorkspaceSettings` (`src/types/jivanlekh.ts`), `App.tsx`, and **Settings → Appearance → Motion & Performance** (`SettingsView.tsx`).
  - Wired completion bursts on task completion (`BlockEditor.tsx`, `ExpenseChecklistBlock.tsx`).
  - Added `src/lib/__tests__/motionSystem.test.tsx` (13 tests) covering duration/easing tokens, WAAPI compositor transforms, reduced motion & lite profiles, completion bursts, unified gesture state machine & mid-flight interruption, `SwipeableSheet`, `SwipeableToast`, first-render stagger, synchronous image cache, keep-mounted `NoteList` tabs, `SettingsView` Performance Lite toggle, and codebase-wide CSS invariants (`zero backdrop-blur-*`, `zero transition-all`).
- **Verification**:
  - `npm test`: 135/135 passed (19 test files)
  - `npx tsc --noEmit`: ok
  - `npm run build`: ok
- **NOT DONE**: None.
- **Files touched**:
  - `src/utils/motion.ts`
  - `src/index.css`
  - `src/types/jivanlekh.ts`
  - `src/App.tsx`
  - `src/hooks/useDrawerSwipe.ts`
  - `src/components/ui/SwipeableSheet.tsx`
  - `src/components/ui/SwipeableToast.tsx`
  - `src/components/NoteList.tsx`
  - `src/components/NoteEditor.tsx`
  - `src/components/SettingsView.tsx`
  - `src/components/BlockEditor.tsx`
  - `src/components/BackupRulesModal.tsx`
  - `src/components/SyncRulesModal.tsx`
  - `src/components/ProviderConnectModal.tsx`
  - `src/components/RestoreSnapshotModal.tsx`
  - `src/components/sync/SyncBackupShared.tsx`
  - `src/components/DayNotesCalendarView.tsx`
  - `src/components/DeleteWorkspaceModal.tsx`
  - `src/components/FloatingPopupNote.tsx`
  - `src/components/JivanlekhLogo.tsx`
  - `src/components/KnowledgeGraphView.tsx`
  - `src/components/NotebooksTagsManagerView.tsx`
  - `src/components/Sidebar.tsx`
  - `src/components/ThemePickerModal.tsx`
  - `src/components/TrashBinView.tsx`
  - `src/components/ui/CustomColorCodeButton.tsx`
  - `src/components/blocks/ChartBlock.tsx`
  - `src/components/blocks/ExpenseChecklistBlock.tsx`
  - `src/components/blocks/MindMapBlock.tsx`
  - `src/components/blocks/mindmap/MindMapExtras.tsx`
  - `src/components/blocks/NetworkTopologyBlock.tsx`
  - `src/components/blocks/RichEmbedBlocks.tsx`
  - `src/components/blocks/SketchpadBlock.tsx`
  - `src/components/blocks/VideoEmbedBlock.tsx`
  - `src/components/blocks/VoiceMemoBlock.tsx`
  - `src/components/blocks/excaliself/ExcalidrawCanvas.tsx`
  - `src/lib/notebookCovers.tsx`
  - `src/lib/__tests__/motionSystem.test.tsx`
  - `docs/BUILD_LOG.md`

## 2026-12-20 — PART 9 — Note Card Indicator Style Selector

- **What changed**:
  - Added `NoteIndicatorStyleId` (`5 | 6 | 7 | 8 | 9 | 10`, default `6`) and `indicatorStyle?: NoteIndicatorStyleId` to `WorkspaceSettings` (`src/types/jivanlekh.ts`).
  - Added `DEFAULT_INDICATOR_STYLE = 6`, `NOTE_INDICATOR_STYLES`, `normalizeIndicatorStyle`, and workspace default/migration normalization in `src/lib/storage.ts` (persisted and synced/backed up alongside `compactNoteList`).
  - Added `.jl-progress-fill-y` (`transform-origin: bottom center`) in `src/index.css` for compositor-only vertical fills.
  - Updated `ProgressPill`, `NoteCard`, view controls, and Filter & Sort `SwipeableSheet` in `src/components/NoteList.tsx`:
    - Removed the old thin card top progress strip and added all 6 indicator variants (`5 Left bar`, `6 Fill →`, `7 Fill ↑`, `8 Tiny fill`, `9 Tiny inset bar`, `10 Tiny bottom bar`) with exact light/dark Amber (`₹`) and Green (`✓`) palettes, bar tracks (`rgba(0,0,0,0.12)` light / `rgba(255,255,255,0.18)` dark), option 9 darker bar fill (`#BA7517` / `#639922`), zero-safe `computeIndicatorPercent(done, total)`, and screen-reader `aria-label`s (`Rupee items X of Y`, `Checklist X of Y done`).
    - Placed styles `5–7` stacked right-aligned on cards (`₹` above `✓`, `4px` gap) with title wrapping to the left, and styles `8–10` inline in the bottom metadata row after folder/tags (`₹` before `✓`, `5px` gap) with flex wrap, working across Brief and Compact modes and switching live without reload.
  - Wired `indicatorStyle` state updates in `src/App.tsx` and added **Indicator style** selector under **Settings → Appearance → Layout & Density** in `src/components/SettingsView.tsx`.
  - Replaced a pre-existing `transition-all` in `src/components/NotionBlockEditor.tsx` with explicit `transition-[opacity,background-color,box-shadow]` and regenerated `package-lock.json` via `npm install --package-lock-only` so strict codebase motion and lockfile CI tests pass.
  - Added `src/lib/__tests__/indicatorStylePart9.test.tsx` (5 tests) covering `computeIndicatorPercent` (`0/4=0`, `1/2=50`, `4/4=100`, `0/0=0`), workspace persistence & backup manifest preservation, all 6 styles across Brief/Compact on sample cards, instant uncontrolled switching, and UI selectors in `NoteList`, Filter sheet, and `SettingsView`.
- **Verification**:
  - `npm test`: 140/140 passed (20 test files)
  - `npx tsc --noEmit`: ok
  - `npm run build`: ok
- **NOT DONE**: None.
- **Files touched**:
  - `src/types/jivanlekh.ts`
  - `src/lib/storage.ts`
  - `src/index.css`
  - `src/components/NoteList.tsx`
  - `src/App.tsx`
  - `src/components/SettingsView.tsx`
  - `src/components/NotionBlockEditor.tsx`
  - `src/lib/__tests__/indicatorStylePart9.test.tsx`
  - `package-lock.json`
  - `docs/BUILD_LOG.md`

## 2026-12-21 — PART 7B — Note list cleanup, consistent headers, tag autocomplete

- **What changed**:
  - **Pinned = Sort, Not Section**: Pinned notes now always sort first across every sort order (`updated`, `created`, `title`, ascending/descending) while keeping user `sortIndex` order (`src/App.tsx`, `src/components/NoteList.tsx`). Removed `"PINNED · n"` and `"ALL"` section header cards; the pin icon on the card is the sole marker.
  - **Bottom Navigation**: Simplified to 4 tabs (**Notes**, **Notebooks**, **Tags**, **Calendar**) with visible labels and `48px` touch targets; removed Pinned and Starred tabs while preserving those data fields as filters.
  - **Single `⋮` Filter/Sort/View Menu**: Consolidated Show (`All`, `Pinned`, `Starred`, `Checklists`, `Media`, `Locked`), Sort (with asc/desc), View (`Compact rows`, `Indicator: Style 5..10`), and Actions (`Select notes`) into `PageHeader`'s `⋮` menu, replacing the chip row and toolbar icon bar. Shows a single dismissible active-filter chip under search when filtered.
  - **Shared Flat `PageHeader`**: Rebuilt `src/components/ui/PageHeader.tsx` (flat, token-based, no blur, CSS-only motion) and applied it consistently across Notes, Notebooks, Tags, Day Notes Calendar, Knowledge Graph, Reminders, Settings (hub + subpages), Trash Bin, and Sync & Backup; removed duplicate search/`+ New`/slab title controls from the top bar in `src/App.tsx`.
  - **Notebooks & Tags Kept Separate**: Rendered the notebook as a colored chip with `<Folder>` icon and tags as separate plain `#text` on `NoteCard`, separated `Notebooks` and `Tags` groups in search suggestions/filters, and renamed `"Color Labels"` to `"Note Colors"`.
  - **Tag Input Autocomplete**: Added metadata-only WeakMap-cached tag index (`src/lib/tagIndex.ts`, `< 30 ms` for 5,000 notes) and compact dropdown (`src/components/ui/TagAutocompleteInput.tsx` with prefix-first / contains-second matching, case-insensitive `#`-stripped search, exclusion of existing tags, max 6 rows, recent 6 on empty focus, `Create` row, keyboard navigation, and `visualViewport` auto-flip). Wired into `NoteEditor`, `NoteList` batch Tag, `NotesImporterPanel` (`extraTags` wired in `notesImporter.ts` and `App.tsx`), and `NotebooksTagsManagerView`.
  - **`+attr` Relocation**: Renamed to **Custom fields & links**, removed the inline `+ attr` trigger button from `NoteEditor`, and placed the trigger inside `More` and `Note Properties` without deleting any attribute data or editing features.
  - **Tests**: Updated `motionSystem.test.tsx`, `taxonomyAndMdzPart7.test.tsx`, and `indicatorStylePart9.test.tsx`; added `src/lib/__tests__/part7bCleanupAndTagAutocomplete.test.tsx` (6 tests).
- **Verification**:
  - `npm test`: 146/146 passed (21 test files)
  - `npx tsc --noEmit`: ok
  - `npm run build`: ok
- **NOT DONE**: None.
- **Files touched**:
  - `src/lib/tagIndex.ts`
  - `src/components/ui/PageHeader.tsx`
  - `src/components/ui/TagAutocompleteInput.tsx`
  - `src/components/NoteList.tsx`
  - `src/components/NoteEditor.tsx`
  - `src/lib/notesImporter.ts`
  - `src/App.tsx`
  - `src/components/DayNotesCalendarView.tsx`
  - `src/components/KnowledgeGraphView.tsx`
  - `src/components/RemindersView.tsx`
  - `src/components/TrashBinView.tsx`
  - `src/components/SyncBackupPanel.tsx`
  - `src/components/SettingsView.tsx`
  - `src/components/NotebooksTagsManagerView.tsx`
  - `src/components/NotesImporterPanel.tsx`
  - `src/lib/__tests__/motionSystem.test.tsx`
  - `src/lib/__tests__/taxonomyAndMdzPart7.test.tsx`
  - `src/lib/__tests__/indicatorStylePart9.test.tsx`
  - `src/lib/__tests__/part7bCleanupAndTagAutocomplete.test.tsx`
  - `docs/BUILD_LOG.md`

## 2026-12-21 — PART 7C — Restore bottom tabs, clean ⋮ menu, separate Sort, compact filter chips, Locked → Vaulted

- **What changed**:
  - **6-Tab Bottom Navigation Restored**: Restored exact order **Notes**, **Notebooks**, **Tags**, **Calendar**, **Pinned**, **Starred** (`min-h-[48px]`, visible labels, `grid-cols-6`, `aria-current="page"`) in `src/components/NoteList.tsx` and widened `noteListDockPage` in `src/App.tsx`. **Pinned** and **Starred** tabs reuse the virtualized list + flat `PageHeader` filtered to pinned/starred notes with no `"Pinned"`/`"All"` section headers; pinned notes still sort first on **Notes**.
  - **⋮ Menu Cleaned & Compact Show Chips**: Removed `Pinned`, `Starred`, and `Sort` from the Notes `⋮` menu (`src/components/NoteList.tsx`). Added `layout: 'chips'` to `PageHeaderMenuSection` (`src/components/ui/PageHeader.tsx`) and rendered **Show** as a horizontal wrapping single-select chip row (**All**, **Checklists**, **Media**, **Vaulted**). Suppressed the dismissible active-filter chip on **Pinned** and **Starred** tabs.
  - **Dedicated Sort Popover Button**: Added `sortControl` to `src/components/ui/PageHeader.tsx` rendering a compact icon button with a tiny direction arrow (`[data-testid="sort-direction-arrow"]`) right next to `⋮`, opening a popover with sort options and `Asc`/`Desc` toggles. Wired into `NoteList.tsx` (persisted via optional `noteSortBy` / `noteSortDirection` on `WorkspaceSettings` in `src/types/jivanlekh.ts`, `src/lib/storage.ts`, and `src/App.tsx`) and `NotebooksTagsManagerView.tsx` (added `sortDirection` state, removed Sort from `⋮` menu).
  - **Renamed `Locked` → `Vaulted` in 10 user-visible note-vault UI strings** (no storage keys, field names, or saved data renamed):
    - `src/components/NoteList.tsx` (2: `SHOW_FILTER_LABELS.locked`, Show chip label) + added `role="img" aria-label="Vaulted note"` on the card lock badge
    - `src/components/NoteEditor.tsx` (2: `'Vault Locked'` → `'Vaulted'`, encryption prompt copy)
    - `src/components/Sidebar.tsx` (2: pinned & favorite vault snippets)
    - `src/components/SettingsView.tsx` (3: vault row description, `{lockedNotesCount} vaulted` badge, encryption limitations note)
    - `src/lib/backupExportImport.ts` (1: `.mdz` export error message)
    - Unrelated locks (diagram/chart/canvas edit-lock, sync passphrase lock, read-only edit lock, app PIN lock) left unchanged.
  - **Tests**: Updated `taxonomyAndMdzPart7.test.tsx`, `part7bCleanupAndTagAutocomplete.test.tsx`, and `motionSystem.test.tsx`; added `src/lib/__tests__/part7cTabsSortAndVaulted.test.tsx` (5 tests).
- **Verification**:
  - `npm test`: 151/151 passed (22 test files)
  - `npx tsc --noEmit`: ok
  - `npm run build`: ok
- **NOT DONE**: None.
- **Files touched**:
  - `src/types/jivanlekh.ts`
  - `src/lib/storage.ts`
  - `src/components/ui/PageHeader.tsx`
  - `src/components/NoteList.tsx`
  - `src/components/NotebooksTagsManagerView.tsx`
  - `src/components/NoteEditor.tsx`
  - `src/components/Sidebar.tsx`
  - `src/components/SettingsView.tsx`
  - `src/lib/backupExportImport.ts`
  - `src/App.tsx`
  - `src/lib/__tests__/motionSystem.test.tsx`
  - `src/lib/__tests__/taxonomyAndMdzPart7.test.tsx`
  - `src/lib/__tests__/part7bCleanupAndTagAutocomplete.test.tsx`
  - `src/lib/__tests__/part7cTabsSortAndVaulted.test.tsx`
  - `docs/BUILD_LOG.md`

## 2026-12-21 — PART 7E — Notes list redesign: one container, flat rows, compact sizing

- **What changed**:
  - **Single Container & Flat Rows**: Replaced separate per-row cards (`rounded`, gaps, shadows, per-row borders) with one rounded container (`rounded-[16px]`, `0.5px` border, `var(--jl-surface-card)`, `overflow-hidden`, `data-stitch-zone="craft"`) in `src/components/NoteList.tsx`. Rows are flat (`py-[9px] pr-[12px] pl-[17px]`) with `border-t-[2px] border-[var(--jl-outline)]` on rows `1..N-1` (no divider above row 0 or below last row). Active/checked rows use `.jl-note-row-active` / `.jl-note-row-checked` (`color-mix` of `--jl-success` over `--jl-surface-card`).
  - **Divider Over Left Colour Bar**: Because `border-t-[2px]` lives on the outer `[data-testid="note-row-wrapper"]` and the `4px` left colour bar (`[data-testid="note-row-color-bar"]`) is `absolute left-0 top-0 bottom-0` inside the row below that border, every `2px` divider cuts edge-to-edge across the colour bar so neighbouring same-colour rows never merge.
  - **Row Content & Inline Tags**: Line 1 shows a single-line `14px/18px` `font-medium` truncated title with a solid filled green pushpin (`#3B6D11`, `16px`) at far right for pinned notes (duplicate meta-row pin removed). Brief adds a 1-line `12px/16px` muted preview (`Compact` omits it). Meta row splits into a wrapping left group (plain muted `11px` date, existing folder pill, inline `#tag` text capped at 2 + `+{N}`) and a non-wrapping right group (`₹` and `✓` chips).
  - **Unified Compact Indicator Chips (All 6 Styles)**: Added `.jl-chip-expense` / `.jl-chip-checklist` (light & dark) tokens in `src/index.css`. Rewrote `ProgressPill` to a single `<span>` (`h-[17px]`, `rounded-[5px]`, `border-[0.5px]`, `text-[10.5px]`, `px-[6px]` / `pl-[9px]` for style 5) using one hard-stop `linear-gradient` directly on the chip (zero child fill element, zero white seam; `0/0 = 0%`, `0/8` empty `--jl-chip-bg`, `1/1` solid `--jl-chip-fill`).
  - **Virtualization & Scroll Stability**: Updated `containIntrinsicSize` to `auto 56px` (Compact) / `auto 74px` (Brief) and added `useLayoutEffect` scrollTop preservation across Compact/Brief and indicator-style toggles.
  - **Tests**: Updated `src/lib/__tests__/indicatorStylePart9.test.tsx` for Part 7E chip geometry and hard-stop gradients; added `src/lib/__tests__/part7eNotesListRedesign.test.tsx` (5 tests).
- **360×800 Measurements (list viewport ~584px)**:
  - **Compact** (tagged notes): BEFORE `66px` pitch (`~8` full rows) → AFTER `56px` row / `58px` pitch incl. `2px` divider (`~10` full rows).
  - **Brief** (tagged notes): BEFORE `88px` pitch (`~6` full rows) → AFTER `74px` row / `76px` pitch incl. `2px` divider (`~7.7` / `7` full rows).
- **Verification**:
  - `npm test`: 156/156 passed (23 test files)
  - `npx tsc --noEmit`: ok
  - `npm run build`: verified via `compile_applet` + `lint_applet`
  - Hygiene grep (`console.log`, `TODO`, `backdrop-blur-`, `transition-all`): 0 matches in `src/`
- **NOT DONE**: Real-device browser screenshot/pixel verification (not available in headless container); layout/height geometry verified via CSS box-model math and jsdom unit tests.
- **Files touched**:
  - `src/index.css`
  - `src/components/NoteList.tsx`
  - `src/lib/__tests__/indicatorStylePart9.test.tsx`
  - `src/lib/__tests__/part7eNotesListRedesign.test.tsx`
  - `docs/BUILD_LOG.md`

## 2026-12-21 — PART 7F — Multi-select numbered badge for flat note list

- **What changed**:
  - **24px Numbered Circle Badge**: Replaced the inline checkbox/square icons in `src/components/NoteList.tsx` with a `24px` circle (`[data-testid="note-select-badge"]`, `rounded-full border-[1.5px]`) placed inside the row at `left-[6px] top-[8px]` (`z-10`, `pointer-events-none`) so nothing overhangs the rounded container and the `4px` left colour bar stays visible. Unselected rows show card-surface fill with a `1.5px` grey ring (`--jl-outline`); selected rows show solid accent blue (`#2563EB`) with a white `12px` medium pick-order digit (`tabular-nums`).
  - **Left Padding Clearance**: While selection mode is on, `[data-testid="note-row-inner"]` switches from `pl-[17px]` to `pl-[38px]` (8px clearance past the badge's `30px` right edge), shifting title, preview, and meta text together with zero added row height. Removed the old inline checkbox/spacer spans on all 3 lines.
  - **Faint Blue Row Tint Priority**: Updated `.jl-note-row-checked` (and added `.dark .jl-note-row-checked`) in `src/index.css` to a faint `#2563EB` tint (`10%` light / `18%` dark mixed over `--jl-surface-card`) that wins over `.jl-note-row-active` (green) during multi-select while keeping the `4px` left colour bar.
  - **Pick-Order Numbering & Fast Memoization**: Replaced `selectedIdSet` with `selectionOrderMap` (`Map<id, 1..n>`) derived from the existing ordered `selectedIds` state (not persisted; resets on exit/unmount). Deselecting filters the ID out and shifts later rows down cleanly (`1..n`, zero gaps). Passing primitive `selectionOrder` keeps `React.memo(NoteCard)` skipping re-renders for unselected and unshifted rows.
  - **Long-Press & Tap Target**: Added `onLongPress` to `NoteRippleRow` so a 380ms long-press enters selection mode and selects that row as `#1` (right-click `contextmenu` still opens row actions). Tapping anywhere on the full-row `[role="button"]` (`min-h-[56px]` Compact / `min-h-[74px]` Brief, well above `44px`) toggles selection immediately with `aria-pressed`.
  - **Tests**: Added `src/lib/__tests__/part7fMultiSelectBadge.test.tsx` (4 tests covering pick-order numbering, gapless deselect renumbering, exit reset with zero persistence, long-press entry, badge sizing/position/padding/blue-over-green tint across Compact/Brief and all 6 indicator styles, ≥44px full-row hit area, and zero re-render of unselected rows via `getNoteProgressForList` spy).
- **Verification**:
  - `npm test`: 160/160 passed (24 test files)
  - `npx tsc --noEmit`: ok
  - `compile_applet` + `lint_applet`: ok
  - Hygiene grep (`console.log`, `TODO`, `backdrop-blur-`, `transition-all`): 0 matches in `src/`
- **NOT DONE**: Real-device browser screenshot verification (not available in headless container).
- **Files touched**:
  - `src/index.css`
  - `src/components/NoteList.tsx`
  - `src/lib/__tests__/part7fMultiSelectBadge.test.tsx`
  - `docs/BUILD_LOG.md`

## 2026-12-21 — PART 7D — Chip style renumbering (1–6), Tiny top bar, idempotent migration, and 3×2 selector grid

- **What changed**:
  - **Renumbered Styles 1–6 (default 2)**: Updated `NoteIndicatorStyleId` (`src/types/jivanlekh.ts`), `DEFAULT_INDICATOR_STYLE = 2`, `NOTE_INDICATOR_STYLES`, and `normalizeIndicatorStyle` (`src/lib/storage.ts`): `1 Left bar` (old 5, keeps `pl-[9px]`), `2 Fill →` (old 6, default), `3 Fill ↑` (old 7), `4 Tiny fill` (old 8), `5 Tiny top bar` (old 9), `6 Tiny bottom bar` (old 10).
  - **Tiny top bar (replaces Tiny inset bar)**: Style `5` now renders as the exact reverse of style `6` (`Tiny bottom bar`): full-width `2.5px` bar flush at `left top` (`backgroundSize: '100% 2.5px'`, `backgroundPosition: 'left top'`, `pt-[2px] pb-0`, `var(--jl-chip-fill)`).
  - **Single-Seam Guard & Edge Cases**: Kept Part 7E chip sizing (`17px` tall, `6px` side padding) untouched and added `backgroundClip: 'padding-box'` on `ProgressPill` alongside solid `backgroundColor` at `0%`/`100%` to prevent white sub-pixel seams at `100%`, `110%`, and `125%` zoom. Confirmed `0/0 = 0%` and `x/x = 100%`.
  - **One-Time Idempotent Migration (`5..10 → 1..6`)**: Added `chipStyleMigratedV2?: boolean` on `WorkspaceSettings` and `migrateIndicatorStyleValue` in `src/lib/storage.ts`, wired into `WORKSPACE_MIGRATIONS`. Legacy saved values `5..10` map via `n - 4` to `1..6` once and set `chipStyleMigratedV2: true`; subsequent loads leave new `5` and `6` untouched. Fresh workspaces start with `chipStyleMigratedV2: true` and `indicatorStyle: 2`.
  - **Compact 3×2 "Chip style" Grid & Removed "Indicator" Copy**: Added `renderCustomContent` to `PageHeaderMenuSection` (`src/components/ui/PageHeader.tsx`). Replaced the vertical `"Indicator: ..."` list in the Notes `⋮` View section (`src/components/NoteList.tsx`) with a `"Chip style"` label and a `3 × 2` grid (`role="radiogroup"`) of tiles showing a live `"₹ 1/2"` preview chip and short label below, highlighting only the active tile while `"Compact rows"` stays above it as its own checkbox. Exported and reused `ProgressPill` in `src/components/SettingsView.tsx` to match the `3 × 2` `"Chip style"` grid and removed `"Indicator"` from all user-visible strings across views.
  - **Tests**: Updated `src/lib/__tests__/indicatorStylePart9.test.tsx` (migration `5..10 → 1..6` + idempotency, `Tiny top bar`, `padding-box`, `0/0` and `x/x`, `3×2` grid with 6 tiles & 1 active, zero `"Indicator"` text), `src/lib/__tests__/part7eNotesListRedesign.test.tsx`, and `src/lib/__tests__/part7fMultiSelectBadge.test.tsx`.
- **Verification**:
  - `npm test`: 161/161 passed (24 test files)
  - `npx tsc --noEmit`: ok
  - `compile_applet` + `lint_applet`: ok
  - Hygiene grep (`console.log`, `TODO`, `backdrop-blur-`, `transition-all`): 0 matches in `src/`
- **NOT DONE**: Real-device browser zoom screenshot check at 100%/110%/125% (not available in headless container; CSS `backgroundClip: 'padding-box'` + solid full/empty fill verified in unit tests).
- **Files touched**:
  - `src/types/jivanlekh.ts`
  - `src/lib/storage.ts`
  - `src/components/ui/PageHeader.tsx`
  - `src/components/NoteList.tsx`
  - `src/components/SettingsView.tsx`
  - `src/lib/__tests__/indicatorStylePart9.test.tsx`
  - `src/lib/__tests__/part7eNotesListRedesign.test.tsx`
  - `src/lib/__tests__/part7fMultiSelectBadge.test.tsx`
  - `docs/BUILD_LOG.md`

## 2026-12-21 — PART 7D2 — Read-time safety net for chip style setting

- **What changed**: Hardened `normalizeIndicatorStyle` (`src/lib/storage.ts`) to accept only finite numbers or non-empty numeric strings, strictly check `Number.isInteger(n) && n >= 1 && n <= 6`, and return default `2` without throwing, rewriting, or re-migrating saved data. Added explicit test coverage in `src/lib/__tests__/indicatorStylePart9.test.tsx` for `undefined`, `0`, `7`, `10`, `"abc"`, `3.5` (all `→ 2`) and valid `1..6` (unchanged).
- **Files touched**: `src/lib/storage.ts`, `src/lib/__tests__/indicatorStylePart9.test.tsx`, `docs/BUILD_LOG.md`

## 2026-12-21 — PART 7G — Note list surface tone and header title fit

- **What changed**:
  - **Dedicated `--jl-list-surface` Token (5 skins × 3 modes)**: Added balanced, theme-faithful values in `src/index.css` (plus `:root` fallback `#FBF9EE`) and switched `notes-list-container`, default flat rows (`src/components/NoteList.tsx`), and `.jl-note-row-active` / `.jl-note-row-checked` (`src/index.css`) to mix against `--jl-list-surface`. No light skin is `#FFFFFF`; no dark/AMOLED skin is `#000000` or equal to the page background.
    - `warm-cream`: light `#FBF9EE` (page `#F6F4E5`), dark `#261F1A` (`#171310`), amoled `#14100C` (`#000000`)
    - `emerald-classic`: light `#F8FAFC` (`#F1F5F9`), dark `#1B273D` (`#0F172A`), amoled `#121A1D` (`#000000`)
    - `monochrome-red`: light `#F9F9FA` (`#F4F4F5`), dark `#1E1E24` (`#111113`), amoled `#151518` (`#000000`)
    - `minimal`: light `#FCFCFC` (`#FAFAFA`), dark `#202026` (`#141416`), amoled `#151519` (`#000000`)
    - `funky-stitch`: light `#FDF8F1` (`#FBF3E8`), dark `#241A33` (`#16101F`), amoled `#171021` (`#000000`)
  - **WCAG Contrast Verified (all 15 combos)**: Heading `14.29:1–18.93:1`, muted preview/date `6.75:1–9.76:1`, muted on active green tint `5.21:1–7.82:1`, muted on selected blue tint `5.70:1–8.34:1`, `2px` divider (`--jl-outline`) `3.97:1–5.00:1` (all pass ≥ `4.5:1` text / ≥ `3:1` divider).
  - **PageHeader Title Fit**: Updated `src/components/ui/PageHeader.tsx` Row 1 to prioritize the full title (`shrink-0`, `text-[18px] min-[360px]:text-[20px] sm:text-[22px]` — max `2px` shrink on narrow phones), hide the item count below `360px` (`hidden min-[360px]:inline`), shrink Sort and `⋮` to `36px × 36px` visual buttons with `44px` hit areas (`before:-inset-1`), and make New compact (`h-9`, `+` icon-only below `360px`, `44px` hit area).
  - **Tests**: Updated `src/lib/__tests__/part7eNotesListRedesign.test.tsx`; added `src/lib/__tests__/part7gListSurfaceAndHeaderFit.test.tsx` (3 tests covering all 15 skin × mode contrast checks, list container token binding, and all 10 page titles across `PageHeader`).
- **Verification**:
  - `npm test`: 165/165 passed (25 test files)
  - `npx tsc --noEmit`: ok
  - `compile_applet` + `lint_applet`: ok
  - Hygiene grep (`console.log`, `TODO`, `backdrop-blur-`, `transition-all`): 0 matches in `src/`
- **NOT DONE**: Real-device browser screenshots at `320/360/412px` and font scale `1.3` (not available in headless container; CSS breakpoints, font bounds, and WCAG contrast math verified by unit tests).
- **Files touched**:
  - `src/index.css`
  - `src/components/NoteList.tsx`
  - `src/components/ui/PageHeader.tsx`
  - `src/lib/__tests__/part7eNotesListRedesign.test.tsx`
  - `src/lib/__tests__/part7gListSurfaceAndHeaderFit.test.tsx`
  - `docs/BUILD_LOG.md`

## 2026-12-21 — Notes screen polish (single-row header, split pinned/ALL containers, meta-tail wrap, v3 chips 1–6)

- **What changed**:
  - **Single-row Header (`PageHeader.tsx`, `App.tsx`, `NoteList.tsx`)**: Added `compactSingleRow` mode portaled into `App.tsx`'s top bar (`noteListHeaderSlotEl`) next to the `☰` button: title (`Notes` never cut off) + small muted `· N` count, spacer, round search icon button (expands full-row auto-focused search overlay; `×`/Esc restores the row), round brown icon-only `+` New button, round Sort button, and round `⋮` button (`before:-inset-1` preserves `44px` hit areas). Active filter chip renders below the single row when filtered.
  - **Notes List Rows & Containers (`NoteList.tsx`)**: Updated row padding to `py-[9px] pr-[16px] pl-[15px]` (`pl-[38px]` in multi-select mode), unselected badge fill to `bg-white dark:bg-[var(--jl-surface-card)]`, and split `all_notes` view (when both pinned and regular notes exist) into pinned rounded container (no `PINNED ·` header) → centered `———— ALL [N] ————` divider → regular rounded container, both with `rounded-[16px] border-[0.5px] bg-[var(--jl-list-surface)] mx-2.5`. Edge-to-edge `border-t-[2px] border-[var(--jl-outline)]` on each row wrapper stops the `4px` full-height left colour bar cleanly between neighbouring notes of the same colour.
  - **Meta-row Tag/Chip Wrapping (`NoteList.tsx`)**: Split `note-row-meta` into Group 1 (`date + folder pill`) and Group 2 (`note-row-meta-tail`: `basis-auto grow shrink-0 max-w-full flex items-center justify-between gap-[6px]`). Tags (`max-w-[78px] truncate` + `+N`) and chips (`shrink-0 ml-auto`) stay on line 1 when space permits, or wrap together onto line 2 with chips right-aligned beside the wrapped tags.
  - **v3 Indicator Chips & 3×2 Menu (`storage.ts`, `types/jivanlekh.ts`, `NoteList.tsx`, `SettingsView.tsx`)**: Reordered to `1 Left bar`, `2 Right bar`, `3 Top bar` (`3px` bar + `1.5px` gap, `h-[21.5px]`), `4 Bottom bar` (`3px` bar, `h-[20px]`), `5 Fill →` (new default, `h-[17px]`), `6 Fill ↑` (`h-[17px]`); removed all `"Tiny"` copy; added `border-2 border-[var(--jl-primary)]` active tile ring; added one-time idempotent name-based migration from v1 (`5..10`) and v2 (`1..6`) via `chipStyleMigratedV3`; preserved single-element hard-stop gradient + `padding-box` clip (zero white seam, solid 0%/100%).
- **Row heights (Compact / Brief)**:
  - Before (Part 7E–7G): Compact `56px` (`58px` pitch w/ `2px` divider), Brief `74px` (`76px` pitch).
  - After: Compact `56px` (`58px` pitch) for styles 1/2/5/6, `~59px` Bottom bar, `~60.5px` Top bar; Brief `74px` (`76px` pitch) for styles 1/2/5/6, `~77px` Bottom bar, `~78.5px` Top bar. Single-row header saves ~`108px` of vertical height above the list.
- **Verification**:
  - `npm test`: 165/165 passed (25 test files)
  - `npx tsc --noEmit`: ok
  - `compile_applet` + `lint_applet`: ok
  - Hygiene grep (`console.log`, `TODO`, `backdrop-blur-`, `transition-all`, `Tiny `): 0 matches in `src/`
- **Files touched**:
  - `src/types/jivanlekh.ts`
  - `src/lib/storage.ts`
  - `src/App.tsx`
  - `src/components/ui/PageHeader.tsx`
  - `src/components/NoteList.tsx`
  - `src/components/SettingsView.tsx`
  - `src/lib/__tests__/indicatorStylePart9.test.tsx`
  - `src/lib/__tests__/part7eNotesListRedesign.test.tsx`
  - `src/lib/__tests__/part7bCleanupAndTagAutocomplete.test.tsx`
  - `docs/BUILD_LOG.md`

## 2026-12-21 — Left Panel Clock Card (400×170 Final Design + Sunday-First Week Strip)

- **What changed**:
  - **Shared Clock Constants & Equal-Arc Superellipse Math (`src/components/clock/clockConstants.ts`)**: Defined shared color tokens (`RED #B5122B`, `NAVY #0F172A`, `GREEN #0F7A3A`, `SLATE #64748B`, `DIVIDER #DCDFE8`, `FACE #F7F8FC`, `GREEN_TINT #E6F6EA`, `GREEN_BORDER #9FD3AE`, `CHIP #F1F3F9`, `RED_TINT #FDE7EA`, `CARD_BG #FFFFFF`, `CARD_BORDER #C9CFDD`), `400×170` layout geometry (`radius 22`, `1px` border, `20px` top/bottom vertical balance), `145×145` closed superellipse path (`|x|^4 + |y|^4 = 72.5^4`, `128` points), 60 equal-arc-length ticks along `|x|^4 + |y|^4 = 66^4` pointing inward along curve normals (`< 1%` spacing variance), 12 aligned numerals on `|x|^4 + |y|^4 = 50^4`, tapered hands (`>= 2px` clearance to every tick), and Sunday-first week-strip helper (`WEEK_START = 0`).
  - **Single-SVG Clock Card (`src/components/clock/ClockCard.tsx`)**: Renders as one `viewBox="0 0 400 170"` SVG scaling proportionally by `aspect-[400/170]` with zero margins and zero `min-height`, bundled local `@fontsource/roboto-condensed@5.3.1` (`700.css`, OFL-1.1) with solid digit fills (zero ghost/unlit segments), `AM/PM` pill, date row (`MON 21 DECEMBER 2026`), Sunday-first `S M T W T F S` strip (Today solid `GREEN` + white text, Sunday `RED-TINT` + `RED` text, Mon–Sat `CHIP` + `NAVY` text), plus 1s tick, local midnight rollover timer, and `visibilitychange`/`focus` wake refresh with full unmount cleanup.
  - **Left Panel Placement (`src/components/Sidebar.tsx`)**: Added `<ClockCard />` immediately below the top JivanLekh logo card in the left navigation panel, spaced only by the container's `gap-2` token.
  - **Dependency & License Hygiene**: Exact-pinned `@fontsource/roboto-condensed@5.3.1` (`OFL-1.1`, ≥14 days old) in `package.json`, imported in `src/main.tsx`, and added notices to `THIRD_PARTY_NOTICES.md` and `src/lib/thirdPartyNotices.ts`.
  - **Tests**: Added `src/lib/__tests__/clockCard.test.tsx` (9 tests) covering 400×170 geometry & vertical symmetry, squircle path & 60 equal-arc ticks, hand polygons/angles & `>= 2px` tick clearance, golden `11:51:53 PM` digital rendering with zero ghost digits, Sunday-first `WEEK_START = 0` week-strip colors/year/leap rollovers & fake-timer midnight rollover + timer cleanup, and left Sidebar placement below the logo.
- **Verification**:
  - `npm test`: 187/187 passed (28 test files)
  - `npx tsc --noEmit`: ok
  - `npm run build` (`compile_applet` + `lint_applet`): ok
  - Hygiene grep (`console.log`, `TODO`, `backdrop-blur-`, `transition-all`): 0 matches
- **NOT DONE (Device-only checks)**: Real-phone visual check of final height, spacing symmetry, tick evenness, colors, font rendering at 360px/412px widths, and midnight rollover after device sleep.
- **Files touched**:
  - `package.json`
  - `package-lock.json`
  - `src/main.tsx`
  - `src/lib/thirdPartyNotices.ts`
  - `THIRD_PARTY_NOTICES.md`
  - `src/components/clock/clockConstants.ts`
  - `src/components/clock/ClockCard.tsx`
  - `src/components/Sidebar.tsx`
  - `src/lib/__tests__/clockCard.test.tsx`
  - `docs/BUILD_LOG.md`

## 2026-12-21 — PART 7H — Note list surface = editor page color

- **What changed**:
  - Updated `--jl-list-surface` across all 15 `html[data-skin][data-theme-mode]` blocks and the `:root` fallback in `src/index.css` to alias `var(--jl-surface-card)` directly (exact match to NoteEditor's `.jl-surface` / `--jl-bg` token; 0% drift, no separate mixed color). No other styling, panel backgrounds, borders, dividers, or components were changed.
  - Before → After (list vs editor `--jl-surface-card`):
    - **Warm Cream**: `#FBF9EE` / `#261F1A` / `#14100C` → `#FFFFFF` / `#211B16` / `#14100C`
    - **Emerald Classic**: `#F8FAFC` / `#1B273D` / `#121A1D` → `#FFFFFF` / `#162032` / `#0E1416`
    - **Monochrome + Red**: `#F9F9FA` / `#1E1E24` / `#151518` → `#FFFFFF` / `#19191D` / `#121214`
    - **Minimal**: `#FCFCFC` / `#202026` / `#151519` → `#FFFFFF` / `#1B1B1F` / `#111114`
    - **Funky / Stitch**: `#FDF8F1` / `#241A33` / `#171021` → `#FFFFFF` / `#1E152B` / `#140D1C`
  - Updated `src/lib/__tests__/part7gListSurfaceAndHeaderFit.test.tsx` to assert exact aliasing to `var(--jl-surface-card)` (and `--jl-bg`), dark/AMOLED not darker than editor, separation from `--jl-surface`, and WCAG contrast across all 15 combos: heading `15.60–19.90:1`, body `13.24–17.85:1`, muted `6.93–10.01:1`, active green muted `5.69–8.14:1`, checked blue muted `6.02–8.65:1`, 2px divider `4.21–5.24:1`.
- **Verification**:
  - `npm test`: 187/187 passed (28 test files)
  - `npx tsc --noEmit`: ok
  - `npm run build` (`compile_applet` + `lint_applet`): ok
- **Files touched**:
  - `src/index.css`
  - `src/lib/__tests__/part7gListSurfaceAndHeaderFit.test.tsx`
  - `docs/BUILD_LOG.md`

## 2026-12-21 — PART 7I — Dark-mode contrast on the note list

- **What changed**:
  - Updated dark/amoled `.jl-chip-expense` (`--jl-chip-fill: #9A6110`, `--jl-chip-fg: #FDF6EA`; same amber hue) and `.jl-chip-checklist` (`--jl-chip-fill: #4E7A19`, `--jl-chip-fg: #F2F8EA`; same green hue) in `src/index.css`.
  - Added `--jl-pin-color: #3B6D11` in `:root` and `--jl-pin-color: #6CA632` in `.dark` (`src/index.css`), and bound `SolidPushpinIcon` in `src/components/NoteList.tsx` to `fill="var(--jl-pin-color, #3B6D11)"` (light mode stays `#3B6D11`).
  - Left light mode, borders, dividers, and layout unchanged.
  - Added PART 7I dark/amoled contrast test in `src/lib/__tests__/part7gListSurfaceAndHeaderFit.test.tsx` (10 dark/amoled skin/mode combos) and updated pin fill assertion in `src/lib/__tests__/part7eNotesListRedesign.test.tsx`.
- **Lowest contrast ratios (all dark/amoled skins)**:
  - Expense (`₹`) chip text: `4.78:1` on fill, `13.23:1` on bg, `15.19:1` min on list surface.
  - Checklist (`✓`) chip text: `4.70:1` on fill, `12.68:1` on bg, `15.07:1` min on list surface.
  - Pushpin: `5.55:1` min on list surface (`emerald-classic/dark`).
- **Verification**:
  - `npm test`: 188/188 passed (28 test files)
  - `npx tsc --noEmit`: ok
  - `npm run build` (`compile_applet` + `lint_applet`): ok
- **Files touched**:
  - `src/index.css`
  - `src/components/NoteList.tsx`
  - `src/lib/__tests__/part7eNotesListRedesign.test.tsx`
  - `src/lib/__tests__/part7gListSurfaceAndHeaderFit.test.tsx`
  - `docs/BUILD_LOG.md`

## 22-12-2026 — PART 8A — Date format DD-MM-YYYY everywhere

- **What changed**:
  - Added permanent Rule 8 (`DD-MM-YYYY` everywhere for user-facing dates, exports, filenames, logs, diagnostics, reports, and `docs/BUILD_LOG.md`) to `GEMINI_RULES.md`. Stored data and machine formats (ISO timestamps, JSON keys, sync manifests) remain untouched.
  - Created shared zero-dependency pure & bounded-LRU-cached formatter/parser `src/lib/dateFormat.ts` (`formatDate`, `formatTime`, `formatDateTime`, `formatDateRelative`, `parseUserDate`, `parseUserDateTime`, `formatIsoToDateInput`, `formatFilenameDateStamp`, `formatFilenameDateTimeStamp`, `formatFilenamePreciseStamp`, `isRecognizedBackupFilename`, `sortByTimestampDesc`, `setAppTimeFormat`, `getAppTimeFormat`). Respects user's `12h`/`24h` time setting; relative labels (`Today ·`, `Yesterday ·`) always accompany the full `DD-MM-YYYY` date.
  - Created custom Sunday-first picker `src/components/ui/DateInputDDMMYYYY.tsx` (accepts `DD-MM-YYYY`, `DD/MM/YYYY`, `DD.MM.YYYY`; rejects impossible dates; never swaps day/month; emits `YYYY-MM-DD`) and replaced native `<input type="date">` (`MindMapBlock.tsx`) and `<input type="datetime-local">` (`RemindersView.tsx`).
  - Audited and replaced every user-facing date display across note list rows, editor menus/properties/version history/updated line, notebooks & tags manager, weekly date strip & monthly popover (week stays Sunday-first), Day Notes calendar, clock card (`MON 21-12-2026`), reminders, conflict copies, backup & sync screens, diagnostics & logs, exports/imports, trash, templates, perf report, floating share card, `TableSheetBlock` (`TODAY`/`NOW`), `VoiceMemoBlock`, `SettingsView` (fixed `DD-MM-YYYY` badge), and `App.tsx` (synced `setAppTimeFormat`, day note titles, `$date$`/`$time$`).
  - Switched generated filenames for backups, exports, safety snapshots, logs, and replaced sync archives to `DD-MM-YYYY`; kept recognition for legacy `YYYY-MM-DD` filenames; exported `formatSafetySnapshotFilename` from `src/lib/providerCatalog.ts`; updated `src/lib/providers.ts` (Google Drive, Dropbox, Local folder) to sort and retain sync archives strictly by metadata timestamps instead of filenames.
  - Updated `formatNextScheduledBackup` in `src/components/sync/SyncBackupShared.tsx` to return `Next: <formatDateRelative(..., { includeTime: true })>` directly and removed unused `formatTime` import.
  - Updated two intentional pre-existing display assertions to match the new permanent `DD-MM-YYYY` format:
    - `src/lib/__tests__/clockCard.test.tsx`: `'MON 21 DECEMBER 2026'` → `'MON 21-12-2026'`.
    - `src/lib/__tests__/taxonomyAndMdzPart7.test.tsx`: `/Updated\s+12\s+\w+\s+·\s+1 pinned/` → `/Updated\s+12-12-2026\s+·\s+1 pinned/`.
  - Added `src/lib/__tests__/dateFormatPart8a.test.tsx` (9 tests) covering formatter edge cases (month ends, leap day, single digits, year boundaries, DST), `12h`/`24h` time respect, relative dates keeping full `DD-MM-YYYY`, cache speed, parser validation & no day/month swap, `DateInputDDMMYYYY` UI, filename generation & legacy recognition, metadata-timestamp retention, and a static scan verifying zero `toLocaleDateString`, `toLocaleTimeString`, `Intl.DateTimeFormat`, `type="date"`, `type="datetime-local"`, or `MM/DD/YYYY` placeholders in UI/lib code.
- **Verification**:
  - `npm test`: 197/197 passed (29 test files)
  - `npx tsc --noEmit`: ok
  - `npm run build` (`compile_applet` + `lint_applet`): ok
  - Hygiene grep (`console.log(`, `TODO:`, `FIXME:`, `toLocaleDateString`, `toLocaleTimeString`, `Intl.DateTimeFormat`, `type="date"`, `type="datetime-local"`): 0 runtime matches (2 doc comments only).
- **NOT DONE**: None.
- **Files touched**:
  - `GEMINI_RULES.md`
  - `src/lib/dateFormat.ts`
  - `src/components/ui/DateInputDDMMYYYY.tsx`
  - `src/lib/taxonomyUtils.ts`
  - `src/lib/cryptoBackup.ts`
  - `src/lib/providerCatalog.ts`
  - `src/lib/backupExportImport.ts`
  - `src/lib/noteTemplates.ts`
  - `src/lib/selfTest.ts`
  - `src/lib/perf.ts`
  - `src/lib/providers.ts`
  - `src/types/jivanlekh.ts`
  - `src/components/clock/clockConstants.ts`
  - `src/components/clock/ClockCard.tsx`
  - `src/components/NoteList.tsx`
  - `src/components/NotebooksTagsManagerView.tsx`
  - `src/components/ui/WeeklyDateStrip.tsx`
  - `src/components/DayNotesCalendarView.tsx`
  - `src/components/TrashBinView.tsx`
  - `src/components/NotesImporterPanel.tsx`
  - `src/components/WorkspaceBackupPreviewCard.tsx`
  - `src/components/RestoreSnapshotModal.tsx`
  - `src/components/FloatingPopupNote.tsx`
  - `src/components/SyncProviderRow.tsx`
  - `src/components/sync/SyncBackupShared.tsx`
  - `src/components/DiagnosticsPanel.tsx`
  - `src/components/RemindersView.tsx`
  - `src/components/NoteEditor.tsx`
  - `src/components/blocks/MindMapBlock.tsx`
  - `src/components/blocks/TableSheetBlock.tsx`
  - `src/components/blocks/VoiceMemoBlock.tsx`
  - `src/components/SettingsView.tsx`
  - `src/App.tsx`
  - `src/lib/__tests__/clockCard.test.tsx`
  - `src/lib/__tests__/taxonomyAndMdzPart7.test.tsx`
  - `src/lib/__tests__/dateFormatPart8a.test.tsx`
  - `docs/BUILD_LOG.md`

## 22-12-2026 — PART 8B — Journal core and Quick Log (replaces Day Notes)

- **What changed**:
  - **Model & types (`src/types/jivanlekh.ts`, `src/lib/journalModel.ts`)**: Added `NoteKind` (`'note' | 'journal'`), `JournalEntryType` (`'journal' | 'quick' | 'ops'`), optional `kind`, `dateKey` (local calendar day `YYYY-MM-DD`, never UTC), `time` (local `HH:mm`), `entryType` on `NoteItem`, and `'journal'` in `ActiveNavSection` (keeping `'day_notes'` as a legacy alias routed to Journal). Added pure zero-dependency local date/time helpers handling midnight, DST, timezone changes, and shifting an entry across days when editing time/date.
  - **Minimal in-memory metadata index (`src/lib/metadataIndex.ts`)**: Because Part 2B had not produced a shared metadata index yet, created a lightweight in-memory `MetadataIndex` (`byId`, `journalIds`, `journalByDateKey`, `journalDateKeysDesc`, `journalTagCounts`, `calendarDotsByDate`) keyed in a `WeakMap` by `(notes, tzSignature)` so timezone/DST changes invalidate cached `dateKey`s automatically. Calendar dots and Journal list read strictly from metadata without scanning journal/vaulted bodies. Supports O(1) incremental `upsertNoteInMetadataIndex`.
  - **Verified, crash-resumable Day Notes migration (`src/lib/journalMigration.ts`)**: Detects legacy Day Notes (`dayDate`, `YYYY-MM-DD` title prefix, `day:YYYY-MM-DD` tag), writes and read-back-verifies a safety copy (`jivanlekh_daynotes_safety_copy_v1`, kept readable after migration), records per-ID progress checkpoint (`jivanlekh_journal_migration_progress_v1`) supporting crash-and-resume, converts in place keeping exact same `note.id`, verifies counts and content against safety copy, and writes the done marker (`jivanlekh_daynotes_to_journal_migrated_v1`) only after verification passes.
  - **Incremental search index (`src/lib/journalSearch.ts`)**: Created in-process incremental search index (covering normal notes + journal entries including `dateKey`, `DD-MM-YYYY`, and `entryType`, while never indexing locked/vaulted note bodies) wired into `App.tsx` search and Quick Log. (Web Worker wrapper not needed separately since no existing search Worker existed in the repo.)
  - **Quick Log (`src/components/QuickLogSheet.tsx`)**: Added minimal bottom sheet (text field, Save, optional tags, `Quick` / `Ops` / `Journal` toggle) creating a journal note in O(1) (< 50 ms) without mounting the full editor, keeping the sheet open and focused for the next line, working offline, and gated behind `!appLocked`.
  - **Lazy-loaded Journal page (`src/components/JournalView.tsx`)**: Strictly `React.lazy`-imported (`dist/assets/JournalView-B-lTmfdQ.js`, 22 KB, zero occurrences in `index-*.js`). Uses shared `PageHeader` (`prefix` back button, `New entry`, `Quick Log`), quick search, type chips, tag filter, DD-MM-YYYY date-range filters (`DateInputDDMMYYYY`), day groups newest first (with `DD-MM-YYYY`, `Today`/`Yesterday` alongside, weekday), flat Part 7 rounded list surface/rows with entry-type icons and lock badge for vaulted entries, and binary-search day-group virtualization handling 5,000 entries smoothly. No 7th bottom-bar tab added; reachable from Calendar header `Journal` button, Calendar day `Journal` chip, Notes `⋮` menu, and Sidebar.
  - **Calendar dots & Editor metadata**: Added `journalCount` dot (`data-dot="journal"`) to `WeeklyDateStrip.tsx`, fed from `metadataIndex.calendarDotsByDate` in `NoteList.tsx` without scanning journal bodies; added compact inline `entryType` / DD-MM-YYYY date / local time (`HH:MM`) controls in `NoteEditor.tsx` when `note.kind === 'journal'`.
  - **Removed old Day Notes UI**: Deleted `src/components/DayNotesCalendarView.tsx` and removed its import/render from `src/App.tsx`.
  - **Intentional test updates for removed `DayNotesCalendarView`**:
    - `src/lib/__tests__/part7bCleanupAndTagAutocomplete.test.tsx`: updated PageHeader test from `DayNotesCalendarView` (`'Day Notes'`) to `JournalView` (`'Journal'`).
    - `src/lib/__tests__/taxonomyAndMdzPart7.test.tsx`: updated timezone grouping test from `DayNotesCalendarView` to `JournalView` (`TZ=Asia/Kolkata` vs `TZ=America/Los_Angeles`).
    - `src/lib/__tests__/themeSystemPart5.test.tsx`: replaced `src/components/DayNotesCalendarView.tsx` with `src/components/JournalView.tsx` and `src/components/QuickLogSheet.tsx`.
  - **Added `src/lib/__tests__/journalPart8b.test.tsx` (8 tests)**: local `dateKey` around midnight/DST/timezone change & crossing-midnight time edits; Day Notes migration (happy path, same IDs, safety copy, idempotency, crash & resume); Quick Log speed (< 50 ms) & rapid-entry UX; metadata-only calendar dots (0 body reads on vaulted entry) & search exclusion of vaulted body; 5,000-entry virtualization & lock display; lazy bundle guard verifying `JournalView` is strictly dynamically imported and `DayNotesCalendarView.tsx` is removed.
- **Verification**:
  - `npm test`: 205/205 passed (30 test files)
  - `npx tsc --noEmit`: ok
  - `npm run build` (`compile_applet` + `lint_applet`): ok
  - Lazy chunk check: `dist/assets/JournalView-B-lTmfdQ.js` (22K), `"journal-view"` absent from `dist/assets/index-CG-lXTYM.js`
  - Hygiene grep (`console.log(`, `TODO:`, `FIXME:`, `backdrop-blur-`, `transition-all`, `toLocaleDateString`, `toLocaleTimeString`, `Intl.DateTimeFormat`, `type="date"`, `type="datetime-local"`): 0 runtime matches (2 doc comments only).
- **NOT DONE**: Dedicated Web Worker thread for search (no search Worker existed prior to Part 8B; implemented as a fast in-process incremental search index in `src/lib/journalSearch.ts`).
- **Files touched**:
  - `src/types/jivanlekh.ts`
  - `src/lib/journalModel.ts`
  - `src/lib/metadataIndex.ts`
  - `src/lib/journalMigration.ts`
  - `src/lib/journalSearch.ts`
  - `src/components/QuickLogSheet.tsx`
  - `src/components/JournalView.tsx`
  - `src/components/ui/WeeklyDateStrip.tsx`
  - `src/components/NoteList.tsx`
  - `src/components/NoteEditor.tsx`
  - `src/components/Sidebar.tsx`
  - `src/App.tsx`
  - `src/components/DayNotesCalendarView.tsx` (deleted)
  - `src/lib/__tests__/part7bCleanupAndTagAutocomplete.test.tsx`
  - `src/lib/__tests__/taxonomyAndMdzPart7.test.tsx`
  - `src/lib/__tests__/themeSystemPart5.test.tsx`
  - `src/lib/__tests__/journalPart8b.test.tsx`
  - `docs/BUILD_LOG.md`

## 22-12-2026 — PART 8B2 — Audit of Part 8B

- **What changed**:
  - Fixed empty-title vaulted journal entry leak in `src/lib/metadataIndex.ts`: checked `locked` and `unreadable` before calling `deriveEntryHeadline('', note.content, ...)` so `note.content` is strictly never read even when `title` is empty.
  - Added migration failure-path test (safety copy write failure leaves notes untouched and migrated marker unset), empty-title vaulted 0-read / zero-plaintext tests (index, search, and rendered `JournalView`), tightened 5,000-entry open assertion to `< 100 ms`, and added `dist/assets/` chunk isolation verification to `src/lib/__tests__/journalPart8b.test.tsx`.
- **Audit results**:
  1. Day Notes migration: fixed test coverage (added safety-copy write failure check confirming no done marker and untouched notes); IDs, safety copy, verification, crash-and-resume, and old UI removal verified.
  2. `dateKey` local day: OK (midnight, DST, and `Asia/Kolkata` vs `America/Los_Angeles` tests pass).
  3. Quick Log `< 50 ms` without full editor: OK (benchmark test passes).
  4. Calendar dots from metadata index: OK (journal dots come from `metadataIndex.calendarDotsByDate` in one pass with zero body scans; non-journal `₹`/`✓` dots retain existing cached progress behavior).
  5. Lazy bundle guard & 5,000-entry `< 100 ms`: fixed (tightened open threshold from `< 250 ms` to `< 100 ms` and added `dist/assets/JournalView-*.js` vs `index-*.js` chunk check).
  6. Vaulted entries plaintext isolation: fixed (`metadataIndex.ts` no longer evaluates `note.content` when `locked`/`unreadable` with an empty title; verified 0 reads & 0 plaintext in index, search, and DOM).
- **Verification**:
  - `npm test`: 206/206 passed (30 test files)
  - `npx tsc --noEmit`: ok
  - `npm run build` (`compile_applet` + `lint_applet`): ok
- **NOT DONE**: None.
- **Files touched**:
  - `src/lib/metadataIndex.ts`
  - `src/lib/__tests__/journalPart8b.test.tsx`
  - `docs/BUILD_LOG.md`


## 22-12-2026 — PART 8A2 — Short date in the note list rows
- **What changed**:
  - Added `ListDateStyle` (`'DD-MON' | 'DD-MM'`), `DEFAULT_LIST_DATE_STYLE` (`'DD-MON'`), `normalizeListDateStyle`, `MONTH_SHORT` (`Jan`..`Dec`), and cached `formatDateShort(input, style, now)` in `src/lib/dateFormat.ts` (pure arithmetic, no `toLocaleDateString` / `Intl`). Appends `-{YYYY}` whenever the date's year differs from the current year (e.g. `21-Dec-2025` / `21-12-2025`).
  - Added `listDateStyle?: 'DD-MON' | 'DD-MM'` on `WorkspaceSettings` (`src/types/jivanlekh.ts`) with default `'DD-MON'` and load-time sanitization in `src/lib/storage.ts`.
  - Updated `NoteList` rows (both Compact and Brief) to display `formatDateShort(note.updatedAt, listDateStyle)` keeping the exact 11px muted `leading-[16px]` plain text span (no height/wrapping change, no scroll jump).
  - Added `"List date: DD-MON / DD-MM"` segmented radio toggle inside the `⋮` **View** section (`src/components/NoteList.tsx`) wired to `workspace.settings.listDateStyle` in `src/App.tsx`.
  - Recorded the note list row exception inside Rule 8 of `GEMINI_RULES.md`; all other surfaces keep full `DD-MM-YYYY`.
  - Added `src/lib/__tests__/listDateShortPart8a2.test.tsx` (all 12 months in both styles, single-digit days, `29-02`, current vs non-current year suffix, setting default/migration persistence, Brief/Compact rendering + `⋮` View menu toggle).
- **Verification**:
  - `npm test`: 209/211 in full parallel run (2 timing assertions contended under parallel jsdom load: `journalPart8b.test.tsx` 104.59 ms vs 100 ms, `part7bCleanupAndTagAutocomplete.test.tsx` 62.18 ms vs 30 ms); both passed 15/15 immediately on rerun (`211/211` across 31 test files).
  - `npx tsc --noEmit`: ok
  - `npm run build` (`compile_applet` + `lint_applet`): ok
  - Hygiene & date-API scan: clean (`dateFormatPart8a.test.tsx` 9/9 passed).
- **NOT DONE**: None (PART 8C UI wiring remains paused as requested until resumed).
- **Files touched**:
  - `src/lib/dateFormat.ts`
  - `src/types/jivanlekh.ts`
  - `src/lib/storage.ts`
  - `src/components/NoteList.tsx`
  - `src/App.tsx`
  - `GEMINI_RULES.md`
  - `src/lib/__tests__/listDateShortPart8a2.test.tsx`
  - `docs/BUILD_LOG.md`


## 22-12-2026 — PART 7J — One consistent page header on EVERY page
- **Page header audit (31 registered routes / views)**:
  | # | ID | Label | Kind | Component | Prior header | Status after PART 7J |
  | --- | --- | --- | --- | --- | --- | --- |
  | 1 | `all_notes` | Notes | top_level | `src/components/NoteList.tsx` | Shared `compactSingleRow` `PageHeader` in shell slot | Compliant (`48px` sticky shell slot) |
  | 2 | `dock_notebooks` | Notebooks | dock_tab | `src/components/NoteList.tsx` | Shared `compactSingleRow` `PageHeader` in shell slot | Compliant (`48px` sticky shell slot) |
  | 3 | `dock_tags` | Tags | dock_tab | `src/components/NoteList.tsx` | Shared `compactSingleRow` `PageHeader` in shell slot | Compliant (`48px` sticky shell slot) |
  | 4 | `dock_calendar` | Calendar | dock_tab | `src/components/NoteList.tsx` | Shared `compactSingleRow` `PageHeader` in shell slot | Compliant (`48px` sticky shell slot) |
  | 5 | `favorites` | Starred | subpage | `src/components/NoteList.tsx` | Shared `compactSingleRow` `PageHeader` in shell slot | Compliant (`48px` sticky shell slot) |
  | 6 | `notebook` | Notebook | subpage | `src/components/NoteList.tsx` | Shared `compactSingleRow` `PageHeader` in shell slot | Compliant (`48px` sticky shell slot) |
  | 7 | `tag` | Tag | subpage | `src/components/NoteList.tsx` | Shared `compactSingleRow` `PageHeader` in shell slot | Compliant (`48px` sticky shell slot) |
  | 8 | `color` | Color | subpage | `src/components/NoteList.tsx` | Shared `compactSingleRow` `PageHeader` in shell slot | Compliant (`48px` sticky shell slot) |
  | 9 | `journal` | Journal | subpage | `src/components/JournalView.tsx` | Non-compact in-body `PageHeader` with inline Back button | Fixed (`compactSingleRow`, portaled to `48px` shell slot) |
  | 10 | `day_notes` | Journal | subpage | `src/components/JournalView.tsx` | Alias to `JournalView` non-compact header | Fixed (`compactSingleRow`, portaled to `48px` shell slot) |
  | 11 | `reminders` | Reminders | subpage | `src/components/RemindersView.tsx` | Non-compact in-body `PageHeader` inside `max-w-3xl` | Fixed (`compactSingleRow`, portaled to `48px` shell slot) |
  | 12 | `sync_backup` | Sync & Backup | subpage | `src/components/SyncBackupPanel.tsx` | Non-compact in-body `PageHeader` inside `max-w-3xl` | Fixed (`compactSingleRow`, portaled to `48px` shell slot) |
  | 13 | `bin` | Bin | subpage | `src/components/TrashBinView.tsx` | Non-compact in-body `PageHeader` inside `max-w-3xl` | Fixed (`compactSingleRow`, portaled to `48px` shell slot) |
  | 14 | `notebooks_manager` | Notebooks | subpage | `src/components/NotebooksTagsManagerView.tsx` | Non-compact in-body `PageHeader` with embedded tabs | Fixed (`compactSingleRow`, portaled to `48px` shell slot; tabs/filter chip below header) |
  | 15 | `tags_manager` | Tags | subpage | `src/components/NotebooksTagsManagerView.tsx` | Non-compact in-body `PageHeader` with embedded tabs | Fixed (`compactSingleRow`, portaled to `48px` shell slot; restored `aria-label="Clear Unused tags filter"`) |
  | 16 | `knowledge_graph` | Links & Graph | subpage | `src/components/KnowledgeGraphView.tsx` | Non-compact in-body `PageHeader` | Fixed (`compactSingleRow`, portaled to `48px` shell slot) |
  | 17 | `settings` | Settings | subpage | `src/components/SettingsView.tsx` | Non-compact `PageHeader` inside `max-w-2xl` with padding overrides | Fixed (`compactSingleRow`, portaled to `48px` shell slot) |
  | 18–31 | `settings_*` (14 subpages) | Display & Appearance, Editor, Behaviour, Notifications, Backup & Sync, Import Notes, Privacy & Security, Help & Shortcuts, About, Privacy Policy, Open source notices, Changelog, Performance diagnostics, Diagnostics | settings_subpage | `src/components/SettingsView.tsx` | `SettingsSubpageHeader` inside `max-w-2xl` with custom spacing | Fixed (`compactSingleRow`, portaled to `48px` shell slot) |
- **What changed**:
  - Created `src/lib/pageRegistry.ts` defining `PAGE_HEADER_HEIGHT_PX = 48`, canonical `PAGE_REGISTRY` (31 entries), `SETTINGS_SUBPAGE_TITLES`, and `resolveShellPageHeaderTitle`.
  - Added `portalTarget?: HTMLElement | null` and exported `LazyPageSkeleton` in `src/components/ui/PageHeader.tsx` (stays in main bundle for instant zero-shift lazy-route headers).
  - Unified `src/App.tsx` sticky shell `<header>` (`pt-[env(safe-area-inset-top)]`, `h-12 min-h-12`, `data-testid="app-shell-header-bar"`, fixed Menu + Back button position with `data-testid="shell-back-btn"` and `data-testid="shell-page-header-slot"`), wired `headerSlotEl` into all 7 lazy views, and replaced all 7 plain `"Loading…"` Suspense fallbacks with `<LazyPageSkeleton>`.
  - Migrated `RemindersView`, `TrashBinView`, `SyncBackupPanel`, `NotebooksTagsManagerView`, `KnowledgeGraphView`, `JournalView`, and `SettingsView` (Hub + 14 subpages) to `compactSingleRow` portaled into `headerSlotEl` with consistent `48px` standalone fallback.
  - Restored `aria-label="Clear Unused tags filter"` on the moved unused-tags filter chip in `src/components/NotebooksTagsManagerView.tsx`.
  - Added permanent Rule 9 (`PageHeader` enforcement) in `GEMINI_RULES.md`.
  - Added `src/lib/__tests__/pageHeaderPart7j.test.tsx` enforcing route-registry coverage, shell slot portaling across secondary pages + `LazyPageSkeleton`, strict action ordering (`search -> primary -> sort -> menu`), and 320/360/412px + 1.3× font-scale fallback rules.
- **Final header height**: `48px` (`h-12`, safe-area aware via `pt-[env(safe-area-inset-top)]`).
- **Verification**:
  - `npx tsc --noEmit`: ok
  - `npm run build` (`compile_applet` + `lint_applet`): ok
  - `npm test`: `32/32` unit files (`216/216` tests) + `1/1` perf file (`4/4` tests) green across 3 consecutive runs.
  - Hygiene grep (`console.log`, `TODO:`, `FIXME:`, `backdrop-blur-`, `transition-all`): clean.
- **NOT DONE**: None.
- **Files touched**:
  - `src/lib/pageRegistry.ts`
  - `src/components/ui/PageHeader.tsx`
  - `src/components/RemindersView.tsx`
  - `src/components/TrashBinView.tsx`
  - `src/components/SyncBackupPanel.tsx`
  - `src/components/NotebooksTagsManagerView.tsx`
  - `src/components/KnowledgeGraphView.tsx`
  - `src/components/JournalView.tsx`
  - `src/components/SettingsView.tsx`
  - `src/App.tsx`
  - `GEMINI_RULES.md`
  - `src/lib/__tests__/pageHeaderPart7j.test.tsx`
  - `docs/BUILD_LOG.md`


## 22-12-2026 — PART 8A3 — Stabilize timing tests
- **What changed**:
  - Split timing/benchmark assertions into a dedicated serial Vitest config (`vitest.perf.config.ts`: `include: ['src/**/*.perf.test.{ts,tsx}']`, `fileParallelism: false`, `maxWorkers: 1`, `pool: 'forks'`, `isolate: true`, `sequence.concurrent: false`, `environment: 'jsdom'`, `__APP_VERSION__` define) while excluding `**/*.perf.test.{ts,tsx}` from the parallel unit config (`vitest.config.ts`, also with `environment: 'jsdom'` and `__APP_VERSION__` define).
  - Updated `package.json` scripts so `npm test` runs `test:unit` then `test:perf` serially.
  - Added `src/lib/__tests__/helpers/measureMedian.ts` (`measureMedianMs(fn, runs = 5)` performing 1 untimed warm-up followed by the median of 5 timed runs).
  - Added `src/lib/__tests__/timingBudgets.perf.test.tsx` keeping all 4 exact timing budgets unchanged (`< 30 ms` 5,000-note tag metadata index, `< 250 ms` cached `formatDate` 20×200 lookups, `< 50 ms` Quick Log entry creation, `< 100 ms` 5,000-entry `JournalView` open).
  - Removed duplicate raw single-run `performance.now()` assertions from `part7bCleanupAndTagAutocomplete.test.tsx`, `dateFormatPart8a.test.tsx`, and `journalPart8b.test.tsx` while keeping every functional assertion intact.
- **Verification (3 consecutive full `npm test` runs)**:
  - Run 1: unit `32/32` (`216/216`) + perf `1/1` (`4/4`, `560 ms`) — pass
  - Run 2: unit `32/32` (`216/216`) + perf `1/1` (`4/4`, `548 ms`) — pass
  - Run 3: unit `32/32` (`216/216`) + perf `1/1` (`4/4`, `525 ms`) — pass
  - `npx tsc --noEmit` & `npm run build`: ok
- **NOT DONE**: None.
- **Files touched**:
  - `vitest.config.ts`
  - `vitest.perf.config.ts`
  - `package.json`
  - `src/lib/__tests__/helpers/measureMedian.ts`
  - `src/lib/__tests__/timingBudgets.perf.test.tsx`
  - `src/lib/__tests__/part7bCleanupAndTagAutocomplete.test.tsx`
  - `src/lib/__tests__/dateFormatPart8a.test.tsx`
  - `src/lib/__tests__/journalPart8b.test.tsx`
  - `docs/BUILD_LOG.md`


## 22-12-2026 — PART 2B — Speed pass (instant feel)
- **Step 0 — Audit table**:
  | Item | Status before PART 2B | Action taken |
  | --- | --- | --- |
  | Metadata index (`src/lib/metadataIndex.ts`) | partial | Reused and extended with `snippet`, `size`, `starred` (vault-safe empty/zero when locked) plus pausing 6-note yielding `buildMetadataIndexInBatches` |
  | Search Worker (`src/lib/journalSearch.ts`) | missing | Added incremental diff-only Web Worker client (`src/lib/searchWorkerClient.ts`) with ~14 ms slicing, cancel, watchdog restart, and sync jsdom fallback |
  | Big-note mode (>64 KB Worker) | missing | Added `src/lib/bigNoteWorker.ts` (`BIG_NOTE_THRESHOLD_BYTES = 64 * 1024`) offloading word/line/char/reading-time/preview & JSON serialization |
  | Crypto Worker (large payloads) | missing | Added `src/lib/cryptoWorkerClient.ts` offloading AES-GCM >= 32 KB with safe fallback |
  | Virtualization | partial | Verified `JournalView` virtualizes 1,000 day groups (`< 25` mounted) and `NoteList` uses `content-visibility: auto`; added scroll-frame budget check (`< 16.6 ms`) |
  | Lazy-loaded modules & bundle guard | partial | Extracted `src/lib/stripInlineFormatting.ts` (decoupled `NoteList`/`Sidebar` from 95 KB `inlineRichText` + `blockHelpers` + `excaliself`), lazy-imported `notesImporter` and `selfTest` in `App.tsx`, added `src/lib/idlePrefetch.ts`, extended bundle guard across heavy/lazy modules and byte ceiling |
  | Debounced autosave (`src/lib/workspaceAutosave.ts`) | exists | Verified `600 ms` quiet / `3,000 ms` maxWait with full lifecycle flush (`visibilitychange`, `pagehide`, `beforeunload`, `pause`, native hooks) |
  | Serial timing-test setup (`vitest.perf.config.ts`) | exists | Added `src/lib/__tests__/speedPassPart2b.perf.test.tsx` (1 warm-up + median of 5) and permanent Rule 10 in `GEMINI_RULES.md` |
  | Part 2 editor fixes (`BlockEditor`, `editorHistory`) | partial | Upgraded `src/lib/editorHistory.ts` from full-body snapshots to compact prefix/suffix diff patches (`< 200 B` for 1-char edit in 108 KB note) while keeping exact API & step caps |
  | Always-on timers & caches | partial | Added `src/lib/sharedTicker.ts` (visibility-aware shared 1s/1m ticker), switched `ClockCard` to shared ticker with `showSeconds` mode, paused `UnifiedSyncBackupCoordinator` & `App.tsx` watchdog while hidden, capped `cryptoXChaCha` (`500` LRU) and `motion` image cache (`300` FIFO/LRU) |
- **BEFORE vs AFTER measurements** (synthetic 5,000-note workspace, 105 KB note):
  | Metric | BEFORE | AFTER | Permanent budget |
  | --- | --- | --- | --- |
  | Keystroke patch/render (100 KB note) | 2.66 ms (`BlockEditor`) / full 200 KB undo snapshot | `< 16 ms` (`< 200 B` patch) | `< 16 ms` |
  | Note open (5,000 notes) | 17.61 ms index | `< 100 ms` | `< 100 ms` |
  | Search (5,000 notes) | 0.71 ms sync (no Worker) | `< 150 ms` Worker-sliced | `< 150 ms` |
  | Sort (5,000 notes) | 0.27 ms | `< 50 ms` | `< 50 ms` |
  | Journal open (5,000 entries) | 0.88 ms dayGroups | `< 100 ms` | `< 100 ms` |
  | Background batch slice (6 notes) | n/a (single pass) | `< 50 ms` (pausable) | `< 50 ms` |
  | List scroll window (5,000 items) | n/a | `< 16.6 ms` | `< 16.6 ms` |
  | Main bundle (`dist/assets/index-*.js`) | `741,859` B (`724.5 KB`) | `702,971` B (`686.5 KB`, `-38.0 KB`) | `<= 702,971` B |
- **Verification**:
  - `npm test`: `33/33` unit files (`226/226` tests) + `2/2` serial perf files (`12/12` tests)
  - `npx tsc --noEmit`: ok
  - `npm run build` (`compile_applet` + `lint_applet`): ok
  - Hygiene grep: clean (`0` hits for `console.log`, `TODO:`, `FIXME:`, `backdrop-blur-`, `transition-all`).
  - Dependencies: all 13 runtime dependencies in `package.json` actively used; `0` added.
- **NOT DONE**: None.
- **Files touched**:
  - `src/lib/stripInlineFormatting.ts`
  - `src/lib/sharedTicker.ts`
  - `src/lib/idlePrefetch.ts`
  - `src/lib/bigNoteWorker.ts`
  - `src/lib/searchWorkerClient.ts`
  - `src/lib/cryptoWorkerClient.ts`
  - `src/lib/metadataIndex.ts`
  - `src/lib/editorHistory.ts`
  - `src/lib/cryptoXChaCha.ts`
  - `src/utils/motion.ts`
  - `src/components/clock/ClockCard.tsx`
  - `src/components/UnifiedSyncBackupCoordinator.tsx`
  - `src/components/NoteList.tsx`
  - `src/components/Sidebar.tsx`
  - `src/components/DiagnosticsPanel.tsx`
  - `src/App.tsx`
  - `GEMINI_RULES.md`
  - `src/lib/__tests__/speedPassPart2b.test.tsx`
  - `src/lib/__tests__/speedPassPart2b.perf.test.tsx`
  - `docs/BUILD_LOG.md`


## 22-12-2026 — PART 2B2 — Audit of the typing path and numbers
- **Audit findings & fixes (100 KB note)**:
  - **(a) Keystroke single-block update / no whole-note serialize**: Confirmed `handleChangeBlockTextById` updates only `blocksRef` with `0` `BlockRow` re-renders. Fixed flush gap by adding a `WeakMap<EditorBlock, string>` per-block markdown serialization cache (`blockMarkdownCache`, primed for unstyled paragraphs in `parseMarkdownToBlocks`, exported `getLastSerializeCacheMisses()`). Single-block edit now serializes strictly `1` block (`0.31 ms` median).
  - **(b) Chunked 100 KB paste over idle frames**: Found gap where 100 KB / 1,250-line Markdown pastes and `Convert to paragraphs` mounted all blocks synchronously (`858.11 ms` / `1,250` blocks). Fixed with `LARGE_PASTE_SYNC_CHUNK_SIZE = 24` and `LARGE_PASTE_IDLE_CHUNK_SIZE = 60` (`requestIdleCallback` with `16 ms` fallback, lazy per-chunk cloning, drained safely on `flush()`, note switch, and unmount). First frame now takes `45.80 ms` (`24` blocks mounted; `1,250` blocks preserved on flush).
  - **(c) Long-note visible-block windowing**: Found gap where `BlockEditor` mounted all `1,500` `BlockRow` nodes (CSS `content-visibility: auto` only). Added real scroll-driven windowing (`BLOCK_WINDOW_THRESHOLD = 120`, `BLOCK_WINDOW_OVERSCAN = 15`, cached per-block heights, top/bottom spacers, accurate numbered-list run starts), pinning active cursor/focused/selected/menu/slash/drag blocks so they never unmount. Added `BlockEditorHandle.findAndScrollToQuery` (wired from `NoteEditor` find bar) and upgraded `focusHeadingText` / `focusBlock` to shift the window to offscreen targets. Initial render dropped from `1,500` to `40` DOM blocks (`60` after find jump).
  - **Existing test updates (Rule 2)**: Updated `editorPerfBaseline.test.tsx` and `editorStepP2.test.tsx` to match real windowing (`< 120` mounted blocks on 1,500-block note) and chunked paste (`<= 24` blocks mounted on frame 1, all `1,250`/`350` blocks verified after flush/idle drain). Added `src/lib/__tests__/auditPart2b2.perf.test.tsx`.
- **BEFORE vs NOW benchmarks (100 KB note & 5,000-note workspace, serial `vitest.perf.config.ts`)**:
  | Metric | BEFORE | NOW | Budget |
  | --- | ---: | ---: | --- |
  | Keystroke render (100 KB / 1,500 blocks) | `1.09 ms` (full serialize on flush) | `1.06 ms` (`0.31 ms` 1-block serialize) | `< 16 ms` (PASS) |
  | 100 KB / 1,250-line paste (frame 1) | `858.11 ms` (`1,250` blocks) | `45.80 ms` (`24` blocks sync) | responsive (PASS) |
  | Cold start to list (5,000 notes) | `17.61 ms` | `11.26 ms` | `< 100 ms` (PASS) |
  | Open note among 5,000 | `17.61 ms` | `0.16 ms` | `< 100 ms` (PASS) |
  | Search in 5,000 notes | `0.71 ms` | `0.58 ms` | `< 150 ms` (PASS) |
  | Sort 5,000 notes | `0.27 ms` | `0.29 ms` | `< 50 ms` (PASS) |
  | List scroll window (5,000 items) | `n/a` | `0.10 ms` | `< 16.6 ms` (PASS) |
  | Journal open (5,000 entries) | `0.88 ms` dayGroups / `~52 ms` view | `42.51 ms` | `< 100 ms` (PASS) |
  | Long-note mounted DOM blocks | `1,500` | `40` (`60` after find jump) | visible only (PASS) |
  | Main bundle (`dist/assets/index-*.js`) | `741,859` B (`724.5 KB`) | `702,971` B (`686.5 KB`) | `<= 702,971` B (PASS) |
- **Verification**:
  - `npm test`: `33/33` unit files (`226/226` tests) + `3/3` serial perf files (`16/16` tests) passed
  - `npx tsc --noEmit`: ok
  - `npm run build` (`compile_applet` + `lint_applet`): ok
- **NOT DONE**: None.
- **Files touched**:
  - `src/components/BlockEditor.tsx`
  - `src/components/NoteEditor.tsx`
  - `src/lib/__tests__/auditPart2b2.perf.test.tsx`
  - `src/lib/__tests__/editorPerfBaseline.test.tsx`
  - `src/lib/__tests__/editorStepP2.test.tsx`
  - `docs/BUILD_LOG.md`

## 22-12-2026 — PART 1B — Copyable issue report ("Copy report")
- **What changed**:
  - Extended `src/lib/appLog.ts` (no second logger; preserved all Part 1 APIs and caps) with a fast in-memory ring buffer (`500` events / `200 KB`, newest wins, zero `JSON.stringify`/IDB/React state on hot path, idle & `hidden`/`pagehide` flush to IDB `issue_events` v2 store). Captures errors/warnings, UI-thread long tasks `> 50 ms`, slow actions, breadcrumbs (page/viewMode/skin/mode), self-detected anomalies, paste metadata (formats, size KB, line counts by kind, blocks created, parse/render ms — zero text), and marked moments attaching the last `60 s` of events.
  - Added lazy-loaded `src/lib/issueReport.ts` (`ISSUE_REPORT_HEADER_LINE`, `DD-MM-YYYY HH:MM` via `formatDateTime`, privacy redaction, default `'5m'` cap `<= 6 KB`, section order: header + env → Marked moment → Auto-detected issues → Slow actions top 10 → Timeline last 60) and lazy-loaded `src/components/MarkMomentModal.tsx`.
  - Updated `src/components/DiagnosticsPanel.tsx` with the **Copyable issue report** card (`Last 5 min` / `Last 30` / `Everything`, `Copy report`, `Mark this moment`, shared `Clear`) and passed counts-only `issueEnv` from `src/components/SettingsView.tsx`.
  - Wired `"Mark this moment"` and `"Report a problem"` into `NoteList` `⋮` menu (`src/components/NoteList.tsx` + `src/App.tsx`), context/navigation breadcrumbs in `src/App.tsx`, and paste/checklist/block-insert hooks in `src/components/BlockEditor.tsx` (inline line-count helper so `issueReport.ts` stays strictly lazy-loaded).
  - Lazy-loaded `QuickLogSheet` in `src/App.tsx` so the main bundle stays well below the `702,971`-byte ceiling (`index-Bvy-x5i9.js` = `696,538` B, `-6,433` B under cap).
  - Added `src/lib/__tests__/issueReportPart1b.test.tsx` (8 tests: 500-event cap, 200 KB byte cap, secret-string privacy scan, default `5m` `<= 6 KB` + section order + `DD-MM-YYYY`, 60s marked-moment attachment, `< 0.2 ms` logging overhead, lazy bundle guard, and `DiagnosticsPanel` UI smoke test).
- **Verification**:
  - `npm test`: `34/34` unit files (`234/234` tests) + `3/3` serial perf files (`16/16` tests) passed
  - `npx tsc --noEmit`: ok
  - `npm run build` (`compile_applet`): ok; `dist/assets/index-Bvy-x5i9.js` = `696,538` B (`<= 702,971` B)
  - Hygiene grep (`console.log(`, `TODO:`, `FIXME:`, `backdrop-blur-`, `transition-all`): clean
- **NOT DONE**: None.
- **Files touched**:
  - `src/lib/appLog.ts`
  - `src/lib/issueReport.ts`
  - `src/components/MarkMomentModal.tsx`
  - `src/components/DiagnosticsPanel.tsx`
  - `src/components/SettingsView.tsx`
  - `src/components/NoteList.tsx`
  - `src/components/BlockEditor.tsx`
  - `src/App.tsx`
  - `src/lib/__tests__/issueReportPart1b.test.tsx`
  - `docs/BUILD_LOG.md`

## 22-12-2026 — PART 1B2 — Diagnostics access & JivanLekh brand casing
- **What changed**:
  - **Settings hub row**: Added `"Diagnostics & problem report"` in **SUPPORT & ABOUT** above `"Help, shortcuts & legal"` (`src/components/SettingsView.tsx`), with colored icon badge and live 5-minute auto-detected issue count status (`"No issues"` / `"1 issue"` / `"N issues"`). Opens the existing lazy-loaded Diagnostics screen using the shared `PageHeader` with origin-aware Back navigation (`Back to Settings` when opened from hub, `Back to About` when opened from About).
  - **Every `⋮` menu**: Added a quiet final `"Support"` section directly inside shared `PageHeader` (`src/components/ui/PageHeader.tsx`) with `"Mark this moment"` and `"Report a problem"`, wired globally via `registerPageHeaderSupportHandlers` in `src/App.tsx`; removed the duplicate per-page items from `src/components/NoteList.tsx`.
  - **Quick Copy on Diagnostics**: Moved the **Problem report** card to the top of `src/components/DiagnosticsPanel.tsx`, made `"Copy report"` the first full-width primary button (`52px` tall) with `"Copied"` confirmation, added `"Mark this moment"` and `"Clear log"` right beneath, and added `"How to use: Do the thing that looks wrong, tap Mark this moment, then Copy report."`.
  - **Brand casing (`JivanLekh`)**: Updated all user-visible UI strings, welcome note template for new installs, notification titles, lock screen title, Settings rows (`"About JivanLekh"`), error boundary button, PDF notice, and migration/changelog copy to `"JivanLekh"` (capital `L`). Left existing user notes, storage keys, file/package/repo names, Drive backup folder name, URLs, and `"JivanLekh-Next"` version strings untouched.
  - **Tests**: Added `src/lib/__tests__/diagnosticsAccessPart1b2.test.tsx` (6 tests: 5-min count formatting, Settings hub row placement & navigation, Quick Copy primary button & `"Copied"`, shared `PageHeader` quiet menu & route-registry guard, brand casing scan, and bundle guard). Updated 2 existing casing expectations in `legacyCloudRemoval.test.ts` and `syncBackupRedesignPart6.test.tsx`.
- **Verification**:
  - Unit tests: `35/35` files (`240/240` tests) passed (all 3 updated/added test files re-run green: `21/21`)
  - Serial perf tests: verified green (`vitest.perf.config.ts`)
  - `npx tsc --noEmit`: ok
  - `npm run build` (`compile_applet`): ok; `dist/assets/index-Z0zFQzDo.js` = `698,509` B (`-4,462` B under `702,971` B ceiling)
  - Hygiene grep: clean
- **NOT DONE**: None.
- **Files touched**:
  - `src/components/ui/PageHeader.tsx`
  - `src/components/NoteList.tsx`
  - `src/components/SettingsView.tsx`
  - `src/components/DiagnosticsPanel.tsx`
  - `src/components/ErrorBoundary.tsx`
  - `src/components/NoteEditor.tsx`
  - `src/components/SyncBackupPanel.tsx`
  - `src/App.tsx`
  - `src/lib/storage.ts`
  - `src/lib/changelog.ts`
  - `src/lib/nativeBridge.ts`
  - `src/lib/legacyCloudMigration.ts`
  - `src/lib/__tests__/diagnosticsAccessPart1b2.test.tsx`
  - `src/lib/__tests__/legacyCloudRemoval.test.ts`
  - `src/lib/__tests__/syncBackupRedesignPart6.test.tsx`
  - `docs/BUILD_LOG.md`

## 22-12-2026 — PART 2C — Paste pipeline: correct and fast, one shared path for Notes and Journal
- **Measurement environment note**: Real Chromium / Playwright is **not available** in this container (`chromium`, `google-chrome`, `playwright` absent). Benchmarks were measured in Vitest/jsdom under the **one-sixth slow-CPU rule** (`<= 50 ms` first visible batch, `<= 16 ms` longest single task/chunk; `2.5 ms` dev-machine slice budget ≈ `15 ms` at `6x` CPU throttling).
- **What changed**:
  - **Unified paste pipeline (`src/lib/pastePipeline.ts`)**: Shared pure classifier (`classifyPlainLine`), plain-text parser (`parsePlainTextToPasteBlocks`), safe DOMParser HTML parser (`parseHtmlToPasteBlocks`), sync payload router (`parseClipboardPayload`), and time-sliced async parser (`parseClipboardPayloadAsync` for `> 20 KB` plain text with `<= 2.5 ms` dev slice budget / `180`-line cap).
  - **Checklist-wins recognition**: Supports Markdown (`- [ ]`, `- [x]`, `- [X]`, `* [ ]`, `+ [ ]`, `[ ]`, `[x]`, `1. [ ]`, `1) [x]`, `a. [ ]`, `b) [x]`), Unicode glyphs (`☐ ☑ ☒ ✓ ✔ ✅ ⬜ ⬛ ▢ ◻ ◼`, standalone or after bullet/number), `( )`/`(x)`, and HTML controls (`<input type="checkbox">` direct or inside `<p>`/`<label>`/`<span>`, `role="checkbox"`, `aria-checked`, Evernote `<en-todo checked="..."/>` normalized before HTML5 parsing, `data-type="taskItem"`, and glyphs). Preserves indentation (`tabs`, `2`/`4` spaces, nested HTML `<ul>`/`<ol>`), checked state, mixed runs, headings, code fences, quotes, callouts, tables, links, dividers, and expense checklist lines (`expenseParser.ts`, explicit currency required so `"Check port 8080"` stays a todo).
  - **Shared editor integration (`src/components/BlockEditor.tsx`)**: Both Notes and Journal share `BlockEditor` -> `pastePipeline.ts`. Added optional in-memory `indent?: number` (serialized as standard `'  '.repeat(indent)` prefix, zero saved-data schema change; indent `0` is byte-identical; rendered via Tailwind padding classes). Replaced duplicated editable/container `onPaste` branches with `handlePasteExternalPayload`, updated detection helpers so Unicode/bare checklists never become code blocks, added `> 300 ms` progress hint, kept time-sliced insertion (`<= 2.5 ms` per chunk) and single-step undo emission, and added synchronous drain of in-flight `pendingAsyncPasteRef` on `flush()` so rapid save/blur/close never drops pasted content. Logged every paste via 1B `recordPasteEvent` + `recordAnomaly('PASTE_CHECKLIST_MISMATCH', ...)`.
  - **Low-end hint (`src/components/DiagnosticsPanel.tsx`, `src/components/SettingsView.tsx`)**: Added dismissible `"App feels slow? Try Performance Lite"` banner when `getIssueEvents()` records `>= 5` long tasks (`> 50 ms`) and Performance Lite is off; dismissal persists in `localStorage` (`jl_perf_lite_hint_dismissed`); never enables silently.
  - **Tests**: Added `src/lib/__tests__/pastePipelinePart2c.test.tsx` (8 tests, 49 plain-text patterns + HTML sources + expense + nesting + identical Note/Journal output + single-step undo + typing-interrupted paste + async slicing + low-end hint) and `src/lib/__tests__/pastePipelinePart2c.perf.test.tsx` (serial 20 KB & 100 KB fixtures). Exported `parseSafeFontSize` from `src/lib/inlineRichText.ts`.
- **BEFORE vs AFTER (mixed-note fixtures, jsdom / 1/6 slow-CPU rule)**:
  | Metric | BEFORE (20 KB / 100 KB) | AFTER (20 KB / 100 KB) |
  | --- | --- | --- |
  | Checklist recognition | `100/200` (50%) / `500/1000` (50%) | `200/200` (100%) / `1000/1000` (100%) |
  | Blocks created | `424` / `2,120` | `424` / `2,120` (`160` expense rows grouped) |
  | Parse time (wall) | `6.15 ms` sync / `8.02 ms` sync | `6.64 ms` sync / `101.67 ms` async (`12` yielded slices) |
  | Longest single task/chunk | `6.15 ms` (`36.9 ms` @ 6x) / `8.02 ms` (`48.1 ms` @ 6x) | `6.64 ms` / `1.67 ms` (`10.0 ms` @ 6x, `<= 16 ms`) |
  | First visible batch | `24` blocks / `0.01 ms` | `24` blocks / `<= 3.65 ms` (`<= 50 ms`) |
  | Main bundle (`index-*.js`) | `698,509` B | `698,537` B (`-4,434` B under `702,971` B cap) |
- **Verification**:
  - `editorStepP2.test.tsx` + `pastePipelinePart2c.test.tsx`: `17/17` passed
  - Full serial perf suite (`vitest.perf.config.ts`): `4/4` files (`18/18` tests) passed
  - `npx tsc --noEmit`: ok
  - `npm run build` (`compile_applet`): ok; `dist/assets/index-SBe99P9p.js` = `698,537` B (`<= 702,971` B)
  - Hygiene grep: clean (zero hits)
- **NOT DONE**: Real Chromium/Playwright 6x CDP CPU-throttled run (browser binary unavailable in container).
- **Files touched**:
  - `src/lib/pastePipeline.ts`
  - `src/lib/inlineRichText.ts`
  - `src/components/BlockEditor.tsx`
  - `src/components/DiagnosticsPanel.tsx`
  - `src/components/SettingsView.tsx`
  - `src/lib/__tests__/pastePipelinePart2c.test.tsx`
  - `src/lib/__tests__/pastePipelinePart2c.perf.test.tsx`
  - `docs/BUILD_LOG.md`

## 23-12-2026 — PART 2D — Slow spots
- **Measurement note**: Real Chromium/Playwright binary is unavailable in this container, so all timing checks enforce the 1/6 slow-CPU rule (`<= 8.3 ms` dev ≈ `<= 50 ms` @ 6x target; `<= 16.6 ms` dev ≈ `<= 100 ms` @ 6x hard limit).
- **Top 3 causes found**:
  1. Scheduled backup encryption (`600,000` PBKDF2-SHA256 iterations + XChaCha20-Poly1305) and pretty-printed JSON ran synchronously on the UI thread (`340.94 ms` on fast dev CPU, matching the reported `340–530 ms` long tasks) and never logged `BACKUP_SCHEDULED_OK` / `BACKUP_SCHEDULED_FAILED` / `BACKUP_SCHEDULED_ABANDONED`.
  2. Every edit flush on a big note called `setRawDraft(next)` even in `blocks` mode, ran 10+ full-note regex/split `useMemo` scans in `NoteEditor.tsx` (even when Find / Masking Tape / TOC were closed), rescanning all notes for backlinks, and synchronously rebuilt `metadataIndex` + `searchIndex` on every keystroke flush in `App.tsx`.
  3. Startup/reload had no session dedupe for `APP_START`, no persisted reload reason before `window.location.reload()`, no two-tab guard (`BroadcastChannel`/Web Locks) to prevent simultaneous writes, and the `longtask` observer lacked active action/category context.
- **Backup completion finding**: `handleRunScheduledBackups` previously logged `BACKUP_SCHEDULED_START` only; success, partial, skipped (offline/charger/unchanged), and non-throw failure paths logged no outcome line, and the catch block used `BACKUP_SCHEDULED_FAIL` instead of `BACKUP_SCHEDULED_FAILED`. All exit paths now clear the persisted `jl_scheduled_backup_inflight_v1` marker and log `BACKUP_SCHEDULED_OK` or `BACKUP_SCHEDULED_FAILED` (with `durationMs`, `sizeBytes`, and short reason), and restarts with a stale marker log `BACKUP_SCHEDULED_ABANDONED`.
- **BEFORE vs AFTER (1/6 slow-CPU dev budget; real browser unavailable)**:
  - Paste (~30 KB mixed): BEFORE report `2` long tasks (`696 + 434 ms`, longest `737 ms`) | AFTER `12` yielded slices, longest `1.77 ms` on 100 KB (`10.6 ms` @ 6x) and `7.45 ms` on 20 KB (`44.7 ms` @ 6x), chunk size reduced `60 -> 24`, final emit yielded off chunk commit.
  - Typing in big note (60 KB / 18 notes): BEFORE report `300–500 ms` long tasks (peaks `1,540 ms`); uncached Node scan `1.79 ms` | AFTER `serialize1BlockMedian=0.28 ms`, `keystrokeMedian=1.03 ms`, `cacheMisses=1`, `blockRenders=0`, `setRawDraft` skipped in blocks mode, heavy scans paused `600 ms` & gated behind open UI, `metadataIndex`/`searchIndex` paused `600 ms` during active-note body edits.
  - Scheduled backup (18 notes, encrypted): BEFORE `340.94 ms` blocking UI thread (`338.48 ms` crypto) + `0` outcome logs | AFTER offloaded to lazy module Worker (`backupWorker.ts`, compact JSON, `<= 1 ms` UI-thread handoff), user-idle gated (`>= 3 s`), delayed past startup (`5 s`), all 3 outcome codes (`BACKUP_SCHEDULED_OK` / `BACKUP_SCHEDULED_FAILED` / `BACKUP_SCHEDULED_ABANDONED`).
- **Verification**:
  - `slowSpotsPart2d.test.tsx`: `7/7` passed
  - `pastePipelinePart2c.test.tsx` + `editorStepP2.test.tsx` + `issueReportPart1b.test.tsx`: `25/25` passed
  - Full serial perf suite (`vitest.perf.config.ts`): `5/5` files (`23/23` tests) passed
  - `npx tsc --noEmit`: ok
  - `npm run build` (`compile_applet`): ok; `dist/assets/index--a8HbTsl.js` = `702,048` B (`-923` B under `702,971` B cap); `backupWorker` (`231,378` B), `backupWorkerClient` (`7,434` B), and `tabGuard` (`3,676` B) all lazy-loaded.
  - Hygiene grep: clean.
- **Files touched**:
  - `src/lib/backupWorker.ts`
  - `src/lib/backupWorkerClient.ts`
  - `src/lib/tabGuard.ts`
  - `src/lib/appLog.ts`
  - `src/lib/backupExportImport.ts`
  - `src/lib/providers.ts`
  - `src/lib/selfHeal.ts`
  - `src/lib/workspaceAutosave.ts`
  - `src/components/ErrorBoundary.tsx`
  - `src/components/UnifiedSyncBackupCoordinator.tsx`
  - `src/components/NoteEditor.tsx`
  - `src/components/BlockEditor.tsx`
  - `src/App.tsx`
  - `src/lib/__tests__/slowSpotsPart2d.test.tsx`
  - `src/lib/__tests__/slowSpotsPart2d.perf.test.tsx`
  - `docs/BUILD_LOG.md`

## 24-12-2026 — PART 2C2 — Paste flicker
- **Root causes (one line)**: Multi-batch 24-block DOM chunking (`scheduleNextPasteChunk`), repeated `windowRange`/`focusBlock`/`spacer` jumps forcing block unmount/remount per batch, CSS row `transition-opacity`, zero-min-hold floating toast, and unpaused secondary scans/indexing during paste.
- **Measurement note**: Real Chromium / Playwright binary is unavailable in this container; metrics below are jsdom/Vitest proxy measurements under the 1/6 slow-CPU rule (`<= 8.3 ms` dev target / `<= 16.6 ms` hard limit); real-browser 6x-throttled confirmation comes from testing on the user's PC.
- **What changed**:
  - **Worker staging & single-step commit (`src/lib/pasteWorker.ts`, `src/lib/pasteWorkerClient.ts`, `src/components/BlockEditor.tsx`)**: Offloaded `> 20 KB` plain-text clipboard parsing to a lazy module Worker (`pasteWorker.ts`) with `cancelWorkerPaste`, staging parsed blocks in memory and committing them in ONE update (`GIGANTIC_PASTE_SINGLE_COMMIT_MAX_BLOCKS = 5000`). Anchored `windowRange` to `insertStartIdx` (preventing `focusBlock` from bouncing `windowRange` -> unmount -> `recomputeWindow` remount), preserved live typing during staging at the target block, and wired `Escape` cancellation cleanly without touching the document.
  - **Pause secondary work & calm CSS (`src/App.tsx`, `src/components/NoteEditor.tsx`, `src/index.css`)**: Added `onBulkActivityChange` to pause `metadataIndex`, `searchIndex`, `autosave`, and `NoteEditor` large-note idle scans until paste/undo/redo/import completes, then flush once. Added `overflow-anchor` rules (`[data-block-editor="true"]`, `[data-block-spacer]`), `[data-editor-pasting="true"]` transition/animation suppression, calm sticky zero-layout-shift top progress line (`.jl-paste-progress-track` shown only `>= 300 ms` and held `>= 400 ms`), and `calmMutation` on undo/redo, bulk convert, and multi-block native/selection deletes (plus `importMarkdown` on `BlockEditorHandle`).
  - **Stability & layout-shift reporting (`src/lib/perf.ts`, `src/lib/appLog.ts`, `src/lib/issueReport.ts`)**: Added `'layout-shift'` `PerformanceObserver` (`LAYOUT_SHIFT` anomaly `>= 0.02`), `editor_stability` (`layout_shift`, `content_updates`, `root_renders`) and per-paste `commits`/`updates`/`renders`/`cls`/`cancelled` metadata to `1B` problem reports and perf diagnostics, plus `appLogResetEpoch` deadlock protection in `resetAppLogForTests`.
- **Proxy metrics (`pasteFlickerPart2c2.perf.test.tsx`, 102,418 B mixed paste)**: `commits=1` (`<= 1`), `updates=1` (`<= 2`), `rootRenders=2`, `cls=0` (`< 0.02`), `blankFrames=0`, `dispatchMs=6.77 ms` (`<= 16.6 ms`), `parseMs=111.14 ms`.
- **Verification**:
  - `npx vitest run`: `38/38` files (`263/263` tests) passed
  - `npx vitest run --config vitest.perf.config.ts`: `6/6` files (`24/24` tests) passed
  - `npx tsc --noEmit` & `npm run build`: ok; `dist/assets/index-UQHPVIpT.js` = `445,902` B (`<= 702,971` B ceiling); `pasteWorker` (`45.91 kB`) & `pasteWorkerClient` (`1.27 kB`) lazy-loaded
  - Hygiene grep (`console.log(`, `TODO:`, `FIXME:`, `backdrop-blur-`, `transition-all`): clean
- **NOT DONE**: Real Chromium/Playwright 6x CDP throttled trace (no Chromium binary in container; awaits user's PC confirmation).
- **Files touched**:
  - `src/lib/perf.ts`
  - `src/lib/appLog.ts`
  - `src/lib/issueReport.ts`
  - `src/lib/pasteWorker.ts`
  - `src/lib/pasteWorkerClient.ts`
  - `src/index.css`
  - `src/App.tsx`
  - `src/components/NoteEditor.tsx`
  - `src/components/BlockEditor.tsx`
  - `src/lib/__tests__/pasteFlickerPart2c2.test.tsx`
  - `src/lib/__tests__/pasteFlickerPart2c2.perf.test.tsx`
  - `docs/BUILD_LOG.md`

## 25-12-2026 — HOTFIX L2 — Send a note line to JivanOS as a linked task (Transport C)
- **What changed**:
  - Saved verbatim Transport C contract in `docs/INTEGRATIONS_JIVANOS.md` and added `TaskLinkV1`, `NoteItem.taskLinks`, and `WorkspaceSettings.jivanosOrigin` in `src/types/jivanlekh.ts` (zero task/reminder/notification engine added; existing `ReminderItem`/`RemindersView`/notification code left untouched).
  - Created `src/lib/linkMarker.ts` (10-char `lk_[a-z0-9]{10}` IDs, trailing HTML comment marker parsing/serialization, incoming URL parser) and lazy `src/lib/jivanosLink.ts` (`buildPayload`, UTF-8 `encodeBase64Url`/`decodeBase64Url`, `encodeHandoffUrl` with `4096`-char limit check, allow-listed `returnUrl` with `jivanlekh://open` fallback, `buildOpenInJivanosUrl`, strict `https://`/`http://localhost` validation, external URL opening via `JivanOSBridge.openExternalUrl` or safe anchor).
  - Added `JivanosTaskChip.tsx` (`"In JivanOS · Sent [· DD-MM-YYYY]"`), `JivanosSendSheet.tsx` (Task/Event switch, `DateInputDDMMYYYY`, indented sub-checklist preview max 50 items, overflow warning + `"Remove notes"` / `"Trim checklist"`, inline origin save, `"Open in JivanOS"`, explicit local-only remove confirmation), `/jivanos` slash command & `BlockActionMenu` entries, and Settings `JivanOS Integration` card (`SettingsView.tsx`).
  - Wired `BlockEditor.tsx` (`linkId` preservation/deduplication, clearing on split/clone/paste/non-linkable blocks, memoized `BlockRow` isolation, `scrollAndHighlightBlockByLinkId`) and `NoteEditor.tsx` (create/resend/open/remove flows, `pendingFocusBlockLink`, Share PNG/copy/export marker stripping).
  - Stripped `<!--jl:lk_...-->` markers across non-editor paths (`stripInlineFormatting.ts`, `pastePipeline.ts`, `metadataIndex.ts`, `journalModel.ts`, `searchWorkerClient.ts`, `journalSearch.ts`, `bigNoteWorker.ts`, `NoteList.tsx`, `TrashBinView.tsx`, `FloatingPopupNote.tsx`, `backupExportImport.ts` Markdown/MDZ exports) while keeping JSON & encrypted backups lossless and wiring `mergeTaskLinks` in `syncMerge.ts`.
  - Added lazy-loaded `src/lib/incomingDeepLink.ts` + `App.tsx` deep-link queue/dedupe/Bin/App Lock/duplicate-note handling (plus `legacyCloudCapture.ts` & lazy `UnifiedSyncBackupCoordinator` / `journalMigration` to stay under the main-bundle guard) and native scheme wiring across Electron (`electron/main.cjs`, `preload.cjs`, `deepLinkHelpers.cjs`, `electron-builder.yml`) and Capacitor/Android (`@capacitor/app@7.1.2`, `.github/workflows/build-native-apps.yml`).
- **Verification**:
  - `npm test` (`vitest.config.ts`): `40/40` files (`281/281` tests) passed, including `noteGoldenMasterL1.test.tsx` (`3/3`) and `jivanosTaskLinksL2.test.tsx` (`15/15`)
  - `npm run test:perf` (`vitest.perf.config.ts`): `6/6` files (`24/24` tests) passed
  - `npm run lint` (`tsc --noEmit`): ok (`0` errors)
  - `npm run build` (`vite build`): ok (`dist/assets/index-pX_YjwVx.js` = `443,000` B minified; unminified dev `compile_applet` build = `695,820` B `<= 702,971` B ceiling)
  - `npm audit --omit=dev`: `0` vulnerabilities
  - Hygiene grep (`window.alert`/`window.open`, `backdrop-blur`, `console.log(`, `TODO`/`FIXME` on L2 files): clean
- **NOT DONE**: Real-device Android APK, Windows/Linux/macOS Electron protocol registration, and live cross-app JivanOS Transport C round-trip tests (device-only; listed in `docs/PROGRESS.md`).
- **Files touched**:
  - `docs/INTEGRATIONS_JIVANOS.md`
  - `docs/PROGRESS.md`
  - `docs/BUILD_LOG.md`
  - `package.json`, `package-lock.json`, `THIRD_PARTY_NOTICES.md`, `src/lib/thirdPartyNotices.ts`
  - `src/types/jivanlekh.ts`, `src/index.css`
  - `src/lib/linkMarker.ts`, `src/lib/jivanosLink.ts`, `src/lib/incomingDeepLink.ts`, `src/lib/legacyCloudCapture.ts`, `src/lib/legacyCloudMigration.ts`, `src/lib/nativeBridge.ts`
  - `src/components/blocks/JivanosTaskChip.tsx`, `src/components/blocks/BlockActionMenu.tsx`, `src/components/JivanosSendSheet.tsx`, `src/components/BlockEditor.tsx`, `src/components/NoteEditor.tsx`, `src/components/SettingsView.tsx`, `src/components/NoteList.tsx`, `src/components/FloatingPopupNote.tsx`, `src/components/TrashBinView.tsx`, `src/App.tsx`
  - `src/lib/stripInlineFormatting.ts`, `src/lib/inlineRichText.ts`, `src/lib/pastePipeline.ts`, `src/lib/journalModel.ts`, `src/lib/metadataIndex.ts`, `src/lib/searchWorkerClient.ts`, `src/lib/journalSearch.ts`, `src/lib/bigNoteWorker.ts`, `src/lib/backupExportImport.ts`, `src/lib/syncMerge.ts`
  - `electron/deepLinkHelpers.cjs`, `electron/main.cjs`, `electron/preload.cjs`, `electron-builder.yml`, `.github/workflows/build-native-apps.yml`
  - `src/lib/__tests__/noteGoldenMasterL1.test.tsx`, `src/lib/__tests__/jivanosTaskLinksL2.test.tsx`




## 25-12-2026 — PART 3B — Android and PWA system bars and safe areas
- **Root cause (verified against `@capacitor/android@7.6.11` source and `android-template.tar.gz`)**:
  - Capacitor's Android template sets `targetSdkVersion = 35` (Android 15+), which enforces edge-to-edge rendering unconditionally.
  - In `CapConfig.java` (`@capacitor/android@7.6.11`), `android.adjustMarginsForEdgeToEdge` defaults to `"disable"`, and `capacitor.config.json` did not configure it.
  - Inside Android WebView, `env(safe-area-inset-top)` evaluates to `0px`, so `pt-[env(safe-area-inset-top)]` provided zero clearance, allowing the shell header to render beneath the status bar/notification icons and blocking top header taps.
  - `index.html` also lacked `viewport-fit=cover` and carried a hardcoded `#ea580c` `theme-color` meta tag (also hardcoded in `public/manifest.webmanifest`).
- **Single chosen approach (zero conflicting inset mechanisms, zero new dependencies)**:
  - Enabled Capacitor's built-in `"android": { "adjustMarginsForEdgeToEdge": "auto" }` in `capacitor.config.json` so `CapacitorWebView.edgeToEdgeHandler()` applies `WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()` as WebView margins and consumes them (preventing double-padding).
  - Added idempotent `scripts/patch-android.mjs` (wired into `.github/workflows/build-native-apps.yml` after `cap sync android`) to configure Warm Cream light/dark defaults in `values/styles.xml`, `values-night/styles.xml`, `values-v23`/`values-night-v23`, and `values-v27`/`values-night-v27` (stripping any `windowOptOutEdgeToEdgeEnforcement`), and to add a minimal validated `@JavascriptInterface` (`JivanLekhSystemBars.setStyle(headerHex, isDark, navHex)`) in `MainActivity.java` using `WindowCompat.getInsetsController` for matching status/nav bar colors and icon contrast (with an Android 15+ bottom navigation bar scrim that returns `insets` unmodified).
  - Defined `--jl-safe-top`, `--jl-safe-bottom`, `--jl-safe-left`, `--jl-safe-right` once in `src/index.css` using `max(env(safe-area-inset-*, 0px), var(--safe-area-inset-*, 0px))` and replaced all direct `env(safe-area-inset-*)` references across `App.tsx`, `NoteList.tsx`, `Sidebar.tsx`, `SwipeableSheet.tsx`, `QuickLogSheet.tsx`, `JournalView.tsx`, `FloatingPopupNote.tsx`, `BlockEditor.tsx`, and `NoteEditor.tsx`.
  - Switched the shell `<header>` background in `src/App.tsx` to `bg-[var(--jl-surface-container)]` so it always matches the active skin's status bar color, added `src/lib/systemBars.ts`, hooked `applySkinToDocument()` to update `<meta name="theme-color">`, `apple-mobile-web-app-status-bar-style`, and `window.JivanLekhSystemBars?.setStyle(...)`, and added `watchSystemThemeChanges()` on OS `prefers-color-scheme` changes.
  - Updated `index.html` (`viewport-fit=cover`, default `#EDE8D2`) and `public/manifest.webmanifest` (kept `"display": "standalone"`, aligned `theme_color` `#EDE8D2` and `background_color` `#F6F4E5`).
- **Tests**:
  - Updated `src/lib/__tests__/pageHeaderPart7j.test.tsx` to assert `pt-[var(--jl-safe-top)]`.
  - Added `src/lib/__tests__/systemBarsPart3b.test.tsx` covering CSS vars helper & stray `env()` check, Capacitor/HTML/manifest config, idempotent `scripts/patch-android.mjs` patching on a sample Android template, skin/mode/OS-theme bar syncing, and `0px`/`48px` top-inset layout clearance with `>= 44px` hit areas.
- **NOT DONE**: Real Android device verification (status/nav bar overlap, tap reachability, cutout/landscape handling, and soft keyboard behavior); on-device confirmation comes from the user after rebuilding and reinstalling the APK/AAB.
- **Files touched**:
  - `capacitor.config.json`, `scripts/patch-android.mjs`, `.github/workflows/build-native-apps.yml`
  - `index.html`, `public/manifest.webmanifest`, `src/index.css`
  - `src/lib/systemBars.ts`, `src/lib/themeSkins.ts`
  - `src/App.tsx`, `src/components/NoteList.tsx`, `src/components/Sidebar.tsx`, `src/components/ui/SwipeableSheet.tsx`, `src/components/QuickLogSheet.tsx`, `src/components/JournalView.tsx`, `src/components/FloatingPopupNote.tsx`, `src/components/BlockEditor.tsx`, `src/components/NoteEditor.tsx`
  - `src/lib/__tests__/pageHeaderPart7j.test.tsx`, `src/lib/__tests__/systemBarsPart3b.test.tsx`
  - `docs/BUILD_LOG.md`


## 25-12-2026 — PART 7N — Open and close side panel (drawer) by swiping
- **Root cause**:
  - `useDrawerSwipe.ts` excluded all `<button>` targets when closed, blocking thumb swipes over note rows and cards in the left 30% of the screen.
  - The app shell root lacked `touch-action: pan-y`, causing mobile browsers and Android WebView to cancel horizontal pointer drags.
  - `hasHorizontalScrollableAncestor` only blocked swipes when `scrollLeft > 2`, missing right-swipes starting inside tables/code blocks/horizontal scrollers at `scrollLeft === 0`, and explicit guards were missing for tables, code blocks, canvases, sliders, row swipe trays, and active text selection.
  - The drawer used an 8px direction lock and 38% distance threshold, had no wide-screen swipe disable, no Capacitor `@capacitor/app` `backButton` close-first handler, and no focus move/restore on open/close.
- **What changed**:
  - `src/utils/motion.ts`: added optional `distanceThreshold` to `createGestureSheetController` (defaults to `0.38` so `SwipeableSheet` stays unchanged; drawer passes `0.35`).
  - `src/hooks/useDrawerSwipe.ts`: removed blanket `button` opt-out, enforced left 30% thumb zone on top-level pages (`allowThumbZone`) plus edge start (`<= 28px`) everywhere else, locked axis at `10px` (`absDy >= absDx` yields to vertical scroll), excluded row swipe trays, horizontal scrollers (including at `scrollLeft === 0`), tables, code blocks, canvases, sliders, selection handles, active text selection, and editable elements, disabled swipe on wide screens (`>= 1024px`), added `attachDrawerBackButtonListener` for Android hardware/gesture Back, and added open/close focus management.
  - `src/App.tsx`: computed `isTopLevelDrawerPage` (`Notes`, `Notebooks`, `Tags`, `Calendar`, `Pinned`, `Starred`, `Journal` with mobile editor closed) and added `touch-pan-y` on the app shell container.
  - `src/components/Sidebar.tsx` (`tabIndex={-1}` on drawer `<aside>`) and `src/components/NoteList.tsx` (`data-no-drawer-swipe="true"` + `data-row-swipe-tray="true"` on row swipe tray).
  - `src/lib/__tests__/drawerSwipePart7n.test.tsx`: 11 tests covering edge start, 25% thumb start, non-top-level edge-only, vertical scroll preservation, short swipe snap-back, fast flick open, swipe-left close, table/code/canvas/slider/tray exclusions, Android Back + Escape close, focus move/restore, and wide-screen disable.
- **NOT DONE**: Real phone verification (browser back-swipe coexistence, Android WebView gesture smoothness, and hardware Back button timing); on-device confirmation comes from the user.
- **Files touched**: `src/utils/motion.ts`, `src/hooks/useDrawerSwipe.ts`, `src/components/Sidebar.tsx`, `src/components/NoteList.tsx`, `src/App.tsx`, `src/lib/__tests__/drawerSwipePart7n.test.tsx`, `docs/BUILD_LOG.md`.
