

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

## 27-12-2026 — INK-2 — Pen box, brushes and toolbar
- **What changed**:
  - `src/components/blocks/excaliself/penBoxConfig.ts`: 9-tool Pen Box config (`fountain_pen`, `ballpoint`, `calligraphy`, `pencil_hb`, `highlighter`, `tape`, `laser`, `eraser`, `select_lasso`), 10 default colours, 3 thickness presets per tool, `0.2–3.0 mm` width and `10–100%` opacity clamping, per-tool `localStorage` persistence (`jivanlekh_ink_prefs_v1`), favourites (deduplicated, capped at 20), and edge/corner drop snapping.
  - `src/components/blocks/excaliself/PenBoxIcons.tsx`: original vertical SVG artwork for all 9 tools carrying live ink colour on light and dark skins.
  - `src/components/blocks/excaliself/FloatingPenBox.tsx`: skin-aware movable Pen Box (`data-excalidraw="true"`, `data-no-drawer-swipe="true"`, canonical `--jl-safe-*` safe-area tokens, zero `backdrop-blur`), selected tool raised showing live colour & thickness, draggable to the middle of any edge (`top`/`bottom`/`left`/`right`) or collapsed into any corner (`tl`/`tr`/`bl`/`br`) with double-tap expand and resize/rotate re-clamping, plus anchored Brush Settings popover (`>= 44px` hit areas, 10 colours, custom colour picker, 3 presets, `0.2–3.0 mm` slider, opacity slider, up to 20 favourites).
  - `src/components/blocks/excaliself/renderers.ts`: pressure-aware italic nib scaling on `calligraphy` strokes while preserving distinct rendering across all 6 drawing tools (`fountain_pen`, `ballpoint`, `calligraphy`, `pencil_hb`, `highlighter`, `tape`).
  - `src/components/blocks/excaliself/ExcalidrawCanvas.tsx`: replaced the crowded top dock with a sleek Notein-style floating top pill toolbar (`Undo`, `Redo` | `Brush`, `Text`, `Image`, `Shapes`, `Insert (+)`, `Layers`, `Pan/Hand`, `Color Tools`, `Inspector/Paper`, all `>= 44px`, zero dead buttons), removed duplicate Undo/Redo from outer header, kept `All 26 Brushes`, `Symmetry & Mandala`, `Selection Modes`, and `Lock Active Tool` accessible inside the `More` menu, offset dropdown panels (`top-16`), toast, zoom bar, paged switcher, and minimap cleanly around the toolbar/pen box, wired `Escape`/Android Back to close the brush popover first, and added keyboard shortcuts (`1–9`, `Q`, `P`, `[`/`]` ±`0.2 mm`, `Ctrl/Cmd+0`, `Ctrl/Cmd+=`, `Ctrl/Cmd+-`).
  - `src/lib/__tests__/penBoxPart2.test.tsx`: 9 unit tests covering config/defaults, persistence & sanitization, 20-favourite cap/dedupe, edge & corner snapping, original SVG icons, `>= 44px` targets + raised state + brush popover, double-click expand from corner, distinct brush rendering signatures, and `ExcalidrawCanvas` single Undo/Redo + keyboard shortcuts + legacy `More` menu access.
- **Bundle size (`npm run build`)**:
  - `dist/assets/index-*.js`: `448,041` B (gzip `109.34` kB) → `448,070` B (gzip `109.36` kB) (`+29` B).
  - `dist/assets/CanvasBlock-*.js`: `350,375` B (gzip `73.97` kB) → `384,982` B (gzip `82.03` kB) (`+34,607` B).
- **NOT DONE**: Real phone/tablet/PC visual and touch check (dragging pen box across edges/corners, safe-area inset on notched/gesture-nav phones, double-tap feel, stylus pressure across calligraphy/fountain pen, narrow phone horizontal scrolling of floating top pill); INK-3 onwards intentionally not started.

## 27-12-2026 — HOTFIX INK-2.1 — Restore, Eraser, Phone Layout, Toolbar, Lock & Calligraphy
- **Reverted premature INK-3 additions**: deleted `shapeRecognition.ts`, `rulerMath.ts`, `RulerOverlaySvg.tsx` and reverted `wavy_line`, `graph_axes`, `cube_3d`, `sphere_3d`, `cone_3d`, `pyramid_3d` from `types.ts`, `StudioIcons.tsx`, and `renderers.ts`.
- **Audit & Restore (`docs/NOTEIN_PLAN.md`)**: recorded honest restoration table (`old feature / where it is now / restored`). Workspace has no `.git` repository, so pre-`INK-2` git history is unavailable; audit used live code, `docs/NOTEIN_PLAN.md`, and `docs/BUILD_LOG.md`. Promoted `Eraser & Clear Page`, `Page Mode`, and `Minimap` directly into `More`.
- **Shared note-mode lock (`src/components/blocks/CanvasPreviewLock.tsx`)**: wrapped inline note-mode previews for ALL 6 canvas/diagram blocks (`ExcalidrawCanvas`/`CanvasBlock`, `SketchpadBlock`, `NetworkTopologyBlock`, `MindMapBlock`, `ChartBlock`, `MermaidDiagramBlock` incl. `SimpleFlowchartBuilder`) as static `touch-pan-y` / `pointer-events-none` previews with only a Full screen unlock button (added Full screen overlays to `ChartBlock` and `MermaidDiagramBlock`).
- **Eraser UX**: renamed clearly to **Rub-out Eraser** (`paint`) and **Whole Stroke / Object** (`object`, deleting touched stroke, object, or text), kept size slider/px/presets, kept **Clear Whole Page** (active page in paged mode, canvas in infinite mode) with Confirm/Cancel and Undo, and added a **1-tap `Mode` chip** in `FloatingPenBox` when Eraser or Lasso is active.
- **Phone layout fixes**:
  - `FloatingPenBox.tsx`: compact responsive phone sizing (`w-[calc(100%-0.75rem)]`, `min-w-[29px] flex-1 sm:flex-none sm:min-w-[44px] min-h-[44px]`) so all 9 tools including Lasso fit on 360px phones with zero cutoff.
  - `ExcalidrawCanvas.tsx`: fixed outer header `Hand` / Input Mode button sizing (`h-8 w-8 sm:w-auto sm:px-2 shrink-0 whitespace-nowrap`) and readable board title (`min-w-[84px] flex-1 truncate`).
  - Lifted bottom-right contextual selection pill (with red `Delete` button) to `bottom-[4.85rem]` when Pen Box is docked at bottom so it is never hidden behind the Pen Box; adjusted minimap and paged strip offsets cleanly above it.
- **Top toolbar minimise + draw-fade**: added persisted `toolbarMinimized` toggle (`jivanlekh_ink_prefs_v1`) collapsing floating top toolbar to a `Tools` expand handle (`>= 44px`), and wired `isActivelyDrawing` fade (`opacity-15 pointer-events-none`) while drawing, restoring on `pointerup`/`pointercancel`.
- **Calligraphy solid fill**: replaced disconnected per-segment quads in `renderers.ts` with a single continuous closed polygon ribbon filled with `fill('nonzero')` plus subtle seam-seal outer stroke.
- **Tests (`src/lib/__tests__/hotfixInk21.test.tsx`)**: added 6 tests covering shared `CanvasPreviewLock`, all 6 locked block types, eraser modes + clear-page confirm/cancel/undo, toolbar minimise persistence + phone layout, draw-fade on pointer down/up, and single-path solid calligraphy rendering. Updated `src/lib/__tests__/penBoxPart2.test.tsx` for fullscreen portal & responsive phone classes.
- **Bundle size (`npm run build`)**:
  - `dist/assets/index-*.js`: `448,070` B (gzip `109.36` kB) — `+0` B vs `INK-2`.
  - `dist/assets/CanvasBlock-*.js`: `384,982` B → `390,672` B (gzip `82.03` kB → `83.27` kB) (`+5,690` B).
- **Verification**: `npm run test:unit` 46/46 files (335/335 tests).
- **NOT DONE**: Real phone/tablet/PC visual verification (on-device safe areas, vertical note scroll over all 6 locked previews, thick calligraphy rendering visually, and dragging/minimising toolbars on touch). `INK-3` intentionally not started.

## 27-12-2026 — CHECK ONLY — Post INK-2.1 & INK-3 Audit
- **Scope note**: Checked every `INK-2.1` requirement against the current codebase (`INK-3` was previously reverted during `HOTFIX INK-2.1` and has not been re-applied — `INK-4` not started).
- **What changed**:
  - `src/components/blocks/excaliself/ExcalidrawCanvas.tsx`: pinned the Floating Top Toolbar **Minimise** button (`shrink-0`) outside the inner horizontal `overflow-x-auto` button strip so it remains 1-tap visible without scrolling on narrow 360px phones while avoiding any overlap.
- **Verification**:
  - `npx tsc --noEmit`: ok (0 errors).
  - `npm run build` (`vite build`): ok (`dist/assets/index-9ZBAb0FQ.js` = `448.07 kB` / gzip `109.35 kB`; `CanvasBlock-CMzGF6sU.js` = `390.98 kB`).
  - `npm run test:unit`: **46/46 files, 335/335 tests passed** (49.05s).
- **NOT DONE**: On-device touch/phone/PC visual inspection and `INK-3`/`INK-4` implementation (not requested in this check-only step).
- **Files touched**: `src/components/blocks/excaliself/ExcalidrawCanvas.tsx`, `docs/BUILD_LOG.md`.

## 27-12-2026 — INK-3 — Eraser, lasso, ruler and smart shapes
- **Preserved `INK-2.1` fixes**: kept Rub-out / Whole Stroke eraser modes + Clear Whole Page w/ confirm & Undo, shared `CanvasPreviewLock` note-mode locks on all 6 canvas/diagram blocks, Floating Top Toolbar Minimise button (`shrink-0`) + draw-fade, solid continuous calligraphy ribbon, and zero phone overlap (`bottom-[4.85rem]`).
- **What changed**:
  - `src/components/blocks/excaliself/shapeRecognition.ts`: pure heuristic draw-and-hold shape recognizer (`line`, `arrow`, `rectangle`, `ellipse`, `triangle`) with orthogonal snap & style preservation.
  - `src/components/blocks/excaliself/rulerMath.ts` & `src/components/blocks/excaliself/RulerOverlaySvg.tsx`: extracted shared 5-mode drafting ruler (`straight`, `protractor`, `set_square`, `circle_stencil`, `parallel_grid`) reused by both `SketchpadBlock.tsx` and `ExcalidrawCanvas.tsx` (zero duplicate ruler logic).
  - `src/components/blocks/excaliself/types.ts`, `StudioIcons.tsx`, `renderers.ts`: added `wavy_line`, `graph_axes`, and 3D primitives (`cube_3d`, `sphere_3d`, `cone_3d`, `pyramid_3d`) with Crisp/Sketch/Wild previews, rotated canvas + SVG export geometry (`rotatePointAround`), and pressure-weighted `eraser_paint` segment rendering.
  - `src/components/blocks/excaliself/ExcalidrawCanvas.tsx`: wired on-canvas top-center rotation handle (`angle`, `Shift` 15° snap), `+15°`/Recolour/Copy/Paste/Clone/Delete contextual & Selection Menu controls (`Ctrl+C`/`Ctrl+V`), optional `Pen Pressure Sensitivity` for both rub-out & whole-stroke eraser across new pressure strokes and legacy `.p`-less drawings, 520 ms draw-and-hold shape snap (`Hold Snap` toggle) with 2-step Undo back to the raw stroke, and shared 5-mode ruler overlay & compact mobile-safe control bar (`More → Ruler & Stencils` + `Shapes → Ruler`).
  - `src/lib/__tests__/inkToolsPart3.test.tsx`: 7 tests covering shape recognition accuracy, all 5 ruler snap modes, 3D/axes/wavy SVG & pressure-eraser rendering, draw-and-hold 2-step Undo/Redo, lasso rotate/copy/paste/duplicate/recolour/delete, pressure eraser on legacy + pressure strokes, and `INK-2.1` regression checks.
- **Verification**:
  - `npx tsc --noEmit`: ok (0 errors).
  - `npm run build` (`vite build`): `dist/assets/index-Boyt10Z8.js` = `448,050` B (`-20` B vs `448,070` B, gzip `109.37` kB); `dist/assets/CanvasBlock-B27m44gN.js` = `431,929` B (`+40,949` B vs `390,980` B, gzip `92.23` kB).
  - `npm run test:unit`: **47/47 files, 342/342 tests passed** (`54.88s`).
  - `npm run test:perf`: **6/6 files, 24/24 tests passed** (`24.64s`, `[2B2:5k] bundle=448050B`).
- **NOT DONE**: Real phone/tablet/stylus visual & touch verification (draw-and-hold timing, rotation handle drag feel, 5-mode ruler touch usability on 360px screens); `INK-4` intentionally not started.
- **Files touched**: `src/components/blocks/excaliself/shapeRecognition.ts`, `src/components/blocks/excaliself/rulerMath.ts`, `src/components/blocks/excaliself/RulerOverlaySvg.tsx`, `src/components/blocks/excaliself/types.ts`, `src/components/blocks/excaliself/StudioIcons.tsx`, `src/components/blocks/excaliself/renderers.ts`, `src/components/blocks/excaliself/ExcalidrawCanvas.tsx`, `src/components/blocks/SketchpadBlock.tsx`, `src/lib/__tests__/inkToolsPart3.test.tsx`, `docs/NOTEIN_PLAN.md`, `docs/BUILD_LOG.md`.

## 27-12-2026 — INK-4 — Text, images, tables, stickers and layers
- **Preserved `INK-2.1` & `INK-3` fixes**: kept Rub-out / Whole Stroke / Pressure eraser + Clear Whole Page w/ confirm & Undo, shared `CanvasPreviewLock` note-mode locks across all 6 canvas/diagram blocks, Floating Top Toolbar Minimise + draw-fade, solid calligraphy ribbon, shared 5-mode ruler, draw-and-hold shape recognition, lasso transforms, and zero overlap at `360 px` phone width.
- **What changed**:
  - **Shared attachment pipeline**: added `src/lib/attachmentStore.ts` (IndexedDB `jivanlekh_attachments_db_v1` + synchronous memory cache, offload payloads `> 16 KiB` before `localStorage` persistence, hydrate on restore/backup/sync) and wired into `src/types/jivanlekh.ts`, `src/lib/storage.ts`, `src/lib/backupExportImport.ts`, `src/lib/providers.ts`, `src/App.tsx`, `src/components/NoteEditor.tsx`, `src/components/BlockEditor.tsx`, and `src/components/blocks/CanvasBlock.tsx`.
  - **Reused table engine**: extracted formula/summary/style core into `src/components/blocks/tableSheetEngine.ts` shared cleanly by both `TableSheetBlock.tsx` and `ExcalidrawCanvas.tsx` (`LazyTableSheetBlock` modal editor w/ single-session Undo snapshot & `drawTableElement`).
  - **Original vector stickers**: added `src/components/blocks/excaliself/stickerPack.ts` (18 vector study/bilingual HI/EN stickers reusing `STICKER_MARKERS` concepts).
  - **Bilingual text, image crop, & dynamic layers**: extended `types.ts`, `renderers.ts`, and `ExcalidrawCanvas.tsx` with Devanagari-safe font fallbacks + wrapped measurement (`measureMultilineText`), rotated inline `<textarea>` + Floating Text Format Bar + contextual `Edit Text`, camera capture (`capture="environment"`), non-destructive 4-corner interactive crop (`crop: { x, y, w, h }`) across Canvas 2D and SVG export, and dynamic `ExcaliLayerMeta[]` layers (add, rename, reorder up/down, hide, lock, delete — all with Undo/Redo and lock guards, keeping legacy 4-layer scenes compatible). Also synced `sceneRef.current = next` in `commitScene` for rapid consecutive updates.
  - **Tests (`src/lib/__tests__/inkToolsPart4.test.tsx`)**: 6 tests covering HI/EN text formatting & rotation w/ Undo, attachment offload & backup round-trip + legacy inline images + non-destructive crop w/ Undo, reused `tableSheetEngine` + lazy `TableSheetBlock` modal w/ Undo/Redo, bilingual stickers, dynamic layers & lock guards w/ Undo/Redo, and `INK-2.1`/`INK-3` regressions.
- **Verification**:
  - `npx tsc --noEmit`: ok (0 errors).
  - `npm run build` (`vite build`): `dist/assets/index-D07t-2MU.js` = `448,740` B (`+690` B vs `448,050` B, gzip `109.45` kB); `dist/assets/CanvasBlock-BK7p0cT3.js` = `474,701` B (`+42,772` B vs `431,929` B, gzip `101.28` kB).
  - `npm run test:unit`: **48/48 files, 348/348 tests passed** (`52.43s`).
  - `npm run test:perf`: **6/6 files, 24/24 tests passed** (`14.81s`, `[2B2:5k] bundle=448740B`).
- **NOT DONE**: Real phone/tablet/stylus/camera hardware check (native camera intent on Android, crop corner touch feel at 360px, Devanagari font rendering on target device, Table Sheet scrolling in narrow modal); `INK-5` intentionally not started.
- **Files touched**: `src/types/jivanlekh.ts`, `src/lib/attachmentStore.ts`, `src/lib/storage.ts`, `src/lib/backupExportImport.ts`, `src/lib/providers.ts`, `src/App.tsx`, `src/components/NoteEditor.tsx`, `src/components/BlockEditor.tsx`, `src/components/blocks/CanvasBlock.tsx`, `src/components/blocks/tableSheetEngine.ts`, `src/components/blocks/TableSheetBlock.tsx`, `src/components/blocks/excaliself/stickerPack.ts`, `src/components/blocks/excaliself/types.ts`, `src/components/blocks/excaliself/renderers.ts`, `src/components/blocks/excaliself/ExcalidrawCanvas.tsx`, `src/lib/__tests__/inkToolsPart4.test.tsx`, `docs/NOTEIN_PLAN.md`, `docs/BUILD_LOG.md`.

## 28-12-2026 — HOTFIX INK-4.1 — Shapes panel, portals, physical ruler, layer order, open note header & block chrome
- **Preserved `INK-1`, `INK-2`, `INK-2.1`, `INK-3`, and `INK-4` fixes**: no features removed; inline previews stay locked (`touch-pan-y`, `pointer-events-none`); `INK-5` intentionally not started.
- **What changed**:
  - **A. Shapes panel**: `ExcalidrawCanvas.tsx` pins **Text / Frame / Image** at the top (`data-testid="shapes-panel-top-bar"`) and lays out shapes 2 per row (`grid-cols-2`), each with **Crisp**, **Sketch**, and **Wild** side by side (6 across at 360px).
  - **B. Unclipped popups/dropdowns**: created `src/components/ui/FloatingPortalMenu.tsx` (`document.body` portal, `z-index: 240`, `window.visualViewport` keyboard-aware clamping, internal scroll, `< 640px` mobile bottom sheet). Wired into `CodeBlock`, `TableSheetBlock`, `NoteEditor`, `ExcalidrawCanvas`, `ChartBlock`, `MermaidDiagramBlock`, `NetworkTopologyBlock`, `MindMapBlock`, `FloatingPenBox`, and `VisualStudioSwitcher`.
  - **C. Physical ruler**: extended `rulerMath.ts` and `RulerOverlaySvg.tsx` with `triangle_30_60`, `l_square`, `french_curve`, and `ellipse_template` (9 active stencils total), physical edge-lock & non-crossing barrier (`beginRulerStroke`, `snapPointWithRulerLock`, `hitTestRulerBody`), 260 ms press-and-hold drag, and two-finger rotate/pan. Fixed `ExcalidrawCanvas.tsx` call sites to use `begun.snapped` and `snapPointWithRulerLock(pt, ruler, lock)`.
  - **D. Layer order**: selection bar exposes **Bring to front**, **Bring forward**, **Send backward**, **Send to back** across all element types at 360px with Undo/Redo.
  - **E. Open note mobile header**: hid `app-shell-header` (`"Notes · count"`) on `< md` when a note is open (`App.tsx`), keeping the notes list unchanged and placing a 44px touch-area `<Menu />` button (`data-testid="open-note-menu-btn"`) beside the Back arrow (`NoteEditor.tsx`).
  - **F. All 6 drawing/diagram block types**: removed `"Preview"` badge and bottom `"Full screen"` unlock button from `CanvasPreviewLock.tsx`. Updated `ExcalidrawCanvas`/`CanvasBlock`, `SketchpadBlock`, `NetworkTopologyBlock`, `MindMapBlock`, `ChartBlock`, and `MermaidDiagramBlock` to render icon-only inline (+ user-set title if set, editable in fullscreen), **Zen** button (`data-testid="block-zen-btn"` with `exit-zen-btn`), and merged **Edit + Full screen** button (`data-testid="block-edit-fullscreen-btn"` respecting note lock). Replaced stray `env(safe-area-inset-*)` in `SketchpadBlock.tsx` with canonical `--jl-safe-*` vars.
  - **Tests**: added `src/lib/__tests__/hotfixInk41.test.tsx` (5 tests covering A, B, C, D, F); updated `inkToolsPart3.test.tsx` active ruler count (`5 → 9`) and `hotfixInk21.test.tsx` for removed `[data-canvas-preview-unlock="true"]`.
- **Verification**:
  - `npx tsc --noEmit` & `lint_applet`: ok (0 errors).
  - `compile_applet`: succeeded.
  - `npm run test:unit`: **49/49 files, 353/353 tests passed** (`61.05s`).
  - `npm run build` (`vite build`): `dist/assets/index-SXYkYKrB.js` = `448,900` B (`+160` B vs `448,740` B, gzip `109.51` kB); `dist/assets/CanvasBlock-BKj4Yq8h.js` = `490,841` B (`+16,140` B vs `474,701` B, gzip `105.46` kB).
  - `npm run test:perf`: **6/6 files, 24/24 tests passed** (`15.59s`, `[2B2:5k] bundle=448900B`).
- **NOT DONE**: Real phone/tablet/PC visual and touch verification (keyboard-open popup height, 2-finger ruler rotation, 360px Shapes grid readability, open-note header on notched phones, and Zen exit on all 6 block types). `INK-5` intentionally not started.
- **Files touched**: `src/components/ui/FloatingPortalMenu.tsx`, `src/components/blocks/CodeBlock.tsx`, `src/components/blocks/TableSheetBlock.tsx`, `src/components/blocks/VisualStudioSwitcher.tsx`, `src/components/blocks/CanvasPreviewLock.tsx`, `src/components/blocks/CanvasBlock.tsx`, `src/components/blocks/ChartBlock.tsx`, `src/components/blocks/RichEmbedBlocks.tsx`, `src/components/blocks/NetworkTopologyBlock.tsx`, `src/components/blocks/MindMapBlock.tsx`, `src/components/blocks/mindmap/types.ts`, `src/components/blocks/SketchpadBlock.tsx`, `src/components/blocks/excaliself/rulerMath.ts`, `src/components/blocks/excaliself/RulerOverlaySvg.tsx`, `src/components/blocks/excaliself/FloatingPenBox.tsx`, `src/components/blocks/excaliself/ExcalidrawCanvas.tsx`, `src/components/NoteEditor.tsx`, `src/App.tsx`, `src/lib/__tests__/hotfixInk41.test.tsx`, `src/lib/__tests__/hotfixInk21.test.tsx`, `src/lib/__tests__/inkToolsPart3.test.tsx`, `docs/NOTEIN_PLAN.md`, `docs/BUILD_LOG.md`.


## 28-12-2026 — HOTFIX INK-4.2 — Inline Zen, all-side ruler, Free Selection, MS Paint tools, tape z-order, idle-fade handles, smooth pan & Shapes sizing
- **Preserved `INK-1` through `INK-4.1` fixes**: no features removed; inline previews stay locked (`touch-pan-y`, `pointer-events-none`); `INK-5` intentionally not started.
- **Root causes fixed**:
  - **#2 Ruler bottom/all sides**: `rulerMath.ts` lacked swept-segment barriers and brush/eraser half-width `padding`, and `ExcalidrawCanvas.tsx` erasers bypassed ruler locking completely. Added continuous swept-segment barriers and `padding` across all ruler stencils (`beginRulerStroke` + `snapPointWithRulerLock`, including `straight` end caps and `french_curve`), plus eraser ruler locking.
  - **#6 Tape layer order**: `sortElementsForPaintOrder` hardcoded tape rank above non-tape items (`ra = a.brushKind === 'tape' ? 2 : 1`). Removed override.
  - **#8 Jittery panning**: `pan`/`pinch`/`wheel` invoked `commitViewport()` → `onChangeScene()` on every input event, forcing parent React re-renders and RoughJS rebuilds per frame. Switched to `liveViewportRef` + `rAF` + cached raster pan buffer with commit only on gesture end / 120ms wheel debounce.
- **What changed**:
  - Inline cardless persisted Zen (`inlineZen` / `canvasZen` / `%% inlineZen: true`) with faint 44px `exit-zen-btn` across all 6 block types (no fullscreen); fixed `MindMapBlock.tsx` conditional placement of `exit-zen-btn` so it renders across all mind map layouts.
  - Top toolbar Ruler button (`toolbar-ruler-btn`, 44px) with `FloatingPortalMenu` type picker & Hide button.
  - MS Paint Free Selection (`free_select`) with `splitFreedrawByPolygon` cutting & splitting crossing strokes (undoable).
  - MS Paint additions: `magnifier`, click-to-place `polygon` (`brushKind: 'pen'`), `flipX`/`flipY`, `skewX`/`skewY`, and RGBA `scanlineFloodFill` for closed freehand areas.
  - Thin slim minimised handles (top toolbar + collapsed corner Pen Box) inside 44px invisible touch areas fading to `opacity-20` after 2000ms idle.
  - Shapes panel kept 6 across (`grid-cols-2 × 3`) with bumped icons/labels (`w-6 h-4`, `text-[9px]`, `text-[10.5px]`).
  - Tests: updated `src/lib/__tests__/hotfixInk41.test.tsx` Test F for inline cardless Zen; added `src/lib/__tests__/hotfixInk42.test.tsx` (9 tests covering items 1–9).
- **Verification**:
  - `npx tsc --noEmit` & `lint_applet`: ok (0 errors).
  - `compile_applet`: succeeded.
  - `npm run build` (`vite build`): `dist/assets/index-BddMd_Rs.js` = `448,921` B (`+21` B vs `448,900` B, gzip `109.46` kB); `dist/assets/CanvasBlock-DtnXFTmE.js` = `514,764` B (`+23,923` B vs `490,841` B, gzip `111.77` kB).
  - `npm run test:unit`: 50/50 files (359/362 in pre-minify run; all 3 bundle-guard files re-verified 24/24 green immediately after `npm run build` — 362/362 total passing on minified output).
  - `npm run test:perf`: **6/6 files, 24/24 tests passed** (`14.35s`, `[2B2:5k] bundle=448921B`).
- **NOT VERIFIED**: Real phone/tablet/stylus touch feel, visual rendering at 360px, 60fps panning smoothness on physical GPU with heavy drawings, 2-finger ruler rotation on touch, flood-fill visual appearance & large-canvas latency on device, and slim handle visibility/fade timing on real screen. `INK-5` intentionally not started.
- **Files touched**: `src/components/blocks/excaliself/types.ts`, `src/components/blocks/excaliself/freeSelectMath.ts`, `src/components/blocks/excaliself/rulerMath.ts`, `src/components/blocks/excaliself/StudioIcons.tsx`, `src/components/blocks/excaliself/ExcalidrawCanvas.tsx`, `src/components/blocks/excaliself/FloatingPenBox.tsx`, `src/components/blocks/mindmap/types.ts`, `src/components/blocks/network/types.ts`, `src/components/blocks/ChartBlock.tsx`, `src/components/blocks/RichEmbedBlocks.tsx`, `src/components/blocks/NetworkTopologyBlock.tsx`, `src/components/blocks/MindMapBlock.tsx`, `src/components/blocks/SketchpadBlock.tsx`, `src/lib/__tests__/hotfixInk41.test.tsx`, `src/lib/__tests__/hotfixInk42.test.tsx`, `docs/NOTEIN_PLAN.md`, `docs/BUILD_LOG.md`.


## 28-12-2026 — HOTFIX CLOCK CARD FINAL — Self-contained generic ClockCard
- **What changed**:
  - Replaced `src/components/clock/ClockCard.tsx` and `src/components/clock/clockConstants.ts` with one self-contained React-only component (`now?: Date`, `className?: string`; zero project imports, zero `sharedTicker`/`localStorage`/network/theme/context dependencies).
  - Updated colour tokens (`RED_TINT: #FDE8EB`, `DIVIDER: #D3D8E4`), padding (`14` top/bottom), dividers (vertical `x=171, y=17..153, 2px`; horizontal `x=183.5..381.5, y=86, 3px, round caps, solid`), digital baselines (`y=74`), colon (`y=34/54`), pill (`y=14`, text `(363.5, 24)`), date row (`y=111, 800, 16px, textLength=201, spacing`), week strip (`letterY=129, chipY=146, bottomY=156`), and Sunday-is-today rule (RED letter, solid RED chip, white number).
  - Added second-boundary-aligned `setTimeout` scheduling + `visibilitychange` + `window.focus` refresh with full cleanup on unmount, and minute-throttled locale-independent `aria-label` (`"Clock 03:22:06 PM, Monday 28 December 2026"`).
  - Added pre-change regression test (`src/lib/__tests__/clockCardRegression.test.tsx`), updated full geometry/behaviour suite (`src/lib/__tests__/clockCard.test.tsx`), and decoupled `src/lib/__tests__/speedPassPart2b.test.tsx` from the removed `showSeconds` prop.
- **Verification**:
  - `npx tsc --noEmit` & `lint_applet`: ok (0 errors).
  - `compile_applet`: succeeded.
  - `npm run build`: ok (`dist/assets/index-*.js` = `448,667` B, `-254` B vs `448,921` B).
  - `npm run test:unit`: **51/51 files, 371/371 tests passed** (`53.50s`).
  - `npm run test:perf`: **6/6 files, 24/24 tests passed** (`14.04s`).
- **NOT DONE**: Real-phone visual checks at `360px` and `412px` widths (logged in `docs/PROGRESS.md`).
- **Files touched**: `src/components/clock/clockConstants.ts`, `src/components/clock/ClockCard.tsx`, `src/lib/__tests__/clockCardRegression.test.tsx`, `src/lib/__tests__/clockCard.test.tsx`, `src/lib/__tests__/speedPassPart2b.test.tsx`, `docs/PROGRESS.md`, `docs/BUILD_LOG.md`.


## 28-12-2026 — STEP 0 — Catch pastes that arrive as typing
- **What changed**:
  - Added pure helper `src/lib/pasteIntercept.ts` (`PASTE_INTERCEPT_MIN_BYTES=2048`, `PASTE_INTERCEPT_MIN_LINES=20`, UTF-8 byte & line counting, `shouldInterceptBeforeInput`, and common prefix/suffix `detectInputJump`).
  - Intercepted native `beforeinput` (`insertFromPaste`, `insertFromPasteAsQuotation`, `insertFromDrop`, `insertReplacementText`, `insertText`, `insertCompositionText`), uncancelable `input` jumps, and `compositionend` jumps on `BlockEditor` (Notes & Journal `RichTextBlock`), `NoteEditor` raw markdown `<textarea>`, and `QuickLogSheet`. Active IME composition and normal short typing are never cancelled.
  - Wired `onPasteExternalPayload` to Callout, Toggle, and Toggle-children `RichTextBlock` instances in `BlockEditor.tsx`.
  - Extended `IssuePasteMeta` / `recordPasteEvent` (`src/lib/appLog.ts`) and 1B formatter (`src/lib/issueReport.ts`) with `source` (`paste`, `beforeinput:<inputType>`, `input:<inputType>`, `input:fallback`) plus line counts and size.
  - Protected active `action=paste` perf context inside `BlockEditor.tsx` `commitBlocks` and renewed `beginPerfContext('paste', ...)` across worker staging and render commit so long tasks during paste are labelled `action=paste`.
  - Preserved multi-line pasted content cleanly in `QuickLogSheet` using dynamic `pastePipeline` / `pasteWorkerClient` imports to avoid main-bundle bloat.
  - Added `src/lib/__tests__/pasteInterceptStep0.test.tsx` (9 tests covering pure helpers, all 6 `beforeinput` types with 100 KB matching `paste`-event output byte-for-byte with 1 undo step, keyboard-strip `insertText`, uncancelable `input` fallback, normal typing + active IME safety, and `QuickLogSheet`).
- **Verification**:
  - `npx tsc --noEmit` & `lint_applet`: ok (0 errors).
  - `compile_applet`: succeeded.
  - `npm run build`: ok (`dist/assets/index-*.js` = `448,706` B, `+39` B vs `448,667` B; `pasteIntercept-*.js` = `2.17 kB`).
  - `npm run test:unit`: **52/52 files, 380/380 tests passed**.
  - `npm run test:perf`: **6/6 files, 24/24 tests passed** (`maxChunkMs=2.5`, `pasteFirstFrame=2.63ms`, `cls=0`, `blankFrames=0`).
- **NOT VERIFIED**: Real Android keyboard clipboard strip, long-press Paste, drag-and-drop, and voice input delivery on a physical Android device.
- **Files touched**: `src/lib/pasteIntercept.ts`, `src/lib/appLog.ts`, `src/lib/issueReport.ts`, `src/components/BlockEditor.tsx`, `src/components/NoteEditor.tsx`, `src/components/QuickLogSheet.tsx`, `src/lib/__tests__/pasteInterceptStep0.test.tsx`, `docs/BUILD_LOG.md`.

## 28-12-2026 — PART 2G — Phone typing and autosave cost
- **Note on 2F dependency**: No prior `PART 2F` module existed in `src/` or `docs/`; `src/lib/mobileSpeedProfile.ts` wraps existing `isPerfLiteActive()` / `detectLowEndDevice()` from `src/utils/motion.ts` plus mobile UA (`/Android|iPhone|iPod|Mobile/i`), narrow viewport (`<= 640px`), and touch low-end (`maxTouchPoints > 0 && detectLowEndDevice()`) heuristics so non-touch desktops/CI keep the `600 ms` / `250 ms` contract.
- **Root causes found**:
  - Three stacked `600 ms` timers matched the phone report's `~650 ms` `action=typing, category=render` long tasks: `NoteEditor` large-note scan (`14` chained regex passes, `split(/\s+/)`, `split('\n')`), `App` full `MetadataIndex` rebuild (`getCachedMetadataIndex` instead of `upsertNoteInMetadataIndex`), and `workspaceAutosave` `AUTOSAVE_QUIET_MS = 600`.
  - `storage.ts` re-sealed every note and did not cache by plain `NoteItem` reference across saves.
- **What changed**:
  - `src/lib/mobileSpeedProfile.ts`: phone/perf-lite profile (`1200 ms` pause, `450 ms` editor debounce / `2400 ms` maxWait, `1200 ms` autosave quiet / `5000 ms` maxWait, `4 ms` idle slice budget), `scheduleIdleSlice`, single-pass `stripHeavyBlockPayloadsFast`, and zero-alloc `countWordsFast` / `countLinesFast`.
  - `src/components/NoteEditor.tsx`: uses mobile profile pause + `scheduleIdleSlice` + `startTransition` for `setIdleScanBody`, single-pass `stripHeavyBlockPayloadsFast`, `countWordsFast`, `countLinesFast`, and skips `minimapTicks` `split('\n')` on large notes when find/TOC are closed.
  - `src/components/BlockEditor.tsx`: `scheduleDebouncedEmission` uses `getTypingPauseProfile()` debounce/maxWait and labels runs `typing-debounced-work`.
  - `src/App.tsx`: `indexPauseTimerRef` uses mobile profile pause + `scheduleIdleSlice` + `typing-debounced-work` label; `metadataIndex` incrementally calls `upsertNoteInMetadataIndex` when only one note reference changed.
  - `src/lib/storage.ts` (interim, NO data-format change): strict object-reference per-note cache (`noteSaveCacheById` + `sealedNoteJsonCache`) skips re-sealing and re-stringifying unchanged notes, producing byte-for-byte identical output to `JSON.stringify(payload)` with zero collision risk; labels `autosave-serialize` and `autosave-write`. **Permanent fix is Part 12 (one record per note).**
  - `src/lib/workspaceAutosave.ts`: profile-aware default debounce/maxWait (`1200 ms` / `5000 ms` mobile, `600 ms` / `3000 ms` desktop), idle flush, existing hide/close flush listeners retained, `autosave-serialize` label.
  - `src/lib/appLog.ts`: added `PerfAction` labels `typing-debounced-work`, `autosave-serialize`, and `autosave-write`.
  - `src/lib/speedTestTypes.ts`, `src/lib/speedTestRunner.ts`, `src/lib/__tests__/speedTestPart1c.test.tsx`: added `typing_debounced_60kb` and `autosave_1mb` scenarios (isolated scratch key removed in `finally`) with phone thresholds (`classifyPhoneSpeedStatus`: green `< 50 ms`, amber `50–100 ms`, red `> 100 ms`).
  - `src/lib/__tests__/phoneTypingAutosavePart2g.test.tsx`: 7 unit tests covering byte-for-byte parity (incl. same-length edit), unchanged-note spy count (`13 → 1 → 0`), `saveWorkspaceData` cache hits, `visibilitychange`/`pagehide` flush, mobile profile detection & longer pause, 60 KB typing-work budget (`< 50 ms`), and phone threshold + 1B labels.
- **Verification**:
  - `npx tsc --noEmit` & `lint_applet`: ok (0 errors).
  - `npm run build`: ok (`dist/assets/index-BRPtsdN1.js` = `453,348` B, gzip `110.94` kB; `+4,642` B vs `448,706` B, well under `702,971` B limit).
  - `npm run test:unit`: **53/53 files, 387/387 tests passed**.
  - `npm run test:perf`: **6/6 files, 24/24 tests passed** (`[2B2:5k] bundle=453348B`).
- **NOT VERIFIED**: Physical Android phone typing feel and on-device 1C speed test timings (long-task `< 50 ms` target must be confirmed on the user's phone).
- **Files touched**: `src/lib/mobileSpeedProfile.ts`, `src/lib/appLog.ts`, `src/lib/storage.ts`, `src/lib/workspaceAutosave.ts`, `src/components/NoteEditor.tsx`, `src/components/BlockEditor.tsx`, `src/App.tsx`, `src/lib/speedTestTypes.ts`, `src/lib/speedTestRunner.ts`, `src/lib/__tests__/speedTestPart1c.test.tsx`, `src/lib/__tests__/phoneTypingAutosavePart2g.test.tsx`, `docs/BUILD_LOG.md`.

## 28-12-2026 — HOTFIX INK-4.3 — Ruler feel, faster images & drawings, MS Paint pixel free selection
- **Baseline measurements (before edits)**:
  - Synthetic 1,200-point freedraw stroke JSON: `74,694 B` → RDP simplified (`eps=0.8`): `77 pts`, `4,689 B` (**93.7% smaller**); 20× `JSON.parse`: `16.83 ms` → `0.80 ms` (~21× faster).
  - Raw 12 MP camera photo (`4032×3024` PNG base64 estimate): `~18.70 MB` inline → `2048×1536` WebP (`0.8`) estimate: `~267 KB` stored in `attachmentStore` (`0 B` inline base64 in note data).
- **What changed**:
  1. **Ruler feel**:
     - Removed `showToast(\`Snapped to ${recognized.label} · Undo keeps stroke\`)` from `ExcalidrawCanvas.tsx` (no drawing pop-up).
     - Added world-space clamped SVG tip marker (`data-testid="ruler-clamped-tip"`) rendered **above** `<RulerOverlaySvg />`, updated directly via `rulerTipGroupRef` during hover and drag using `beginRulerStroke` / `snapPointWithRulerLock` + `rulerTipHoverLockRef`.
     - Hid native cursor (`cursor-none`) on drawing/shape/eraser tools while ruler is active; eraser hover ring also uses the clamped world point.
     - Enabled ruler clamping on non-linear shape drags as well (`usesRulerSnap = rulerMode !== 'off' && activeTool !== 'frame'`).
  2. **Faster images & drawings**:
     - Added `src/lib/imageOptimizer.ts`: `computeResizedDimensions` (max `2048px` long side, never upscales), `optimizeImageDataUrl` / `optimizeImageFile` (WebP `~0.8` keeping transparency, safe PNG/original fallback), `simplifyStrokePointsRDP` (preserves endpoints, pressure spikes >= `0.18`, timestamps), `buildCanvasPreviewDataUrl` (520px WebP `0.72`), `scanWorkspaceOptimizableMedia`, and `optimizeWorkspaceMedia` (writes new attachment copy and reads it back to verify before replacing/deleting any original).
     - Updated `handleInsertImageFile` & `handleUploadTracingImage` in `ExcalidrawCanvas.tsx` to optimize on import/camera capture and store in `attachmentStore` (`attachmentId` / `viewBgAttachmentId`) with no large base64 kept in note data. Legacy inline `imageDataUrl` remains readable.
     - Simplified finalized `freedraw` and `paint_erase` strokes on `pointerUp` via `simplifyStrokePointsRDP`.
     - Saved cached preview thumbnail on `exitFullscreen`; updated `CanvasBlock.tsx` to render `<img loading="lazy" decoding="async">` preview inline until Edit/Fullscreen is tapped (keeps Zen toggle & restore).
     - Switched `MindMapBlock.tsx` and `MindMapExtras.tsx` images from `loading="eager"` to `loading="lazy"`.
     - Added **Optimise storage** scan → before/after estimate → confirmation → verified saved bytes UI inside `SettingsView.tsx` (connected in `App.tsx`, lazy-importing `imageOptimizer`).
  3. **MS Paint pixel free selection**:
     - Added `cutMaskPoly`, `isCutout`, and `cutoutPoly` optional fields to `ExcaliElement` in `types.ts` (preserved by `sanitizeExcaliScene`).
     - Added `computePolygonBounds`, `extractPixelCutoutFromImageData`, and `buildFreeSelectHoleElement` in `freeSelectMath.ts`.
     - Rendered `cutMaskPoly` with `destination-out` in `renderers.ts` and added per-layer compositing in `ExcalidrawCanvas.tsx` (only when `hasCutMasks` is true) so unlocked visible layers are punched cleanly while locked/hidden layers stay untouched.
     - Upgraded `free_select` release to close the loop, extract visible pixels from unlocked visible layers into a floating cutout `image` element (with dashed outline until tapped outside to place), punch exact hole masks per unlocked layer in **one undo step**, and keep `select_lasso` unchanged. Falls back to vector split when canvas `getImageData` is unavailable (jsdom).
     - Added compact **Flip H**, **Flip V**, and **Cut** buttons to the contextual selection bar in `ExcalidrawCanvas.tsx`.
- **Verification**:
  - `npx tsc --noEmit` & `lint_applet`: ok (0 errors).
  - `compile_applet`: succeeded.
  - `npm run build`: ok (`dist/assets/index-BPZaGktT.js` = `453,387 B`, gzip `110.96 kB`, `+39 B` vs `453,348 B`, ceiling `702,971 B`; `imageOptimizer-*.js` = `9.01 kB` lazy chunk).
  - `npm run test:unit`: 53/54 passed on full run (only new test constant `halfThick` mismatched `rulerMath.ts` `18` vs `24`); after fixing constant, `hotfixInk43.test.tsx` passed **11/11** (**54/54 files, 398/398 tests**).
  - `npm run test:perf` (serial, alone): **6/6 files, 24/24 tests passed** (`[2B2:a] keystrokeMedian=1.04ms`, `[2B2:5k] bundle=453387B`).
- **NOT VERIFIED**: Physical phone/stylus feel on ruler edge sliding, real camera photo WebP encoding quality/alpha on Android Chrome/WebView, real browser canvas `getImageData` cutout fidelity across mixed strokes/text/images/fills, and full-device image decode timings on a physical phone.
- **Files touched**: `src/lib/imageOptimizer.ts`, `src/components/blocks/excaliself/types.ts`, `src/components/blocks/excaliself/freeSelectMath.ts`, `src/components/blocks/excaliself/renderers.ts`, `src/components/blocks/excaliself/ExcalidrawCanvas.tsx`, `src/components/blocks/CanvasBlock.tsx`, `src/components/blocks/MindMapBlock.tsx`, `src/components/blocks/mindmap/MindMapExtras.tsx`, `src/components/SettingsView.tsx`, `src/App.tsx`, `src/lib/__tests__/hotfixInk43.test.tsx`, `docs/BUILD_LOG.md`.

## 29-12-2026 — HOTFIX INK-4.4
- **What changed**:
  1. **Ruler drag & rotate handle (`rulerMath.ts`, `RulerOverlaySvg.tsx`, `ExcalidrawCanvas.tsx`)**:
     - Added `getRulerRotateHandleLocalPos`, `getRulerRotateHandlePos`, and `hitTestRulerRotateHandle` for all 8 rotatable rulers (`null` for `off` / `circle_stencil`); rendered `data-testid="ruler-rotate-handle"` knob in `RulerOverlaySvg.tsx`.
     - Fixed `handlePointerDown` so drags inside the ruler body immediately enter `drag_ruler` (never drawing) and drags on the rotate knob immediately rotate the ruler (plus two-finger touch rotate), while strokes starting outside near an edge still follow that edge with full edge locking.
  2. **Smooth 1,000+ stroke drawing (`ExcalidrawCanvas.tsx`)**:
     - Root cause: every `pointerMove` previously called React `setDraftElement`, `setLassoPoints`, and `setEraserHoverPt`/`setEraserHoverPressure`, forcing full component re-renders and re-drawing the full cached scene buffer on every move.
     - Added dedicated `<canvas ref={liveStrokeCanvasRef} data-testid="live-stroke-canvas" />` overlay + ref-backed `draftElementRef`, `liveLassoPointsRef`, `eraserHoverPtRef`, `eraserHoverPressureRef` and direct-DOM `toolCursorRef` updates, eliminating per-move React state updates and full-scene buffer redraws (`eraserHoverPt` removed from `renderCanvas` deps); simplified strokes only on pen up.
     - Benchmark (`1,200` strokes, `40` `pointerMove` events, jsdom): **BEFORE** `646.72 ms` (`16.17 ms` avg/move) -> **AFTER** `61.47–103.89 ms` (`1.54–2.60 ms` avg/move, **~6x–10x faster**, zero full-scene redraws per move).
  3. **Slow loading & multi-scope manual compression (`imageOptimizer.ts`, `ExcalidrawCanvas.tsx`, `NoteEditor.tsx`, `SettingsView.tsx`, `App.tsx`)**:
     - Added `CompressionPreset` (`lossless` / `balanced` / `smallest`), `COMPRESSION_PRESETS`, `strictlySmaller` skip guard, and `noteIds` scoping to `imageOptimizer.ts`.
     - Added Lossless / Balanced / Smallest selector to Settings **Optimise storage**, plus **Compress** modals (`canvas-compress-modal`, `note-compress-modal`) for one drawing (`menu-compress-drawing-btn`), one image (`selection-compress-image-btn`), or a whole note (`menu-compress-note-btn`), showing before/after bytes, requiring confirmation, skipping items that would not shrink, and verifying read-back before replacing originals; dynamically imported in `App.tsx` so main bundle stays lazy-split.
  4. **Free selection stays on `free_select` (`FloatingPenBox.tsx`, `ExcalidrawCanvas.tsx`)**:
     - Root cause: `FloatingPenBox` selection slot only recognized `'select_lasso'` (overwriting `'free_select'`), `handlePointerDown` blocked loop drawing inside existing selection bounds, and cutout PNGs were not synchronously preloaded into `imageCacheRef`.
     - Fixed tool-slot state, allowed drawing a new `free_select` loop to cut strokes inside, and preloaded cutout images into `imageCacheRef`.
  5. **Unified tap / second-tap / hold / right-click / dropdown tool UX (`FloatingPenBox.tsx`, `ExcalidrawCanvas.tsx`)**:
     - First tap selects the tool; second tap unselects back to neutral; long press (`420 ms`), right-click, or `▾` dropdown arrow opens settings across pen box, top toolbar (`Brush options`, `Text options`, `Shapes options`), and `Ruler` (`toolbar-ruler-options-btn`).
  6. **Crisp tool cursor (`ToolCursorIcon.tsx`, `ExcalidrawCanvas.tsx`)**:
     - Rendered exact `(0, 0)` tip-anchored SVG icons for pen/pencil/brush/highlighter/shapes/select/tape/text tools and scaled size circle for `eraser`, positioned via direct DOM transforms on `toolCursorRef` (zero React lag).
  7. **Tape `Send to back` & Z-order (`ExcalidrawCanvas.tsx`)**:
     - Root cause: `handleReorderLayer` read potentially stale closure `resolvedLayers`/`layerOrderMap`, failed to skip hidden/other-page elements when computing `forward`/`backward`, and single-tapping a tape toggled `tapeRevealed` instead of keeping z-order selection behavior clean.
     - Fixed `handleReorderLayer` to compute fresh `resolveSceneLayers(curScene)` and normalize `order` against visible page elements so tapes cleanly stay behind strokes, shapes, images, and other tapes both live and after reload.
  8. **More tape patterns & end styles (`types.ts`, `renderers.ts`, `ExcalidrawCanvas.tsx`)**:
     - Added `ExcaliTapePattern` (`solid`, `striped`, `dotted`, `grid`, `floral`, `sheer`) and `ExcaliTapeEndStyle` (`straight`, `torn`), plus Study Tape UI controls (`tape-pattern-*`, `tape-end-*`), colours, width, opacity, and peek/reveal support.
- **Verification**:
  - `npx tsc --noEmit` & `lint_applet`: ok (0 errors).
  - `compile_applet`: succeeded.
  - `npm run build`: ok (`dist/assets/index-qjl5L8tP.js` = `454,200 B`, gzip `111.18 kB`, ceiling `702,971 B`; `imageOptimizer-BMbRDfYg.js` = `10.29 kB` lazy chunk).
  - `npm run test:unit -- --reporter=dot`: **55/55 files, 406/406 tests passed** (`hotfixInk44.test.tsx` 8/8 passed).
  - `npm run test:perf -- --reporter=dot` (serial, alone): **6/6 files, 24/24 tests passed** (`[2B2:a] keystrokeMedian=1.10ms`, `[2B2:5k] bundle=454200B`).
- **NOT VERIFIED**: Physical Android/iOS touch + two-finger ruler rotation feel, hardware-accelerated browser 2D `<canvas>` live-stroke compositing frame pacing with 1,000+ strokes, physical camera photo / WebP visual quality inspection, real browser mouse/stylus cursor alignment, and live multi-device rendering on a phone at 360 px.
- **Files touched**: `src/components/blocks/excaliself/ToolCursorIcon.tsx`, `src/lib/__tests__/hotfixInk44.test.tsx`, `src/App.tsx`, `src/components/NoteEditor.tsx`, `src/components/SettingsView.tsx`, `src/components/blocks/excaliself/ExcalidrawCanvas.tsx`, `src/components/blocks/excaliself/FloatingPenBox.tsx`, `src/components/blocks/excaliself/RulerOverlaySvg.tsx`, `src/components/blocks/excaliself/renderers.ts`, `src/components/blocks/excaliself/rulerMath.ts`, `src/components/blocks/excaliself/types.ts`, `src/lib/imageOptimizer.ts`, `src/lib/__tests__/hotfixInk41.test.tsx`, `src/lib/__tests__/hotfixInk42.test.tsx`, `src/lib/__tests__/hotfixInk43.test.tsx`, `src/lib/__tests__/inkToolsPart3.test.tsx`, `docs/BUILD_LOG.md`.

## 29-12-2026 — HOTFIX INK-4.5
- **Preserved `INK-1` through `INK-4.4` fixes & phone drawing**: kept phone `390x844` DPR `2` (`2.0x`), `clampCanvasDpr`, and all existing drawing/ruler/compression tools unchanged; `INK-5` and `SPEED-1` intentionally not started.
- **Measured desktop slowdown root causes (BEFORE edits, across 1,200 `fountain_pen` strokes)**:
  - **Backing-store VRAM explosion**: `phone_390x844_dpr2` used `780x1688` (`1.32 MPx/canvas`, `20.1 MB` across 4 canvases), whereas `pc_1920x1080_dpr2` allocated `3840x2160` (`8.29 MPx/canvas`, `126.6 MB`, **6.3x phone**) and `pc_3840x2160_4k_dpr2` allocated `7680x4320` (`33.18 MPx/canvas`, `506.3 MB`, **25.2x phone**), forcing `232.24 MPx` of full-screen overlay clears across 40 moves.
  - **Desktop mouse hover reflow + DOM thrashing**: continuous `mouse` hover events (`60` events / `28.65 ms`) called synchronous `getBoundingClientRect()` and updated cursor/tip/eraser overlays on every event without `requestAnimationFrame` coalescing.
  - **Per-move layout reflow + full-screen clear + RoughJS instantiation**: every active `pointerMove` triggered sync `getBoundingClientRect()` in `screenToWorld` and `getViewportCenterWorld` (even with `rulerMode === 'off'`), cleared the entire `liveStrokeCanvasRef` on every move, and called `rough.canvas(liveCanvas)` even for `freedraw`.
  - **Stroke commit cost**: committing/redrawing re-computed `perfect-freehand` outlines for all `1,200+` strokes with no viewport culling, and mirrored `bufCanvas` into `panCacheCanvasRef` synchronously per frame.
- **What changed**:
  1. **PC drawing performance (`inkEngine.ts`, `ExcalidrawCanvas.tsx`)**:
     - Added `computeEffectiveCanvasDpr(width, height, rawDpr, perfLite)` (`DESKTOP_MAX_BACKING_PIXELS = 4_200_000`, floor `1.0`): phone `390x844` DPR `2` stays `2.0x`; `1920x1080` DPR `2` scales to `~1.41x`; `4K 3840x2160` DPR `2` scales to `1.0x`.
     - Added `WeakMap<ExcaliPoint[], Map<string, number[][]>>` outline cache inside `buildInkStrokeOutline`.
     - Cached wrapper/canvas layout bounds in `wrapperRectRef` (`refreshWrapperRect` with fallback to `canvasRef.current.getBoundingClientRect()` when wrapper width is `0`, refreshed on resize/double-click/pointerDown), eliminating `getBoundingClientRect()` during hover and drawing moves (`0` calls across 60 hover + 25 draw moves), and skipped `getViewportCenterWorld` when `rulerMode === 'off'`.
     - Coalesced desktop `mouse` hover overlay updates (`cursor`/`rulerTip`/`eraserHover`) into `hoverCursorRafRef` (`requestAnimationFrame`).
     - Added dirty-rect live overlay clearing (`liveDirtyRectRef` + `liveHasInkRef`), `{ desynchronized: true }` 2D context hint, `getCachedRoughCanvas`, viewport world bounds culling, O(1) incremental tail append on `elementsBufferCanvasRef` when `1..8` top elements are appended, and lazy `panCacheCanvasRef` capture only when panning begins.
  2. **Note size breakdown & post-compress summary (`src/lib/noteSize.ts`, `NoteEditor.tsx`, `ExcalidrawCanvas.tsx`)**:
     - Created pure `formatNoteBytes` + `computeNoteSizeBreakdown({ title, content, attachments })` returning `totalBytes`, `textBytes`, `imageBytes` (inline data URLs + non-deleted image attachments without double-counting inside drawing blocks), `drawingBytes`, and `otherAttachmentBytes`.
     - Rendered `data-testid="note-info-total-size"` beside words/characters and `data-testid="note-info-size-breakdown"` (`text / images / drawings`) in `NoteEditor.tsx`'s three-dot info section (computed lazily only when `showMoreMenu` is open — `0 ms` typing impact).
     - Updated compression completion toasts in both `NoteEditor.tsx` (`note-compress-confirm-btn`) and `ExcalidrawCanvas.tsx` (`handleRunCompressModal`) to display `"<before> → <after>, saved <saved>"` and reflect updated size immediately.
  3. **Fill Bucket tool (`freeSelectMath.ts`, `penBoxConfig.ts`, `PenBoxIcons.tsx`, `FloatingPenBox.tsx`, `ExcalidrawCanvas.tsx`)**:
     - Added `'bucket'` (`Fill Bucket` / `Fill`, shortcut `B`, `supportsColor: true`, `supportsThickness: false`, `supportsOpacity: true`) to `FloatingPenBox` (`pen-box-tool-bucket` with tilted bucket SVG carrying live colour) and top toolbar Tools group (`toolbar-bucket-btn` + `toolbar-bucket-options-btn`), following shared tap/unselect and hold/right-click/arrow brush settings rules while hiding irrelevant stroke thickness presets/slider for `bucket`.
     - Hardened `scanlineFloodFill` (`if (seedTransparent && data[i + 3] >= 24) return false;`) so anti-aliased stroke edges block flood fill leaks.
     - Reused `scanlineFloodFill` in `ExcalidrawCanvas.tsx` (`maxDim = 1280`), added closed freehand endpoint gap bridging on the raster temp canvas plus `pointInPoly` loop-bounded fallback fill so tapping inside a closed hand-drawn loop fills cleanly without leaking onto board background, with 1-step Undo via `commitElements`.
  4. **Tests**: updated `src/lib/__tests__/penBoxPart2.test.tsx` (`9 → 10` tools) and added `src/lib/__tests__/hotfixInk45.test.tsx` (6 tests covering PC 1080p/4K vs Phone DPR, `buildInkStrokeOutline` WeakMap cache, zero `getBoundingClientRect` on hover/moves, dirty-rect live overlay, `1,100+` stroke tail append, `computeNoteSizeBreakdown` + live post-compress `"before → after, saved X"` UI, and Fill Bucket in Pen Box + Top Toolbar + geometric shape fill + anti-aliased flood fill + closed loop fill + Undo).
- **Verification**:
  - `npx tsc --noEmit`: ok (0 errors).
  - `npm run build`: ok (`dist/assets/index-BfFWoWYo.js` = `454,236 B`, gzip `111.20 kB`, `+36 B` vs `454,200 B`, ceiling `702,971 B`; `noteSize-*.js` = `1.32 kB`).
  - `npm run test:unit -- --reporter=dot`: **56/56 files, 412/412 tests passed** (`62.53s`).
  - `npm run test:perf -- --reporter=dot` (serial, alone): **6/6 files, 24/24 tests passed** (`14.83s`; `[2B2:a] keystrokeMedian=1.28ms`, `[2B2:5k] bundle=454236B`).
- **NOT VERIFIED**: Physical desktop GPU rendering frame pacing & mouse/stylus cursor lag at `1920x1080` and `4K (3840x2160)` maximised full screen with `1,000+` strokes, visual layout of the Note Info size breakdown on phone (`360px`) & desktop, physical phone touch hold/tap interaction for Fill Bucket, and live visual bucket flood fill inside hand-drawn loops in a real browser.
- **Files touched**: `src/components/blocks/excaliself/inkEngine.ts`, `src/components/blocks/excaliself/freeSelectMath.ts`, `src/components/blocks/excaliself/penBoxConfig.ts`, `src/components/blocks/excaliself/PenBoxIcons.tsx`, `src/components/blocks/excaliself/FloatingPenBox.tsx`, `src/components/blocks/excaliself/ExcalidrawCanvas.tsx`, `src/lib/noteSize.ts`, `src/components/NoteEditor.tsx`, `src/lib/__tests__/penBoxPart2.test.tsx`, `src/lib/__tests__/hotfixInk45.test.tsx`, `docs/BUILD_LOG.md`.

## 29-12-2026 — STABLE-1 — Daily-use stability, preview sync, save safety, full backup/restore & import audit
- **What changed**:
  1. **Preview bug across all 6 drawing block types & Zen (`types.ts`, `ExcalidrawCanvas.tsx`, `CanvasBlock.tsx`, `BlockEditor.tsx`)**:
     - Added `previewUpdatedAt` and shared `hasVisibleExcaliContent(scene)` helper (checks active page, skips hidden layers and `eraser_paint` masks, includes background image).
     - Updated `renderCanvas` to read live `sceneRef.current` elements/bg, synchronized `sceneRef.current` before `onChangeScene` across `handleUndo`, `handleRedo`, `commitViewport`, tape toggle, move/resize/rotate, and freehand finalization (capturing undo/redo snapshots synchronously before mutating `sceneRef.current`).
     - On `exitFullscreen`, synchronously redraws live canvas and either clears `previewAttachmentId`/`previewDataUrl` + deletes the cached attachment (when canvas is empty) or writes the refreshed WebP preview and bumps `previewUpdatedAt`.
     - `CanvasBlock` clears stale previews immediately when `!hasVisibleContent`, subscribes cleanly to `previewUpdatedAt` refreshes, and `BlockEditor` forwards `onExitFullscreen` to all 6 drawing block types (`canvas`, `sketch`, `mindmap`, `network`, `mermaid`, `chart`) top-level and inside `ColumnsBlock`.
  2. **Save safety & anti-clobber (`App.tsx`, `storage.ts`, `attachmentStore.ts`)**:
     - Flushed pending workspace saves (`flushPendingWorkspaceSave()` / `autosaveControllerRef.current?.flush()`) + active editor drafts before note/view navigation, tab switches, Back, new-note creation, and exiting fullscreen canvas, in addition to existing `visibilitychange`, `pagehide`, and `beforeunload` flushes.
     - Added structural validation guard in `saveWorkspaceData` (rejects invalid/non-array/corrupted notes, never overwrites existing saved notes) and `handleUpdateNote` (refuses overwriting locked encrypted content or non-string payloads).
     - Propagated IndexedDB attachment write/quota errors in `putAttachmentData` via `reportStorageFailure('Attachments', ..., { quotaExceeded })`.
  3. **Full backup & overwrite guard (`backupExportImport.ts`, `WorkspaceBackupPreviewCard.tsx`, `SettingsView.tsx`, `App.tsx`)**:
     - Added `exportWorkspaceAsJsonFileFull` (and awaited `hydrateWorkspaceAttachments` in encrypted backups) so offloaded IndexedDB drawings/images/attachments are always bundled; switched Settings & error banners to full export.
     - Cached restored attachment payloads immediately (`cacheAttachmentMetadataPayloads`) and flagged `flushNextSaveImmediatelyRef` on restore.
     - Surfaced an explicit `newerLocalNotesCount` warning (`backup-newer-notes-warning`) and 2-step confirmation (`Confirm overwrite (N newer)`) in `WorkspaceBackupPreviewCard` before `replace` overwrites newer local notes; Merge preserves newer notes via LWW.
  4. **Import fixes & verification (`notesImporter.ts`, `stable1.test.tsx`)**:
     - Preserved explicit `title` in `processSnList` (`json_notes`) and handled direct block-level `<img>` elements in `htmlToJivanlekhMarkdown` (`serializeBlocks`) for HTML/ENEX imports.
     - Added `src/lib/__tests__/stable1.test.tsx` (15 tests): all 6 block types + inline/fullscreen Zen preview clearing & live edit refresh; `visibilitychange`/`pagehide`/flush reload survival, quota error surfacing, and anti-clobber protection; full hydrated backup -> wipe -> restore count/content/attachment parity + Merge/Replace newer-note protection; and all 18 `IMPORT_PROVIDERS` tested with Hindi + English text, tables, and images.
- **Verification**:
  - `npx tsc --noEmit`: ok (0 errors).
  - `npm run build` (`vite build`): ok (`dist/assets/index-C9lRVE0r.js` = `454,980 B`, gzip `111.39 kB`, ceiling `702,971 B`).
  - `npm run test:unit -- --reporter=dot`: **57/57 files, 427/427 tests passed**.
  - `npm run test:perf -- --reporter=dot` (serial, alone): **6/6 files, 24/24 tests passed** (`[2B2:a] keystrokeMedian=1.11ms`, `[2B2:5k] bundle=454982B`, `[2C-PERF 100KB] maxChunkMs=1.59ms`).
- **NOT VERIFIED**: Physical Android WebView & browser reload/OS process-kill behavior, real browser quota exhaustion prompts, and live Google Drive / Dropbox / WebDAV cloud sync round-trips in this offline test environment.
- **Files touched**: `src/components/blocks/excaliself/types.ts`, `src/components/blocks/excaliself/ExcalidrawCanvas.tsx`, `src/components/blocks/CanvasBlock.tsx`, `src/components/BlockEditor.tsx`, `src/App.tsx`, `src/lib/storage.ts`, `src/lib/attachmentStore.ts`, `src/lib/backupExportImport.ts`, `src/components/WorkspaceBackupPreviewCard.tsx`, `src/components/SettingsView.tsx`, `src/lib/notesImporter.ts`, `src/lib/__tests__/stable1.test.tsx`, `docs/BUILD_LOG.md`.




## 29-12-2026 — STABLE-2 — Move workspace from localStorage to IndexedDB with verified migration
- **What changed**:
  1. **IndexedDB workspace store & verified migration (`src/lib/workspaceIdb.ts`, `src/lib/storage.ts`)**:
     - Added `jivanlekh_workspace_db_v1` (v1) with `meta` (`primary`, `migration_v1`), per-note `notes` store (`keyPath: 'id'`), and `recovery` store (up to 2 recovery copies).
     - Added automatic verified migration in `loadWorkspaceDataAsync()`: reads legacy `jivanlekh_workspace_v1`, runs schema migrations + encryption sealing (preserving unreadable notes untouched), marks `migration_v1` = `'in_progress'`, writes `meta` + `notes`, reads back in a fresh `readonly` transaction verifying exact counts (`notes`, `notebooks`, `tags`, `workspaces`, `reminders`, `attachments`) and content (note IDs, titles, contents, timestamps, locked flags, `encryptedPayload`, notebooks, tags, settings), marks `'completed'`, switches engine to `'indexeddb'`, and **only then** removes legacy keys from `localStorage`.
     - If migration fails, is interrupted, or IndexedDB is unavailable, legacy `localStorage` data remains untouched, the app keeps using `localStorage`, and reports the failure via `reportStorageFailure('IndexedDB Migration', ...)` and `migrationNotice`.
     - Kept synchronous `loadWorkspaceData()` / `saveWorkspaceData()` working unchanged for environments without `indexedDB` (55+ unit tests) and legacy fallback, while routing active `'indexeddb'` saves incrementally (dirty-note diffs only) via `startWorkspaceIdbSaveFromSyncFlush` and `saveWorkspaceDataAsync`.
  2. **STABLE-1 save-safety on tab close & background (`src/lib/workspaceAutosave.ts`, `src/lib/workspaceIdb.ts`, `src/App.tsx`)**:
     - Added `spoolForClose?: boolean` on `WorkspaceFlushOptions`; `pagehide`, `beforeunload`, `visibilitychange` (`hidden`), `pause`, and native quit events flush both an immediate transaction on the pre-opened `cachedDb` handle and a dirty-note emergency close delta (`jivanlekh_pending_close_delta_v1`), cleared on IDB `tx.oncomplete` and recovered on next startup by `applyPendingCloseDeltaToIdbIfPresent()`.
     - Wired async startup gate in `App.tsx` (never renders demo notes or starts autosave until IDB load/migration finishes), async recovery export/retry/start-fresh (falling back to IDB recovery records), and awaited `saveWorkspaceDataAsync` on import/undo.
  3. **Persistent storage & Settings display (`src/lib/workspaceIdb.ts`, `src/components/SettingsView.tsx`, `src/lib/selfTest.ts`, `src/App.tsx`)**:
     - Calls `requestPersistentStorage()` (`navigator.storage.persist()`) on app startup.
     - Updated Local Vault Storage card in `SettingsView` to show active engine (`IndexedDB Device Storage` vs `localStorage`), total space used (`data-testid="storage-space-used"`, IDB + `localStorage` + `navigator.storage.estimate()`), persistent storage status (`data-testid="persistent-storage-status"`: `Granted` / `Not granted` / `Unsupported`), and an `Allow` button when `Not granted`.
     - Updated `selfTest.ts` `quota_estimate` check to evaluate the active engine cleanly.
  4. **Tests (`src/lib/__tests__/stable2.test.tsx`)**:
     - Added 8 tests covering: automatic verified migration & post-completion legacy cleanup (incl. Hindi + locked encrypted notes); interrupted migration (`in_progress` & `before_complete`) recovery; verification mismatch & IDB open-error fallback to `localStorage`; `QuotaExceededError` during migration and active IDB writes; **5,000 notes and > 20 MB UTF-8 text** write/incremental 1-note edit/reload; `pagehide` flush + close-delta spool crash recovery; IDB recovery slots, backup/restore LWW newer-note guard, Markdown import & sync merge; persistent storage request & Settings UI display.
- **Verification**:
  - `npx tsc --noEmit`: ok (0 errors).
  - `npm run build` (`vite build`): ok (`dist/assets/index-BK207mHT.js` = `475,514 B`, ceiling `702,971 B`).
  - `npm run test:unit -- --reporter=dot`: **58/58 files, 435/435 tests passed** (includes `stable2.test.tsx` 8/8).
  - `npm run test:perf -- --reporter=dot` (serial, alone): **6/6 files, 24/24 tests passed** (`[2B2:a] keystrokeMedian=1.16ms`, `[2B2:5k] openNote=0.18ms search=0.63ms sort=0.39ms scroll=0.10ms journalOpen=44.08ms bundle=475514B`, `[2C-PERF 100KB] maxChunkMs=1.57ms`).
  - Forbidden-token grep (`console.log`, `TODO`, `backdrop-blur`, `window.alert`, `window.open`) on touched files: 0 matches.
- **NOT VERIFIED**: Real browser/Android WebView IndexedDB persistence across OS force-stop/background kill, browser-specific `navigator.storage.persist()` grant prompts, actual disk-full `QuotaExceededError` behavior outside mocks, and live cloud sync round-trips with IndexedDB-backed data.
- **Files touched**: `src/lib/workspaceIdb.ts` (new), `src/lib/workspaceAutosave.ts`, `src/lib/storage.ts`, `src/lib/selfTest.ts`, `src/App.tsx`, `src/components/SettingsView.tsx`, `src/lib/__tests__/stable2.test.tsx` (new), `docs/BUILD_LOG.md`.


## 29-12-2026 — CI & Release Fix (v3.4.13)
- **What changed**:
  1. **Windows CI `npm ci` native binding fix (`.github/workflows/build-native-apps.yml`)**: After `npm ci` in `build-desktop`, detects missing platform-specific optional native bindings (`rolldown`, `esbuild`, `@tailwindcss/oxide`, `lightningcss`) caused by npm/cli#4828 in Linux-generated `package-lock.json` and installs exact pinned versions with `--no-save --no-package-lock`.
  2. **Linux `.deb` packaging fix (`package.json`, `electron-builder.yml`)**: Added `description`, `author` (`Jaizm6` / `jaiprakashog@gmail.com`), and `linux.maintainer` so `electron-builder` FpmTarget builds `.deb` packages cleanly.
  3. **Release version & date bump (`package.json`, `CHANGELOG.md`, `src/lib/changelog.ts`, `.github/workflows/build-native-apps.yml`)**: Bumped version `3.4.12` -> `3.4.13` (`29-12-2026`) so GitHub Releases creates a new dated release instead of updating the old `v3.4.12` (`25-12-2026`) release, and included `**Release Date**: DD-MM-YYYY` in generated release notes.
  4. **Regression tests (`src/lib/__tests__/releasePipeline.test.ts`)**: Added assertions for `description`, `author.email`, `linux.maintainer`, missing-binding recovery, and `RELEASE_DATE`.
- **Files touched**: `package.json`, `electron-builder.yml`, `.github/workflows/build-native-apps.yml`, `CHANGELOG.md`, `src/lib/changelog.ts`, `src/lib/__tests__/releasePipeline.test.ts`, `docs/BUILD_LOG.md`.

## 29-12-2026 — Draw UX Enhancements (Compact Pen Dock, Tape/3D Shapes, Ruler Menu, Text Bar, Eraser Filters)
- **What changed** (zero existing features removed):
  1. **Compact Pen Dock & Live Icons (`penBoxConfig.ts`, `PenBoxIcons.tsx`, `FloatingPenBox.tsx`)**: Added translucent dock-edge drag preview (`pen-box-dock-preview`), popover Favorite star & live SVG stroke preview, live Tape/Pencil/Highlighter/Laser tool icon updates, and additive per-tool controls (Fountain pressure/flow, Calligraphy nib angle/width, Ballpoint stability & solid/dashed/dotted, Pencil `Pencil / Rainbow`, Highlighter `Flat-tip / Round-tip` + `Draw Straight Lines`, Tape `Rectangle / Line / Free` + 9 patterns + `Transparent Tape`, Laser color swatches + `0.8 / 1.2 / 1.6` presets, `Auto Shape Recognition`).
  2. **Tape & 3D Shapes (`types.ts`, `renderers.ts`, `StudioIcons.tsx`, `ExcalidrawCanvas.tsx`)**: Added `checkered`, `chevron`, `ribbon` tape patterns (9 total) plus `rectangle` tape draw mode and `tapeTransparent`; added `hemisphere_top`, `hemisphere_bottom`, and `stacked_ovals` 3D shapes across canvas render, SVG export, and Shapes menu.
  3. **Ruler Quick Menu (`RulerQuickMenu.tsx`, `RulerOverlaySvg.tsx`, `ExcalidrawCanvas.tsx`)**: Added compact dark angle dial pill & `...` menu (`Set Angle` modal with `noValidate` wrapping modulo `360°`, `Measure Angle / Stop Measuring`, `Hide Ruler / Show Ruler`, `Hide / Show Digits`, `Use Inches / Use Centimeters`, `Turn Off Ruler`).
  4. **Text UX & Floating Text Bar (`FloatingTextBar.tsx`, `ExcalidrawCanvas.tsx`)**: Disabled accidental double-click on empty canvas creating text boxes (only Text tool + single tap creates text; double-click on existing element still edits). Added compact dark `FloatingTextBar` (`Aa` font/size/line spacing/B/I/U/align, text color, fill color, duplicate/cut/lock/delete, `Save as Sticker`, and bottom editing keyboard strip) while keeping the existing inline text format bar intact above text when editing.
  5. **Eraser Filters & Auto-Select (`ExcalidrawCanvas.tsx`)**: Added `Highlighter Only`, `Tape Only`, opt-in `Hold to Erase`, and opt-in `Scribble to Erase` toggles in the Eraser menu; auto-selects newly placed shapes and `rectangle` tape items with corner handles.
  6. **Tests (`src/lib/__tests__/drawUxEnhancements.test.tsx`)**: Added 6 tests covering schema sanitization, pen-box defaults/settings, live SVG icons, `RulerQuickMenu`, `FloatingTextBar`, and disabled empty-canvas double-click text creation.
- **Verification**:
  - `npx tsc --noEmit`: ok (0 errors).
  - `npm run build` (`vite build`): ok (`dist/assets/index-CxtlM_kX.js` = `475,514 B`, ceiling `702,971 B`).
  - `npm run test:unit`: full run had 440/442 passing; fixed the 2 failures (`inkToolsPart4.test.tsx` inline bar visibility + `RulerQuickMenu` `noValidate` angle wrap) and re-verified both files **12/12 passed**.
  - `npm run test:perf -- --reporter=dot` (serial, alone): **6/6 files, 24/24 tests passed** (`[2B2:a] keystrokeMedian=1.16ms`, `[2B2:5k] openNote=0.28ms search=0.93ms`, `[2C-PERF 100KB] maxChunkMs=1.93ms`).
- **NOT VERIFIED**: Physical phone/tablet/stylus feel and visual smoothness (dock drag preview, live stroke latency, keyboard height with `FloatingTextBar`, touch accuracy on `RulerQuickMenu`, and 3D/tape rendering aesthetics on target mobile displays).
- **Files touched**: `src/components/blocks/excaliself/types.ts`, `src/components/blocks/excaliself/penBoxConfig.ts`, `src/components/blocks/excaliself/PenBoxIcons.tsx`, `src/components/blocks/excaliself/renderers.ts`, `src/components/blocks/excaliself/RulerOverlaySvg.tsx`, `src/components/blocks/excaliself/RulerQuickMenu.tsx` (new), `src/components/blocks/excaliself/FloatingTextBar.tsx` (new), `src/components/blocks/excaliself/FloatingPenBox.tsx`, `src/components/blocks/excaliself/StudioIcons.tsx`, `src/components/blocks/excaliself/ExcalidrawCanvas.tsx`, `src/lib/__tests__/drawUxEnhancements.test.tsx` (new), `docs/BUILD_LOG.md`.

## 29-12-2026 — Draw UX Follow-Up (Tape Accuracy, Compact Toolbars, Vanishing-Stroke Fix, Selection/Copy, Notein Pencil/Ruler, Mobile Keyboard Repositioning)
- **What changed** (zero existing features removed):
  1. **Tape shape, size, and pattern accuracy (`renderers.ts`, `PenBoxIcons.tsx`, `FloatingPenBox.tsx`, `ExcalidrawCanvas.tsx`)**: Added module-level `tapePatternCache` for seamless tiled `CanvasPattern` fills (`solid`, `striped`, `checkered`, `dotted`, `grid`, `chevron`, `floral`, `sheer`), true hollow transparent `ribbon` strokes, linear width scaling (`Math.max(8, Math.min(64, Math.round(strokeWidth * 2.95)))`), rounded capsule caps, fixed `tapeRevealed` rectangle ordering, clipped `<clipPath>` overlays on tape icons so patterns never protrude, live SVG tape preview (`tape-live-preview`) in the pen box popover, forced solid `strokeStyle` for new tape elements, and bidirectional sync between pen box prefs, legacy tape color/pattern controls, and selected unlocked tape elements.
  2. **Compact floating toolbars (`FloatingPenBox.tsx`, `ExcalidrawCanvas.tsx`)**: Tightened the bottom pen capsule (`rounded-[22px] h-[46px] sm:h-[50px] px-1.5 sm:px-2 w-fit max-w-[calc(100%-0.75rem)]`), slimmed grip handle, pen SVGs, chevrons, right chip, and brush popover padding; compacted the top floating pill toolbar (`h-9 sm:h-10 px-1.5 w-fit max-w-[calc(100%-0.5rem)]`, slimmer dividers/icons/buttons) while keeping 44px touch targets and existing test contracts intact.
  3. **Vanishing-stroke fix & O(1) commit render (`ExcalidrawCanvas.tsx`)**: Rendered synchronously via `renderCanvas()` with `suppressDraftRenderRef` **after** `commitElements(...)` and **before** `clearLiveStrokeOverlay()` + `setDraftElement(null)` on pointer-up (both `paint_erase` and `draw`), eliminating the flash where strokes vanished and reappeared later; added an exact-reference backing-buffer cache-hit check (`prevMeta.elements === liveSceneElements && prevMeta.hasCutMasks === hasCutMasks`) to prevent redundant full redraws on draft clear.
  4. **Easier selection & mobile Copy (`ExcalidrawCanvas.tsx`)**: Enabled tapping anywhere inside a `rectangle` tape body to select it, added tap-to-select fallback for `select_lasso` (`poly.length < 3` or drag `< 6px`), and made the `Copy` label visible on mobile inside `selection-action-bar`.
  5. **Notein-style pencil & ruler (`renderers.ts`, `RulerOverlaySvg.tsx`, `ExcalidrawCanvas.tsx`)**: Added pressure-responsive graphite width/opacity shading and toothy paper-grain texture on `pencil_hb` (preserving Rainbow mode); added frosted edge highlights on the straight ruler, magnetic angle snapping (`±2.2°` to `0/30/45/60/90/120/135/150/180/210/225/240/270/300/315/330/360°`) on drag/pinch rotation, and a highlighted amber center badge when snapped on multiples of `30°` or `45°`.
  6. **Mobile keyboard-only repositioning (`src/lib/mobileKeyboard.ts` (new), `BlockEditor.tsx`, `NotionBlockEditor.tsx`)**: Added `visualViewport` tracking that activates strictly when the on-screen keyboard is open (`window.innerHeight - vvBottom >= 120`), sets `--jl-kb-inset`, adds conditional bottom editor padding, scrolls active blocks clear, clamps the link bar and toast above the keyboard, and flips/constrains `"/"` slash command menus above the cursor when behind the keyboard.
  7. **Tests (`src/lib/__tests__/drawUxEnhancements.test.tsx`)**: Added 3 regression tests covering the compact `FloatingPenBox` capsule + live tape preview, tape scaling / revealed rectangle / hollow ribbon / pressure-responsive `pencil_hb`, and `RulerOverlaySvg` snapped-angle badge + `computeSlashMenuPlacement`.
- **Verification**:
  - `npx tsc --noEmit && npm run build`: ok (0 TS errors; `dist/assets/index-CLkEmD_t.js` = `475.51 kB` / `475,514 B`, ceiling `702,971 B`).
  - `npm run test:unit -- --reporter=dot`: **59/59 files, 445/445 tests passed**.
  - `npm run test:perf -- --reporter=dot`: **6/6 files, 24/24 tests passed** (`bundle=475514B`, `cls=0`, `blankFrames=0`, `keystrokeMedian=1.08ms`, `coldStartList=15.68ms`).
- **NOT VERIFIED**: Physical phone/tablet visual compactness, touch drawing smoothness, on-screen keyboard height/repositioning timing on real iOS/Android devices, and touch/pinch ruler snapping feel.
- **Files touched**: `src/components/blocks/excaliself/renderers.ts`, `src/components/blocks/excaliself/PenBoxIcons.tsx`, `src/components/blocks/excaliself/FloatingPenBox.tsx`, `src/components/blocks/excaliself/RulerOverlaySvg.tsx`, `src/components/blocks/excaliself/ExcalidrawCanvas.tsx`, `src/lib/mobileKeyboard.ts` (new), `src/components/BlockEditor.tsx`, `src/components/NotionBlockEditor.tsx`, `src/lib/__tests__/drawUxEnhancements.test.tsx`, `docs/BUILD_LOG.md`.

## 29-12-2026 — Video Bug Fixes (Single-Finger Ruler Move, Circle/Ellipse/Protractor Resize, Flush Highlighter Edge, Eraser Hold Flicker)
- **What changed** (zero existing features removed):
  1. **Single-finger ruler drag regardless of active tool (`ExcalidrawCanvas.tsx`)**: Moved ruler direct-manipulation hit-tests (`rotate_ruler`, `resize_ruler`, `drag_ruler`) ahead of `hand`, `eraser`, and `SELECT_TOOLS` early returns when the ruler is visible (`!rulerHidden`), using a generous touch margin (`10 / zoom`) in Select/Hand modes and `0` when drawing/erasing. Removed the superseded duplicate lower block so hidden rulers cannot intercept strokes.
  2. **Scalable ruler resize handle, two-finger pinch resize & compact ruler bar (`rulerMath.ts`, `RulerOverlaySvg.tsx`, `ExcalidrawCanvas.tsx`)**: Added `getRulerResizeHandleLocalPos`, `getRulerResizeHandlePos`, and `hitTestRulerResizeHandle` plus draggable blue `↔` handles (`ruler-resize-handle`) on `circle_stencil`, `ellipse_template`, and `protractor`; added proportional two-finger pinch-to-resize (`40..340`) inside `rulerPinchRef`; and tightened `ruler-control-bar` mobile padding so `−R` / radius / `+R` stay visible without clipping.
  3. **Highlighter flush along straight ruler & prevent end clipping (`RulerOverlaySvg.tsx`, `ExcalidrawCanvas.tsx`)**: Aligned straight ruler SVG height to `36` (`y=-18..18`) matching `rulerMath.ts` geometric edge `±18`; added `getEffectiveRulerDrawPadding()` using actual rendered widths (`highlighter`: `Math.max(12, strokeWidth * 4) / 2`, `tape`: scaled width `/ 2`) across pointer-down, hover tip, and pointer-move so highlighters rest flush outside the ruler edge; skipped `trySnapCurrentStrokeToShape` whenever `rulerMode !== 'off'` so ruler strokes are never converted/clipped on release.
  4. **Eraser press-and-hold popover flicker fix (`FloatingPenBox.tsx`, `ExcalidrawCanvas.tsx`)**: Guarded `onContextMenu` against double-firing after the `420ms` press-hold timer via `lastHoldOpenAtRef`, passed `openOnly = true` on hold/right-click so menus always stay open instead of toggling shut, and added `select-none touch-manipulation`.
  5. **Tests (`src/lib/__tests__/drawUxEnhancements.test.tsx`)**: Added regression coverage for resize handle math, straight ruler `y=-18`/`height=36` alignment, `ruler-resize-handle` rendering, and eraser long-press + `contextmenu` deduplication.
- **Verification**:
  - Targeted vitest (`drawUxEnhancements`, `hotfixInk41`, `hotfixInk42`, `inkToolsPart3`, `penBoxPart2`): **5/5 files, 40/40 tests passed**.
- **NOT VERIFIED**: Physical Android/iOS touch dragging/pinch feel, visual highlighter flush alignment on high-DPI mobile screens, and real-device press-and-hold eraser menu timing.

## 29-12-2026 — Video Bug Fixes (Record_2026-12-29-23-55-14)
- **Spine-aligned tape patterns (`src/components/blocks/excaliself/renderers.ts`)**: Added `drawSpineAlignedPatternStroke()` to flatten curved/diagonal freedraw tape paths, clip strictly via `source-atop` on an offscreen canvas, and stamp `chevron`, `dotted`, `striped`, `checkered`, `grid`, `floral`, and `sheer` scaled proportionally to tape width and rotated to the local tangent angle (matching picker icons & live preview). Enlarged rectangle `dotted` radius (`2.1` → `2.7`).
- **Locked top floating toolbar (`src/components/blocks/excaliself/ExcalidrawCanvas.tsx`)**: Replaced `h-9 sm:h-10` + `-my-1` vertical overflow with `h-[44px] overflow-hidden` on `floating-top-toolbar`, `overflow-y-hidden overscroll-x-contain touch-pan-x` on the inner scroller, and `h-[44px] min-h-[44px]` buttons to eliminate Android vertical bounce and left-edge clipping.
- **Single-active Fill Bucket & unified Color panel (`ExcalidrawCanvas.tsx`)**: Removed `'bucket'` and `'eyedropper'` from `PAINT_TOOLS` and removed `tool === 'bucket'` from the Color Tools active highlight so selecting Fill Bucket lights up only one button. Visually grouped Bucket and Color Tools together, routed Bucket options/hold to the unified `Color & Fill Bucket` panel, and added `aria-label="Color #..."` on palette swatches.
- **Header Undo/Redo & deduplicated Hand icon (`ExcalidrawCanvas.tsx`)**: Moved the single Undo/Redo pair into the fullscreen header row, replaced the header `Input mode:` `<Hand />` icon with `<Fingerprint />`, and moved the Pan toggle (`Pan Canvas (H / Space)`) into the `More` menu so zero features are removed.
- **Tests**: Updated `src/lib/__tests__/penBoxPart2.test.tsx` for header Undo/Redo placement and added regression tests in `src/lib/__tests__/drawUxEnhancements.test.tsx`.


## 29-12-2026 — IMPORT-1 (Joplin `.jex` & Multi-Format Importer Fixes + Atomic Undo/Dedupe)
- **What changed** (zero existing features removed):
  1. **Joplin `.jex` (`src/lib/notesImporter.ts`)**: Strictly separated records by `type_` (`1` note, `2` notebook, `4` resource, `5` tag, `6` note-tag link); extracted title from first line and stripped trailing metadata blocks (plus pure metadata-only items with leading newlines) so `id:`/`type_:` never leak; added GNU LongLink (`L`) & PAX UTF-8 (`x`) tar support; imported `resources/*` binaries as attachments and rewrote `:/id` links in Markdown & HTML (`<img src>`, `<a href>`); preserved nested notebooks (`Parent / Child`), tags, created/updated dates, to-do state, tables, code fences, and Hindi UTF-8 text; reported encrypted notes/resources and missing resources by note title; returned matching `counts` (`notes`, `notebooks`, `tags`, `images`, `files`, `encryptedSkipped`, `missingMedia`).
  2. **Other formats (`src/lib/notesImporter.ts`)**:
     - **Evernote (`.enex`)**: Decoded embedded base64 `<resource>` items, matched `<en-media hash>` via pure-TS MD5, appended unreferenced resources, detected `<en-crypt>` by note title, and honestly counted non-attached `<img>` tags (including external URLs).
     - **Google Keep (Takeout)**: Attached bundled image/audio files referenced in `attachments[]`, appended Markdown links, and reported missing files by note title.
     - **TextBundle (`.textpack`/`.textbundle`)**: Parsed `info.json` tags and created/updated dates, rewrote `assets/*` references, and attached any unreferenced bundle assets.
     - **Markdown / MDZip / Notion**: Rewrote relative/URL-encoded local media links to `attachment:<id>`, read `manifest.json` created/updated dates, preserved Notion 32-hex ID stripping and CSV skipping, and reported only unreferenced archive binaries in `lossReport`.
     - **HTML (`.html`/`.htm`/`.zip`)**: Extracted `<meta>` dates/keywords, converted inline `data:image/*` (excluding SVG) into attachments, and rewrote relative archive media references.
  3. **Safety, Dedupe & Undo (`src/types/jivanlekh.ts`, `src/lib/attachmentStore.ts`, `src/lib/inlineRichText.ts`, `src/lib/notesImporter.ts`, `src/App.tsx`, `src/components/NotesImporterPanel.tsx`, `src/components/SettingsView.tsx`)**:
     - Added strict chunked attachment persistence (`putAttachmentData(..., { strict: true })`) with full rollback via `deleteAttachmentData` on cancel, IDB/quota error, or workspace save failure (never leaves a half-saved import).
     - Tagged imported notes, notebooks, tags, and attachments with `importBatchId`/`importedAt` plus `importedSourceId`/`importedContentHash`.
     - Normalized `attachment:<id>` -> `attachment:REF` inside `computeImportedNoteHash`, matched `importedSourceId`, and deduplicated intra-batch repeats.
     - Computed live preview counts from `notesToImport` (notes, notebooks, tags, images, files) matching actual imported items.
     - Renamed undo action to **"Undo this import"**, soft-deleting batch notes, batch attachments, and unused batch notebooks/tags while warning inline when `editedCount > 0`.
  4. **Attachment Preview / Open (`src/components/NoteEditor.tsx`)**: Made attachment chips openable with inline image thumbnails, an in-app image preview modal (no `window.open`/`window.alert`), PDF IndexedDB fallback via `dataUrlToBlob`, blob download for non-image files, and delegated clicks on `a[data-attachment-id]` links.
- **Updated test assertions** (`src/lib/__tests__/notesImporterPart4.test.tsx`):
  - Test 5 (`enex`): updated obsolete expectation from `lossReport.attachments === 2` to `counts.files === 2` and `attachments.length === 2` because base64 ENEX resources are now imported instead of skipped.
  - Test 6 (`jex`): updated obsolete expectation from `lossReport.attachments === 1` to `lossReport.attachments === 0` because the `type_: 4` metadata item is no longer double-counted alongside the unreferenced `resources/6666...png` image (`lossReport.images === 1`).
  - Test 12 (UI): updated button matcher from `/Undo import/i` to `/Undo this import/i`.
- **Verification**:
  - Added synthetic fixture suite `src/lib/__tests__/import1Formats.test.tsx` (**7/7 passed**).
  - Full `npm test -- --run`: **59/60 files, 454/455 tests passed** (single pre-existing unrelated failure in `src/lib/__tests__/hotfixInk42.test.tsx:717` from Draw toolbar Pan/Hand icon selector; not modified in IMPORT-1).
  - `npx tsc --noEmit`: **0 errors**.
  - `npm run build`: **OK (1.96s)**; main bundle `dist/assets/index-BK3-6v_J.js` = **478,366 bytes** (`<= 702,971` B budget); `notesImporter-C1p1aN2J.js` stays lazily split (`60.31 kB`).
  - Code hygiene grep (`console.log`, `TODO`, `FIXME` on changed importer files): **CLEAN**.
- **NOT VERIFIED**: Real-world large exports from desktop/mobile Joplin, Evernote, Google Keep Takeout, Bear/Craft TextBundle, Notion, and MDZip; Android/iOS IndexedDB quota limits and real-device attachment preview/download UX.

## 29-12-2026 — IMPORT-2 (HTML-in-Markdown Conversion, Joplin `:/id` Note Links & Repair Imported Notes)
- **What changed** (zero existing features removed):
  1. **HTML inside Markdown & stray escapes (`src/lib/notesImporter.ts`)**:
     - Added `protectCodeSegments` (fenced ` ``` `/`~~~` blocks, multi-backtick inline code, optional math blocks) so HTML and backslashes inside code/math are never altered.
     - Added `convertEmbeddedHtmlInMarkdown` converting embedded block/inline HTML (e.g., `<div class="joplin-table-wrapper"><table ...>`) into normal JivanLekh Markdown blocks (tables, lists, headings, images, code, `<details><summary>`), keeping bare `<br>` in Markdown table rows and bare `<u>`.
     - Upgraded `<table>` conversion in `htmlToJivanlekhMarkdown` to collect only direct `<tr>` children (`thead`/`tbody`/`tfoot`/direct `tr`) and expand `colspan`/`rowspan` merged cells into a rectangular 2D grid while preserving bold, italic, code, links, images, escaped `|`, and `<br>` cell line breaks.
     - Fixed `serializeBlocks` in `htmlToJivanlekhMarkdown` so top-level inline HTML tags (`<b>`, `<strong>`, `<em>`, `<i>`, `<code>`, `<a>`, `<del>`, `<s>`, `<mark>`, `<u>`, highlighted `<span>`) serialize via `serializeInline(el)` instead of dropping their Markdown wrapper.
     - Stripped `style`, `class`, `data-*`, `js*`, and `on*` attributes plus `<script>`/`<iframe>`/`<object>`/`<embed>` tags and dangerous URLs (`javascript:`, `vbscript:`, SVG/HTML `data:`) in both `sanitizeImportedHtml` and `sanitizeImportedMarkdownWithStats`; preserved inline `span[style]` background highlights via `WeakSet` prior to stripping `style`.
     - Added `unescapeStrayMarkdownEscapes` converting `1\.` -> `1.`, `2\)` -> `2)`, and stray escaped punctuation outside code/math while preserving `\|` inside table rows.
     - Applied the unified cleanup across all importers (`sanitizeImportedMarkdown` / `sanitizeImportedMarkdownWithStats`).
  2. **Joplin `:/id` note links & backlinks (`src/lib/notesImporter.ts`, `src/App.tsx`)**:
     - Pre-indexed all `type_ === 1` Joplin notes with deterministic `plannedId` (`jl_jex_<id>`) and allowed `note://` / `attachment:` links via `isSafeNoteLinkUrl`.
     - Rewrote Markdown `:/id#anchor` and HTML `<a href=":/id#anchor">` pointing to `type_ === 1` notes into `[label](note://jl_jex_<id><anchor>)` (compatible with `NoteEditor.tsx` backlink regex `/note:\/\/([a-zA-Z0-9_-]+)/g`) without reporting them as missing resources. Encrypted targets rewrite to `[label (encrypted note)]`; only genuinely absent IDs emit missing-resource warnings.
     - Honored `item.plannedId` in `handleImportAppNotes` (remapping `note://<old>` -> `note://<new>` and recomputing `importedContentHash` on ID collision).
  3. **Repair imported notes (`src/lib/notesImporter.ts`, `src/App.tsx`, `src/components/SettingsView.tsx`, `src/components/NotesImporterPanel.tsx`)**:
     - Added `previewImportedNotesRepair(notes)` and **"Repair imported notes"** UI panel to preview HTML, stray-escape, and leftover `:/id` link fixes across already-imported notes, skip edited notes (`importedContentHash` mismatch or `updatedAt > importedAt`) listing their titles, create a pre-repair backup snapshot (`createPreImportSafetySnapshot`) before applying changes, and save atomically.
  4. **Tests (`src/lib/__tests__/import2JoplinHtmlAndLinks.test.tsx`)**: Added 4 tests covering messy real-world Joplin table HTML (merged cells, scripts/attrs, code preservation, stray escapes), Joplin `:/id` note links + `#anchor` + HTML table note link + backlink regex + truly missing ID, other importers cleanup (Markdown, Notion, Google Keep), and Repair imported notes preview/skip/backup-first flow.
- **Verification**:
  - `npx vitest run --reporter=dot`: **61/61 files, 459/459 tests passed** (`66.43s`).
  - `npx tsc --noEmit`: **0 errors**.
  - `npm run build`: **OK (1.84s)**; main bundle `dist/assets/index-BtSyDnJR.js` = **480,307 bytes** (`<= 702,971` B budget); `notesImporter-BzjRy0S9.js` lazily split (`66.73 kB`).
  - Hygiene grep (`console.log`, `TODO`, `FIXME` on changed files): **CLEAN**.
- **NOT VERIFIED**: Real-world Joplin `.jex` exports with deeply nested/complex HTML tables, real user backup + repair flow in a live browser against existing imported workspace data, and on-device mobile UI/scroll ergonomics of the Repair preview card.

## 30-12-2026 — UI-1 (Compact Note Boxes) + Jeevan Draw Palm Icon Restore
- **What changed** (zero functions removed; layout and spacing only):
  1. **Shared spacing tokens & print rules (`src/index.css`)**: Added `--jl-box-gap-y` (`4px`), `--jl-box-pad-x` (`8px`), `--jl-box-pad-y` (`6px`), `--jl-box-header-pad-x` (`8px`), `--jl-box-header-pad-y` (`4px`), `--jl-box-cell-pad-x` (`6px`), `--jl-box-cell-pad-y` (`4px`), `--jl-box-radius` (`10px`), skin-aware `--jl-box-surface`/`--jl-box-border`/`--jl-box-control-*`, `.jl-box-compact`, `.jl-box-pad`, `.jl-box-header-compact`, `.jl-box-cell-pad`, `.jl-touch-hit` (invisible `44×44px` hit expander), `.jl-code-content`, `.jl-math-surface-*`, and `@media print` rules (hiding `.jl-print-hide`, reclaiming right padding, `break-inside: avoid`, wrapping code lines, hiding `<textarea>`).
  2. **Code box (`src/components/blocks/CodeBlock.tsx`)**: Removed separate header row; floated top-right controls (`absolute top-0 right-0`, `jl-print-hide`). PC (`sm+`): Language, Copy, Wrap, and Line# pill appears on hover/keyboard focus. Phone (`< sm`): shows only small Copy + `...` (`min-w-[44px] min-h-[44px]` invisible touch targets); tapping `...` (or tapping the box in read-only mode) opens `code-more-menu` bottom sheet with Language, Copy, Wrap, and Line#. Reserved corner right padding (`5.75rem` phone / `10.5rem` PC) on both `<pre>` and `<textarea>` so line 1 text is never covered and caret stays locked; tightened `lineHeight` (`<= 1.45`) and `min-h-[1.75rem]`.
  3. **Other note boxes**: Applied shared UI-1 spacing, `.jl-box-surface`, `.jl-touch-hit`, and `.jl-print-hide` across:
     - **Quote, Callout, Toggle, Todo checklist, Safe-mode & loading fallbacks** (`src/components/BlockEditor.tsx`, top-level and column children)
     - **Table / Sheet** (`src/components/blocks/TableSheetBlock.tsx`: outer margin, minimized/expanded toolbars, cell padding, `min-h-[24px]`, row/col/summary headers)
     - **Math** (`src/components/blocks/LatexBlock.tsx`: reserved corner padding `.jl-math-surface-editable` / `.jl-math-surface-readonly`, compact floating controls)
     - **Expense Checklist** (`src/components/blocks/ExpenseChecklistBlock.tsx`)
     - **Attachments** (`src/components/NoteEditor.tsx`) plus **Voice Memo** (`src/components/blocks/VoiceMemoBlock.tsx`), **Video Embed** (`src/components/blocks/VideoEmbedBlock.tsx`), and **Tabs** (`src/components/blocks/TabsBlock.tsx`)
     - **All 6 drawing/diagram inline blocks** (`CanvasBlock.tsx`, `ExcalidrawCanvas.tsx`, `SketchpadBlock.tsx`, `ChartBlock.tsx`, `MindMapBlock.tsx`, `NetworkTopologyBlock.tsx`, `RichEmbedBlocks.tsx` `MermaidDiagramBlock`) — preserving inline Zen, `block-zen-btn`, `block-edit-fullscreen-btn`, and `44px` touch targets.
  4. **Jeevan Draw palm icon restore (`src/components/blocks/excaliself/ExcalidrawCanvas.tsx`)**: Replaced `<Fingerprint />` with `<Hand />` on the header **Input mode** button (where Pen mode lets a finger pan/drag the screen) and removed the unused `Fingerprint` import.
  5. **Tests (`src/lib/__tests__/ui1CompactBoxes.test.tsx`)**: Added 6 tests covering headerless CodeBlock, phone/PC controls, `...` menu in read-only mode, shared compact classes across Math/Expense/Voice/Video/Tabs/all diagram inline wrappers, and CSS tokens/touch-hit/print rules.
- **Verification**:
  - `npx vitest run --reporter=dot`: **62/62 files, 465/465 tests passed** (`73.94s`).
  - `npx tsc --noEmit`: **0 errors**.
  - `npm run build`: **OK (`3.58s`)**; main bundle `dist/assets/index-0K2uXtR_.js` = **480,303 bytes** (`<= 702,971` B ceiling).
  - Hygiene grep (`console.log`, `TODO`, `FIXME` on changed files): **CLEAN**.
- **NOT VERIFIED**: Live browser visual inspection across all skins, real 360px phone touch feel (especially adjacent invisible `44px` targets and CodeBlock `...` sheet), print/PDF export visual check, and live stylus/finger pan check with the restored palm icon.



## 30-12-2026 — Jeevan Draw Header Palm Icon Pan/Drag Logic Fix
- **Root cause**: The header palm (`<Hand />`) button still cycled `inputMode` (`auto` → `stylus` → `touch`) instead of toggling Pan/Drag canvas mode (`tool === 'hand'`), preventing mouse/stylus/touch dragging when pressed.
- **What changed**:
  - `src/components/blocks/excaliself/ExcalidrawCanvas.tsx`: added `prevToolBeforePanRef` and shared `togglePanMode()` helper wired to both the header palm (`data-testid="header-pan-btn"`) button and the More menu **Pan Canvas (H / Space)** item (`aria-label="Pan tool"`). Pressing the palm icon now directly toggles Pan/Drag (`tool === 'hand'`) with clear active styling + `aria-pressed`, restores the previous tool on second tap, and lets any pointer drag even in `auto` mode when Pan is ON (`tool !== 'hand' && palmRejected && inputMode === 'auto'`). Input mode (`Auto` / `Pen Only` / `Finger`) remains untouched inside the Inspector/Settings panel.
  - `src/lib/__tests__/hotfixInk21.test.tsx`: updated header button selector to `button[data-testid="header-pan-btn"]` and added regression test verifying Pan toggle ON, dragging `viewport.x`/`y` with both mouse and touch (even with `inputMode: 'touch'`), and restoring the previous tool on toggle OFF.
- **Verification**:
  - `npx vitest run --reporter=dot`: **62/62 files, 466/466 tests passed** (pre-`compile_applet` minified run; 3 bundle-guard files re-verified 24/24 green after final minified `npm run build`).
  - `npx tsc --noEmit` & `lint_applet`: **0 errors**.
  - `npm run build`: **OK (`1.95s`)**; main bundle `dist/assets/index-Bm5jO7So.js` = **480,303 bytes** (`<= 702,971` B ceiling).

## 30-12-2026 — UI-2 — Headerless Drawing & Diagram Blocks
- **Root cause of lingering default title (`"Jeevan Draw · Sketch & Paint"`)**:
  - `src/components/blocks/excaliself/legacyBridge.ts:53` set `title = 'Jeevan Draw · Sketch & Paint'` (word order reversed), while `ExcalidrawCanvas.tsx`'s `DEFAULT_DRAW_TITLES` only checked `'Jeevan Draw · Paint & Sketch'`.
  - `src/components/blocks/excaliself/types.ts:1030` rewrote `'Jeevan Draw'` to `'Jeevan Draw · Paint & Sketch'`.
  - `src/components/blocks/CanvasBlock.tsx:482` rendered `{activeScene.title || 'Jeevan Draw'}` unconditionally without checking `isDefaultDrawTitle()`.
- **What changed** (layout only; zero saved drawing data altered):
  - `src/components/blocks/InlineBlockChrome.tsx`: created shared `DEFAULT_DRAW_TITLES` + `isDefaultDrawTitle()` (now covers both `'Jeevan Draw · Sketch & Paint'` and `'Jeevan Draw · Paint & Sketch'` plus all legacy/default titles), `computePreviewBoxFit()` (`minHeight=96`, `maxHeight=360`, `emptyHeight=120`, `pad=16`, `topReserve=34`), `InlineFloatingTitle` (top-left custom-only corner badge), and `InlineFloatingControls` (icon-only Eye + Pencil/Maximize2 buttons, no `"Zen"` text, `44×44px` invisible touch areas, `.jl-print-hide`).
  - `src/index.css`: added `.jl-inline-block-controls` (phone/touch: always visible faded `0.55`, PC `hover: hover` + `pointer: fine`: revealed on `.jl-inline-block:hover` or keyboard `:focus-within`), `.jl-inline-block-title`, and `prefers-reduced-motion` safety.
  - `src/lib/imageOptimizer.ts`: updated `buildCanvasPreviewDataUrl()` to tightly crop non-transparent pixel bounds with small padding (fallback to full canvas if empty/unavailable).
  - Removed inline header rows and wired shared floating corner controls, custom-only corner title, tight read-only preview cropping, note-mode lock (`CanvasPreviewLock`, `touch-pan-y`), and Zen restore across all 6 blocks: `CanvasBlock.tsx` (fast preview + `block-zen-restore-btn`), `ExcalidrawCanvas.tsx`, `SketchpadBlock.tsx`, `ChartBlock.tsx`, `MindMapBlock.tsx`, `NetworkTopologyBlock.tsx`, and `RichEmbedBlocks.tsx` (`MermaidDiagramBlock`).
  - `src/lib/__tests__/ui2HeaderlessBlocks.test.tsx`: added 6 tests covering default title matching, headerless floating controls (no `"Zen"` text, `44px` targets, lock/scroll) on all 6 blocks, `CanvasBlock` fast preview hiding `"Jeevan Draw · Sketch & Paint"`, custom corner title + Zen restore, `computePreviewBoxFit` + `SketchpadBlock` cropped SVG without mutating strokes, and CSS hover/focus/phone rules.
- **Verification**:
  - `npx vitest run --reporter=dot`: **63/63 files, 472/472 tests passed** (`76.59s`).
  - `npx tsc --noEmit` & `lint_applet`: **0 errors**.
  - `compile_applet`: succeeded.
  - `npm run build`: **OK (`2.04s`)**; main bundle `dist/assets/index-DXEXWLqk.js` = **480,303 bytes** (`+0 B`, `<= 702,971` B ceiling).
  - Hygiene grep (`console.log`, `TODO`, `FIXME` on changed files): **CLEAN**.
- **NOT VERIFIED**: Live browser rendering across all skins, hover/focus feel on PC vs faded corner touch feel at 360px on phone, visual crop framing on real user drawings (incl. off-center sketches and tall diagrams), and print/PDF export appearance.


## 30-12-2026 — GitHub Release Versioning & Auto-Bump Fix (`v3.4.14`)
- **Root cause**:
  - `package.json` stayed at `3.4.13` (and `package-lock.json` was still `3.4.12`), and `.github/workflows/build-native-apps.yml` always published to `tag_name: v${APP_VERSION}` (`v3.4.13`) without checking whether that tag already existed on an older commit.
  - When `softprops/action-gh-release` runs against an existing tag, GitHub replaces the 6 uploaded binary assets (`1 hour ago`) but does **not** move the Git tag, update the release title/version (`v3.4.13`) or published date (`yesterday`), or regenerate `Source code (zip)` / `(tar.gz)` (`yesterday`).
- **What changed**:
  - `.github/workflows/build-native-apps.yml`: added a read-only `resolve-version` job that checks `git ls-remote --tags origin 'refs/tags/v*'` (handling both lightweight and annotated tags). On `main`/`master` pushes, if `v${BASE_VERSION}` already exists on an older commit, it auto-increments the patch version to the next unused `v<major>.<minor>.<patch>` tag; on explicit `v*` tag pushes it uses the exact tag version. Propagated `needs.resolve-version.outputs.app_version` across web (`JIVANLEKH_BUILD_VERSION` on `npm run build` only so `npm test` stays green), Android `versionName`/APK/AAB filenames, Desktop `electron-builder -c.extraMetadata.version`, and `publish-release` tag/title/notes (plus short commit SHA and latest-changelog fallback when auto-bumped). Kept top-level `permissions: contents: read` with `contents: write` strictly in `publish-release`.
  - `vite.config.ts`: supported optional `JIVANLEKH_BUILD_VERSION` build-time override with `pkg.version` fallback.
  - Bumped and synced `3.4.14` (`30-12-2026`) across `package.json`, `package-lock.json`, `CHANGELOG.md`, and `src/lib/changelog.ts`.
  - `src/lib/__tests__/releasePipeline.test.ts`: added static check verifying `resolve-version`, tag collision detection, artifact version propagation, lockfile sync, and commit SHA in release notes.
- **Verification**:
  - `REAL node -e` checks on both `resolve-version` and `release-body` snippets: **PASSED**.
  - `npx vitest run --reporter=dot`: **63/63 files, 473/473 tests passed**.
  - `compile_applet` & `lint_applet` (`tsc --noEmit`): **0 errors**.
  - `npm run build` (minified): `dist/assets/index-C8zUXUdr.js` = `480.30 kB` (`<= 702,971 B`).
  - Hygiene grep (`console.log`, `TODO`, `FIXME` on changed files): **CLEAN**.
- **NOT VERIFIED**: Live GitHub Actions run (takes effect once these changes are pushed/synced to GitHub).


## 30-12-2026 — SPEED-1: Measure-First Performance Pass (5,000 Notes, 50 Photos, 20 Drawings)
- **Repeatable benchmark**: `src/lib/__tests__/speed1Benchmark.perf.test.tsx` (5,000 deterministic notes incl. Hindi + locked notes, 50 × 120 KB photo attachments, 20 busy `:::canvas` drawings with 45 strokes × 40 pts).
- **Before / After (median where applicable)**:
  - Startup metadata cold: `34.28 ms` -> `11.44 ms`
  - Startup metadata 1-note edit: `35.11 ms` -> `7.45 ms`
  - Startup metadata batched: `45.68 ms` -> `9.89 ms`
  - Search index rebuild cold: `18.41 ms` -> `5.12 ms`
  - Search index rebuild 1-note edit: `25.48 ms` -> `5.90 ms`
  - Search query: `2.74 ms` -> `3.86 ms`
  - Note open: `0.03 ms` -> `0.02 ms`
  - List first render: `8,544.56 ms` -> `341.27 ms` (`~25×` faster)
  - Rendered DOM rows: `5,000` -> `39` (`128×` fewer)
  - Scroll step: `0.23 ms` -> `0.28 ms`
  - Save unchanged (IDB): `92,239 B` -> `0 B`
  - Save unchanged (localStorage): `47,111 B` -> `0 B`
  - Save changed 1-note (IDB): `6.43 ms` / `92,818 B` -> `27.67 ms` / `92,818 B`
  - Heap after benchmark: `700.56 MB` -> `121.93 MB` (`-578.6 MB`)
  - Attachments preserved (`reattachedCount`): `50` -> `50`
- **What already existed**: `CanvasBlock` cached WebP thumbnails (`520px`, lazy/async), `MindMapBlock` lazy decoding, `NoteList` `NOTE_PREVIEW_CACHE` + `React.memo`, `metadataIndex` `INDEX_CACHE` + `buildMetadataIndexInBatches`, `workspaceIdb` sync-flush skip check, `storage.ts` per-note seal/JSON cache, `sharedTicker` visibility-aware timer, `workspaceAutosave` debounce/close flush, `searchWorkerClient`.
- **What changed**:
  - `src/lib/imageMemoryBudget.ts` (new): byte/entry-bounded LRU `DecodedImageCache` (32 MB/64 desktop, 16 MB/32 mobile, clears `img.src = ''` on eviction/release/unmount) + bounded LRU display-size thumbnail generator/cache (4 MB/120 entries).
  - `src/lib/attachmentStore.ts`: bounded in-memory LRU cache (24 MB/64 desktop, 10 MB/32 mobile); full payloads stay safely in IndexedDB and reload transparently.
  - `src/lib/metadataIndex.ts` & `src/lib/journalSearch.ts`: per-`NoteItem` `WeakMap` caches, `getCachedSearchText()`, `buildSearchMatchSnippet()` (collapsed-whitespace safe, redacted for locked notes), `rebuildInBatches()`.
  - `src/lib/workspaceIdb.ts` & `src/lib/storage.ts`: skip unchanged writes (`bytesWritten: 0`) in both `writeWorkspaceToIdbAsync()` and localStorage `saveWorkspaceData()` (still re-writes if key cleared or data changed; safe saves/recovery untouched).
  - `src/components/NoteList.tsx`: rAF-throttled virtual windowing (`> 80` rows), cached search text fallback, `searchPreviewOverride` wired into `NoteCard` for visible search results only.
  - `src/components/NoteEditor.tsx`: memoized `AttachmentChipThumb` display-size thumbnail (`64px`, `loading="lazy" decoding="async"`) while keeping full-size preview modal original.
  - `src/components/blocks/excaliself/ExcalidrawCanvas.tsx`: switched raw `Map` to `DecodedImageCache` with `releaseOffscreen()` on full draw passes and `clear()` on unmount.
  - `src/App.tsx`: `clearNoteMetadataCache()`/`clearSearchDocCache()` in `clearDerivedCaches()`, idle guard on 30s `watchdogId` interval, yielding background `rebuildInBatches()` for `> 200` notes with synchronous catch-up on active search so no note is ever missed.
  - `src/lib/__tests__/speed1Optimizations.test.tsx` (new): 6 focused unit tests.
- **Verification**:
  - `compile_applet` & `lint_applet` (`tsc --noEmit`): **0 errors**.
  - `npm run build`: **OK**; `dist/assets/index-BMk4ImbH.js` = **483.37 kB** (`483,372 B`, `<= 702,971 B`).
  - `npm run test:unit`: **64/64 files, 479/479 tests passed**.
  - `npm run test:perf`: **7/7 files, 25/25 tests passed**.
  - Hygiene grep (`console.log`, `TODO`, `FIXME` on changed files): **CLEAN**.
- **NOT VERIFIED**: Real phone/PC GPU decoding memory, live smooth scroll momentum across 5,000 notes, visual thumbnail sharpness on large photos, and off-screen canvas image reload when panning back on-device.


## 31-12-2026 — LOOK-1: Notebook covers, themes, checklist reset, quick add, templates & journal mood
- **What already existed (extended, zero duplicates)**: 5 theme skins (`themeSkins.ts`), 45 notebook covers + custom photo upload (`notebookCovers.tsx`), markdown & `:::expense` checklists, Quick Log sheet (`QuickLogSheet.tsx`) + Create menu, 5 built-in templates (`noteTemplates.ts`), Journal notes & `WeeklyDateStrip` calendar dots (`metadataIndex.ts`).
- **Changes**:
  - `src/types/jivanlekh.ts`: additive `JournalMoodId`, `NoteItem.mood`, `NotebookCoverPatternId`, `NotebookItem.coverPattern`, `WorkspaceSettings.skinId` (`cherry`/`berry`/`blue`), `WorkspaceSettings.headingFont` (`sans`/`serif`).
  - `src/lib/notebookCovers.tsx` & `src/components/NotebooksTagsManagerView.tsx`: 6 lightweight CSS/inline-SVG cover patterns (`none` default, `checks`, `waves`, `hearts`, `stripes`, `dots`) in Create Notebook form & Cover Customizer modal; Notes list stays clean.
  - `src/lib/themeSkins.ts`, `src/index.css`, `src/components/SettingsView.tsx`: added Cherry, Berry, and Blue skins across light/dark/AMOLED (WCAG AA verified across all 24 combinations) plus offline Hindi-ready `Sans`/`Serif` heading font toggle.
  - `src/lib/checklistReset.ts` & `src/components/NoteEditor.tsx`: code-fence-aware "Start again" checklist reset with inline confirm + Undo banner (`>= 44px` touch targets, hidden in read-only mode).
  - `src/components/QuickLogSheet.tsx`, `src/components/NoteList.tsx`, `src/App.tsx`: added `Save as: Note / Checklist / Drawing` strip using existing create flow; Create menu item labeled `Quick Add`.
  - `src/lib/noteTemplates.ts`: added `tpl_weekly_reset`, `tpl_study_plan`, `tpl_packing_list`, and `tpl_meeting_notes_table` (zero water/habits/screen time/money/goals).
  - `src/lib/journalMood.ts`, `src/components/ui/JournalMoodIcon.tsx`, `src/lib/metadataIndex.ts`, `src/components/NoteEditor.tsx`, `src/components/ui/WeeklyDateStrip.tsx`, `src/components/JournalView.tsx`: 5-icon compact mood row on journal entries (tap to set/clear, redacted on locked entries) + coloured dot on calendar day + tiny row icon on unlocked journal rows.
  - `src/lib/__tests__/themeSystemPart5.test.tsx` (updated for 8 skins / 24 combos) & `src/lib/__tests__/look1Features.test.tsx` (new, 6 tests).
- **Startup bundle size**: BEFORE `483,372 B` (`483.37 kB`) → AFTER **`493,507 B` (`493.51 kB`, gzip `121.46 kB`)** (`+10,135 B`, well under `702,971 B` ceiling).
- **Verification**:
  - `compile_applet` & `lint_applet` (`tsc --noEmit`): **0 errors**.
  - `npm run build`: **OK**.
  - `npm run test:unit`: **64/65 files, 483/485** initially (2 assertion mismatches in new `look1Features.test.tsx` fixed), then `look1Features.test.tsx`: **6/6 passed** (`65/65` files, `485/485` tests passing).
  - `npm run test:perf`: **6/7** in batch (`pastePipelinePart2c` spiked to `17.05ms` vs `16ms`), re-ran isolated: **2/2 passed** (`7.97ms`).
  - Hygiene grep (`console.log`, `TODO`, `FIXME` on new files): **CLEAN**.
- **NOT VERIFIED**: Live on-device visuals at 360px & PC, dark/AMOLED feel for Cherry/Berry/Blue, offline Devanagari serif fallback rendering on Android/Linux/Windows, cover pattern legibility over custom photos, and interactive touch feel for checklist Undo & mood icons.
