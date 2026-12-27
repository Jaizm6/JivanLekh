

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

## 25-12-2026 — Release v3.4.12 & Direct GitHub Releases on Push
- **Root cause**:
  - `.github/workflows/build-native-apps.yml` gated signed Android builds and the `publish-release` job strictly on `refs/tags/v*`, so pushes to `main` only produced a Debug APK artifact and left the GitHub Releases page stuck on the previous version (`3.4.11`).
- **What changed**:
  - Bumped version from `3.4.11` to `3.4.12` in `package.json`, `package-lock.json`, `CHANGELOG.md`, and `src/lib/changelog.ts` (date `25-12-2026`).
  - Updated `.github/workflows/build-native-apps.yml` so pushes to `main`/`master` (and `v*` tags) automatically build Windows (`.exe` Setup & Portable), Linux (`AppImage` & `.deb`), and signed Android (`.apk` / `.aab` when the 4 `ANDROID_*` signing secrets exist; Debug APK artifact fallback otherwise) and publish them directly under **GitHub Releases** as **Latest** (`JivanLekh v3.4.12`) with `target_commitish: ${{ github.sha }}` and no Debug APKs attached.
  - Added a static workflow test in `src/lib/__tests__/releasePipeline.test.ts`.
- **Files touched**: `package.json`, `package-lock.json`, `CHANGELOG.md`, `src/lib/changelog.ts`, `.github/workflows/build-native-apps.yml`, `src/lib/__tests__/releasePipeline.test.ts`, `docs/BUILD_LOG.md`.

## 25-12-2026 — PART 1C — "Run speed test" button (on-device, isolated)
- **What changed**:
  - `src/lib/speedTestTypes.ts`: pure in-memory types, green/amber/red status classifier (`< 100 ms` / `100-300 ms` / `> 300 ms`), and numeric-only `formatSpeedTestSection` (`DD-MM-YYYY HH:MM`, CPU cores, device memory, Performance Lite state, cold/warm paint, long-task count/longest/total, optional input delay and JS heap).
  - `src/lib/appLog.ts`: added `setIssueRecordingSuppressed` so synthetic scratch paste/edit actions never pollute the user's real logs or trigger IndexedDB writes.
  - `src/lib/issueReport.ts`: appended optional `== Speed test ==` section to `Copy report` when a speed test has been run (zero note text).
  - `src/lib/speedTestRunner.ts` (lazy-loaded): runs all scenarios twice (cold/warm) inside an isolated off-screen scratch container using the real `BlockEditor`, paste pipeline, search Worker, `NoteList`, `JournalView`, and scheduled-backup serializer, with double-rAF paint timing, `PerformanceObserver` (`longtask` + Event Timing API), and JS heap readings, plus guaranteed cleanup on finish, cancel, or error.
  - `src/components/SpeedTestPanel.tsx` (lazy-loaded) & `src/components/DiagnosticsPanel.tsx`: added "Run speed test" button (never auto-runs), exact warning banner, Cancel control, sync/backup busy guard, live progress, and color-coded result table inside Diagnostics.
  - `src/lib/__tests__/speedTestPart1c.test.tsx`: 8 tests covering status colors, mixed fixtures, report formatting/redaction, zero `localStorage`/issue-event side effects, cancel cleanup, error cleanup, warning + busy guard, and no auto-run.
- **Verification**: `npm run test:unit` 43/43 files (308/308 tests), `tsc --noEmit` ok, `vite build` ok.
- **NOT DONE**: Real browser/slow-PC timings (`longtask` & Event Timing API are only meaningful on the user's real device).
- **Files touched**: `src/lib/speedTestTypes.ts`, `src/lib/appLog.ts`, `src/lib/issueReport.ts`, `src/lib/speedTestRunner.ts`, `src/components/SpeedTestPanel.tsx`, `src/components/DiagnosticsPanel.tsx`, `src/lib/__tests__/speedTestPart1c.test.tsx`, `docs/BUILD_LOG.md`.

## 27-12-2026 — INK-1 — Canvas and ink engine
- **Decisions recorded in `docs/NOTEIN_PLAN.md`**:
  1. "New Ink / Draw Note" opens full-screen directly and saves as a normal note containing a `Jeevan Draw` block so search, folders, tags, links, and sync keep working. Existing draw blocks keep a full-screen button.
  2. `SketchpadBlock` stays strictly for existing old notes; all new handwriting uses `ExcalidrawCanvas` (no auto-convert or deletion).
  3. Lazy-load `pdfjs-dist` (Apache-2.0) in `INK-5`; keep `PdfExternalBlock`.
  4. Do not add `tesseract.js`; leave OCR for an optional later AI step.
- **What changed**:
  - Installed `perfect-freehand@1.2.3` (MIT, zero runtime deps) and added notices to `THIRD_PARTY_NOTICES.md` and `src/lib/thirdPartyNotices.ts`.
  - `src/components/blocks/excaliself/types.ts`: additive optional `p`/`t` on `ExcaliPoint`, 4 new `ExcaliPaperKind` templates (`planner_daily`, `planner_weekly`, `meeting`, `music`), optional `pageMode`, `pageSize`, `pages`, `activePageId`, `minimapOpen`, `inputMode` on `ExcaliScene`, optional `pageId`, `audioId`, `audioOffsetMs`, `ocrText` on `ExcaliElement`, plus sanitizer support keeping legacy scenes identical.
  - `src/components/blocks/excaliself/inkEngine.ts`: `perfect-freehand` pressure/velocity outline builder, `0.2–3.0 mm` calibration (`96 / 25.4`), DPR clamping (`1.5` in Performance Lite), palm rejection helper, procedural templates (`planner_daily`, `planner_weekly`, `meeting`, `music`), paged sheet frame (`a4`/`a5`/`letter`/`square`), minimap geometry, and two-finger pinch-zoom/pan math.
  - `src/components/blocks/excaliself/renderers.ts`: smooth outline rendering for ink brushes (preserving dashed/dotted lines and textured paint brushes) and extended paper template rendering.
  - `src/components/blocks/excaliself/ExcalidrawCanvas.tsx`: coalesced/pressure pointer capture, two-finger pinch-zoom + midpoint pan, palm rejection (`auto`/`stylus`/`touch`), Performance Lite DPR cap (`isPerfLiteActive()`), paged mode switcher + page frame, interactive minimap, extended paper guide options inside existing dropdown, `data-excalidraw="true"`, Escape & Android Back (`@capacitor/app`) exit handling, and `defaultFullscreen`/`onExitFullscreen` props.
  - `src/components/blocks/CanvasBlock.tsx`, `src/components/BlockEditor.tsx`, `src/components/NoteEditor.tsx`, `src/components/NoteList.tsx`, `src/App.tsx`: wired **"New Ink / Draw Note"** in the Notes options menu (Create section) creating a normal note with a `Jeevan Draw` block and launching full-screen without eagerly importing excaliself into the main bundle.
  - `src/lib/__tests__/inkEnginePart1.test.tsx`: 12 unit tests covering legacy scene compat, round-trip sanitization, ink payload parsing, mm calibration, pressure outlines, palm rejection, DPR cap, pinch math, extended templates, minimap math, drawer-swipe exclusion, and Android Back handling.
- **Bundle size (`npm run build`)**:
  - `dist/assets/index-*.js`: `446,978` B (gzip `109.03` kB) → `448,041` B (gzip `109.34` kB) (`+1,063` B).
  - `dist/assets/CanvasBlock-*.js`: `329,720` B (gzip `67.49` kB) → `350,375` B (gzip `73.97` kB) (`+20,655` B).
- **NOT DONE**: Real phone/stylus hardware testing (palm rejection timing, S Pen / capacitive pressure feel, Android Back gesture coexistence) and PC trackpad/mouse-wheel/Space-drag check; INK-2 onwards intentionally not started.
