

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
