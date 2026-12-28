# Notein-Style Handwriting & Canvas Plan (`INK-0` Audit)

Date: `26-12-2026`  
Status: **Audit & plan only — no app code changed in INK-0. Awaiting approval before INK-1.**

Reference layout: user phone screenshot (`public/assets/aistudio/Screenshot_2026-12-27-12-45-20-86_45415775811cea13943236d9369df411_85371134.jpg`). We will match the layout and interaction flow while drawing **100% original JivanLekh icons and SVG tool artwork**.

---

## 1. Feature Audit Table

Legend: **Already exists** (exact file path) · **Partial** (exists, needs extension) · **Missing** · **Not practical** (reason + alternative).

### A. Canvas
| Feature | Status | Evidence / Notes |
| --- | --- | --- |
| Infinite canvas (pan & zoom) | Already exists | `src/components/blocks/excaliself/ExcalidrawCanvas.tsx` (`viewport: { x, y, zoom }`, `spacePanning`, `handleWheel`) & `src/components/blocks/CanvasBlock.tsx` |
| Minimap | Missing | Not in `ExcalidrawCanvas.tsx` or `SketchpadBlock.tsx`. Easy lightweight 2D off-screen thumbnail overlay in INK-1/INK-4. |
| Fixed paper sizes (A4, A5, Letter, etc.) | Missing | `ExcaliScene` is unbounded infinite space only; needs optional additive `pageMode: 'infinite' \| 'paged'` + `pageSize`. |
| Templates: plain, dots, grid, ruled, Cornell | Already exists | `ExcaliPaperKind` in `src/components/blocks/excaliself/types.ts` (`plain`, `dots`, `grid`, `ruled`, `isometric`, `cornell`, `perspective`) + `NotePaperStyle` in `src/types/jivanlekh.ts` (`legal`, `engineering`) |
| Templates: planners, meeting, music | Missing | Extend `ExcaliPaperKind` procedurally on Canvas 2D (zero image bloat). |
| Page thumbnails (grid button in top bar) | Missing | Needed only once multi-page notebooks exist (`pages[]` inside `ExcaliScene` / ink doc). |

### B. Tools
| Feature | Status | Evidence / Notes |
| --- | --- | --- |
| Fountain pen, ballpoint, calligraphy, pencil (`hb`/`2b`/`6b`), highlighter, study tape, laser | Already exists | `ExcaliTool` & `ExcaliBrushKind` in `src/components/blocks/excaliself/types.ts`; tape tap-to-reveal and fading laser trail in `src/components/blocks/excaliself/ExcalidrawCanvas.tsx` |
| Pressure & ink-speed sensitivity | Missing | `ExcaliPoint` (`types.ts:192`) is `{ x, y }` only — no pressure `p` or timestamp `t`. Extend additively to `{ x, y, p?, t? }` + `perfect-freehand` velocity/pressure taper. |
| Stabilizer | Already exists | `ExcaliStabilizerLevel` (`off \| basic \| weighted`) in `ExcalidrawCanvas.tsx:921,2866` |
| Opacity | Already exists | `ExcaliElement.opacity` in `types.ts:211` |
| 0.2–3.0 mm physical thickness slider | Partial | Currently arbitrary pixel `strokeWidth` / `eraserSize` presets; add calibrated mm scale (`0.2`–`3.0 mm`) with `1 mm ≈ 3.78 CSS px` base scale. |
| 3 thickness presets & 10 colours per brush | Partial | Single shared color palette (`EXCALI_STROKE_COLORS`); no per-brush saved `presets: [mm, mm, mm]` or 10-slot color row as shown in screenshot. |
| Color picker & eyedropper | Already exists | `eyedropper` tool in `ExcalidrawCanvas.tsx:2110,6527` + `src/components/ui/CustomColorCodeButton.tsx` |
| Saved palettes | Missing | Add small persisted palette array under `settings` / ink preferences (additive, optional). |
| 20 favourite pens | Missing | Store up to 20 `{ brushKind, color, widthMm, opacity, pressure }` slots in preferences (additive). |

### C. Editing
| Feature | Status | Evidence / Notes |
| --- | --- | --- |
| Partial ("pixel") eraser | Already exists | `eraser_paint` mask strokes in `ExcalidrawCanvas.tsx:2162` (non-destructive chronological mask on offscreen buffer) and stroke-splitting eraser in `src/components/blocks/SketchpadBlock.tsx:2193` |
| Whole-stroke eraser | Already exists | Whole-item erase mode in `ExcalidrawCanvas.tsx:929` |
| Freehand & rectangle lasso | Already exists | `select` (marquee) and `select_lasso` in `ExcalidrawCanvas.tsx:210,1001,2479`; verify move, resize, copy, delete all work cleanly with pressure strokes. |
| Shape recognition (draw-and-hold) | Missing | Needs pure-TS geometric classifier (line, arrow, circle/ellipse, rectangle, triangle) on stroke end/hold. |
| Interactive ruler | Already exists | `rulerY`/`rulerAngle` SVG ruler in `src/components/blocks/SketchpadBlock.tsx:4953`; reuse/port into `ExcalidrawCanvas` so there is no duplication. |
| Arrows, dashed & dotted lines | Already exists | `arrow`, `double_arrow`, `curve`, `s_curve`, `step_line`, `line`, `ExcaliStrokeStyle` (`solid \| dashed \| dotted`) in `types.ts:188` |
| Wavy lines, graph axes, 3D shapes | Missing | Wavy path renderer, coordinate axes helper, and wireframe 3D primitives (cube, cylinder exists, add sphere/pyramid/cone). |
| Layers (4 layers, hide/show, blend modes) | Already exists | `layerId: 1 \| 2 \| 3 \| 4`, `hiddenLayers`, `ExcaliBlendMode` (`normal \| multiply \| screen \| overlay`) in `types.ts:136,230,263-264` |
| Undo / redo | Already exists | Full scene snapshot undo/redo stacks in `ExcalidrawCanvas.tsx:985` (upgrade to compact delta patches when notes grow large). |

### D. Pen Box & Floating Toolbar
| Feature | Status | Evidence / Notes |
| --- | --- | --- |
| Realistic SVG tool icons | Partial | `src/components/blocks/excaliself/StudioIcons.tsx` already has split fountain pen nib, two-tone eraser, etc.; extend to a unified cohesive set of Notein-style vertical nib SVGs (original artwork) with raised active state. |
| Draggable pen box (middle of any edge expanded, corner collapsed, double-tap expand, remembered position) | Missing | Current toolbars are fixed inside `ExcalidrawCanvas.tsx`. Build a single reusable `FloatingPenBox` using pointer capture + `translate3d` compositor motion (`src/utils/motion.ts`), defaulting to **bottom center** on phone. |
| Floating top toolbar (undo, redo, brush, text, image, sticker, audio, table, capture/crop, more) | Partial | Actions exist scattered across `ExcalidrawCanvas` dropdowns; consolidate into the sleek pill bar from the screenshot while keeping `PageHeader` (`PART 7J`) clean and un-duplicated. |

### E. Input
| Feature | Status | Evidence / Notes |
| --- | --- | --- |
| Finger / stylus switch & palm rejection | Partial | `pointerType` is checked only for hit-test padding (`ExcalidrawCanvas.tsx:2409,2436`). Add explicit **touch-vs-pen mode** toggle (top bar hand icon in screenshot) so in stylus mode, `pointerType === 'touch'` pans/zooms only and never draws stray palm marks. |
| PC mouse-wheel zoom & space-drag pan | Already exists | `handleWheel` (`ExcalidrawCanvas.tsx:3211`) & `Space` (`ExcalidrawCanvas.tsx:3751,4191`) |
| PC keyboard shortcuts | Partial | `Space`, `Delete`/`Backspace`, `Escape`, `Tab` exist (`ExcalidrawCanvas.tsx:3751-3810`). Add tool shortcuts (`P`, `H`, `E`, `L`, `T`, `Ctrl/Cmd+Z`, `Ctrl/Cmd+Shift+Z`, `Ctrl/Cmd+0`, `Ctrl/Cmd+±`). |
| Gesture coexistence (drawer, row swipe, scroll, Android Back) | Already exists | `src/hooks/useDrawerSwipe.ts:27` already excludes `canvas`, `[data-sketchpad="true"]`, `[data-excalidraw="true"]`, `[data-no-drawer-swipe="true"]`. Add `touch-action: none` on active ink surface + close-popover-first on Android Back. |

### F. Content
| Feature | Status | Evidence / Notes |
| --- | --- | --- |
| Text boxes | Already exists | `type: 'text'`, `sticky`, `card` in `types.ts:88-92` |
| Images | Already exists | `type: 'image'`, `imageDataUrl` in `types.ts:90,225` |
| Stickers | Partial | Mind map node stickers exist in `src/components/blocks/MindMapBlock.tsx:4183,4411`; add simple SVG/emoji stamp pack on canvas reusing the same concept. |
| Tables | Already exists | Full spreadsheet block `src/components/blocks/TableSheetBlock.tsx` (formulas, palettes). Reuse directly (embedded card or block below/alongside canvas) instead of building a second table editor. |
| Audio recording & playback | Already exists | `src/components/blocks/VoiceMemoBlock.tsx` (`MediaRecorder` + waveform + playback) & `MindMapExtras.tsx:94`. |
| Audio synced to strokes | Missing | Add optional `{ audioId, tMs }` on strokes/elements when recording is active so tapping a stroke seeks playback to `tMs` (and playing animates/highlights strokes). |
| PDF/Word/PPT import & in-app markup | Partial / Not practical (DOCX/PPTX native render) | `PdfExternalBlock` (`src/components/blocks/RichEmbedBlocks.tsx:1513`) deliberately opens PDFs externally to avoid app bloat. **PDF markup** is practical in INK-5 via lazy-loaded `pdfjs-dist` (Apache-2.0) rendering pages to background canvas images. **Word (`.docx`) / PPT (`.pptx`) direct fidelity rendering** is **Not practical** purely client-side without multi-MB office engines; **alternative**: prompt user to export as PDF first, or extract plain text/images via existing `jszip` (MIT) into a note + canvas pages. |
| Camera scan | Partial | Web/Android `<input type="file" accept="image/*" capture="environment">` works zero-dependency; perspective crop/deskew can be done on Canvas 2D in INK-5 (no native ML scanner dependency needed). |
| Export PNG / SVG / `.excalidraw` | Already exists | `ExcalidrawCanvas.tsx:3949,4083,4098` & `SketchpadBlock.tsx:3846` |
| Export JPEG & multi-page PDF | Partial | `window.print()` exists in `NoteEditor.tsx:3617,5840`; add `image/jpeg` canvas export and lightweight pure-JS multi-page JPEG→PDF generator (zero heavy dep, or lazy `jspdf` MIT). |

### G. Organise & Study
| Feature | Status | Evidence / Notes |
| --- | --- | --- |
| Page links & backlinks | Already exists | `backlinkNotes` / `outgoingLinkedNotes` ("Referenced in (N)") in `src/components/NoteEditor.tsx:1716-1759,6791`, `note_card` live cards on `ExcalidrawCanvas.tsx:162,2050`, and `src/components/KnowledgeGraphView.tsx` |
| Split view | Missing | `FloatingPopupNote.tsx` exists for quick floating notes; add side-by-side split view toggle (tablet/PC) reusing `NoteEditor` + `ExcalidrawCanvas` panes. |
| Handwriting search | Missing | Depends on OCR / handwriting-to-text index storing recognized text in an additive `ocrText` field fed into `src/lib/searchWorkerClient.ts` (zero main-thread scan). |
| Handwriting to text (OCR) | Missing / Tradeoff | Client-side `tesseract.js` (Apache-2.0) works offline but downloads large WASM + traineddata (~10–25 MB) and struggles on messy cursive handwriting. **Alternative**: optional lazy on-demand OCR pack (user-triggered download, never bundled), or server/AI opt-in in INK-6. |
| Dictionary & translate | Missing | Not in repo. **No built-in offline dictionary** (size bloat); **alternative**: open system/external lookup link or optional online/AI action in INK-6 (respecting privacy & zero automatic network requests). |

### H. AI (Last, Optional)
| Feature | Status | Evidence / Notes |
| --- | --- | --- |
| Summary, outline, quiz, grading, circle-to-ask, mistake book | Missing | Deliberately deferred to **INK-6 (optional)**. No API keys, no background requests, no forced dependency. When approved, gate behind explicit user action and existing server-side proxy rules. |

---

## 2. Chosen Ink & Canvas Approach

- **Extend `ExcalidrawCanvas` (`src/components/blocks/excaliself/`)** instead of creating a parallel drawing engine. Keep `SketchpadBlock` opening existing legacy notes unchanged (additive compatibility + existing `legacyBridge.ts`).
- **Stroke smoothing & variable width**: Add **`perfect-freehand`** (exact pinned version, **MIT licence**, ~3 KB gzipped, zero transitive dependencies).
  - *Why*: Industry-standard variable-width polygon outlines from `{ x, y, pressure }` (and simulated velocity taper when stylus pressure is unavailable), crisp rendering on both Canvas 2D and SVG export.
  - *Main bundle impact*: **0 bytes** — `ExcalidrawCanvas` / `CanvasBlock` and `perfect-freehand` stay strictly inside dynamically imported lazy chunks, preserving the `702,971` B main bundle ceiling (`PART 2B`).
- **Rendering architecture**:
  - Keep Canvas 2D with **2-layer offscreen caching** (committed static artwork buffer + active live stroke canvas) so drawing at 60–120 Hz on phones/tablets only re-renders the active stroke, not all 2,000+ historical strokes.
  - Respect `Performance Lite` (`shouldEnablePerfLite`): cap backing DPR at `1.5`, disable paper texture noise / heavy brush jitter stamps when Lite is on.
  - Re-use existing `roughjs` (MIT, already installed) for geometric/hand-drawn shapes.
- **No paid SDKs, no WebGL, no `backdrop-blur`** (`GEMINI_RULES.md` §4 & §5).

---

## 3. Data Model, Sync Impact & Risks

### Additive Data Model (Old Notes Open Unchanged)
All new fields are **optional** on existing `ExcaliPoint`, `ExcaliElement`, and `ExcaliScene` in `src/components/blocks/excaliself/types.ts`:

```ts
// Additive extensions — all optional so v1 scenes load unchanged
export interface ExcaliPoint {
  x: number;
  y: number;
  p?: number; // Pointer pressure 0..1 (optional)
  t?: number; // Offset ms from stroke start or synced audio start (optional)
}

// ExcaliElement additions:
//   audioId?: string;        // Links stroke to a voice recording attachment
//   audioOffsetMs?: number;  // Playback seek offset in ms
//   ocrText?: string;        // Optional recognized text for searchWorkerClient
//   pageId?: string;         // Page membership when pageMode === 'paged'

// ExcaliScene additions:
//   pageMode?: 'infinite' | 'paged';
//   pageSize?: 'a4' | 'a5' | 'letter' | 'square';
//   pages?: Array<{ id: string; title?: string; paperPattern?: ExcaliPaperKind; bgImageRef?: string; bgOpacity?: number }>;
//   minimapOpen?: boolean;
```

- **Pen box & favourite pen preferences** (additive, stored in `WorkspaceSettings` / device preference key, backed up cleanly):
  - `inkPreferences?: { dockEdge: 'bottom' | 'top' | 'left' | 'right'; collapsedCorner?: 'tl' | 'tr' | 'bl' | 'br' | null; inputMode: 'auto' | 'stylus' | 'touch'; activeBrushId: ExcaliBrushKind; perBrush: Record<string, { presetsMm: [number, number, number]; activePreset: 0 | 1 | 2; colors: string[]; activeColor: string; opacity: number; pressureScale: number }>; favorites: Array<{ id: string; brushKind: ExcaliBrushKind; color: string; widthMm: number; opacity: number }>; savedPalettes: Array<{ name: string; colors: string[] }> }`
  - Cap `favorites` at **20** entries.

### Sync, Backup & Storage Impact
- **Heavy binaries (PDF page bitmaps, large camera scans, voice recordings)**: Do **NOT** inline multi-MB base64 strings directly inside `note.content` JSON — that blows up `localStorage` quota and `JSON.stringify` time on every keystroke. Store large binary blobs in the existing **IndexedDB attachment store** and keep only lightweight `attachmentId` / `bgImageRef` metadata inside `ExcaliScene`.
- **Stroke compression**: Delta-encode/round `{ x, y }` to 1 decimal and `p` to 2 decimals when serializing to keep a dense handwritten page around 30–120 KB.
- **Sync merge**: Existing `mergeJivanlekhData` merges by `updatedAt` per note. Document multi-page ink notes as single notes in INK-1..4; keep `backupExportImport.ts` round-trip tests covering every new optional field.
- **Bundle & perf budgets**: Dynamic import strictly outside `dist/assets/index-*.js` (`<= 702,971` B); keep `vitest.perf.config.ts` green in every phase.

### Key Risks & Mitigations
1. **Stroke lag on low-end PC / budget Android**: Solved with 2-canvas (static committed + live stroke) buffering, `requestAnimationFrame` coalesced `pointermove` events (`getCoalescedEvents()`), and DPR clamping in Performance Lite.
2. **Gesture conflicts (drawer swipe, scroll, Android Back)**: Keep `data-excalidraw="true"` / `data-no-drawer-swipe="true"`, `touch-action: none` on the canvas element, and hook Android Back to close open brush popovers/pen box before closing the note or drawer.
3. **Storage quota exhaustion from PDFs/audio**: Keep binaries in IndexedDB attachments (never `localStorage`), compress page backgrounds to bounded JPEG/WebP, show clear quota error banner via existing `reportStorageFailure`.
4. **Data loss on migration**: Zero destructive migrations — all new fields are optional; legacy scenes without `pages` render identically as a single infinite page.

---

## 4. Phased Delivery Plan (One Small, Testable Step at a Time)

- **INK-1 — Canvas & Pressure Ink Core**:
  - Install `perfect-freehand` (MIT, exact pinned version, add to `THIRD_PARTY_NOTICES`).
  - Add optional `{ p, t }` on `ExcaliPoint`, 2-buffer Canvas 2D renderer, physical `0.2–3.0 mm` calibration, pressure/speed taper for fountain pen, ballpoint, calligraphy, pencil, highlighter, tape, laser.
  - Add `pageMode: 'infinite' | 'paged'`, `pageSize`, `planners`/`meeting`/`music` procedural paper templates, minimap toggle, and page thumbnails drawer.
  - Tests: backwards-compat load of legacy scenes, point sanitization, mm-to-px math, template renderers, bundle ceiling check.

- **INK-2 — Pen Box, Floating Top Toolbar & Input Mode**:
  - Original realistic vertical SVG nib icons (extending `StudioIcons.tsx`), selected tool raised.
  - Draggable `FloatingPenBox` (expanded center of any edge, collapsed corner badge, double-tap expand, remembered position, phone default bottom-center) with `>= 44 px` hit areas.
  - Per-brush popover matching screenshot: 10 colors, 3 thickness presets (`0.2`, `0.6`, `1`), tapered `0.2–3.0 mm` slider, opacity, pressure/speed toggle, saved palettes, 20 favourite pens.
  - Floating top toolbar pill (undo, redo, brush, text, image, sticker, audio, table, capture, more).
  - Explicit Finger / Stylus switch (palm rejection in stylus mode) + PC shortcuts + Android Back close-popover-first.
  - Tests: edge snapping, corner collapse/double-tap, persistence, palm rejection filtering, drawer-swipe non-conflict.

- **INK-3 — Eraser, Lasso, Ruler & Smart Shapes**:
  - Unify `SketchpadBlock`'s interactive SVG ruler into `ExcalidrawCanvas` (no duplicate).
  - Polish pixel/stroke eraser switch + freehand/rectangle lasso (move, resize, copy, delete) on `perfect-freehand` strokes.
  - Add draw-and-hold shape recognition (line, arrow, circle/ellipse, rect, triangle), wavy lines, coordinate graph axes, and 3D wireframe shapes (cube, sphere, cone, pyramid).
  - Tests: shape recognizer accuracy suite, lasso transform/delete on pressure strokes, ruler angle snap, undo/redo.

- **INK-4 — Rich Content, Layers & Split View**:
  - Wire existing `TableSheetBlock` and `VoiceMemoBlock` as canvas overlays/cards, add original sticker stamp pack, layer panel polish (reorder, rename, opacity, blend modes), and side-by-side Split View for tablet/PC.
  - Tests: backup/restore round-trip with embedded cards/layers, zero duplicate table/audio engines.

- **INK-5 — PDF Markup, Camera Scan, Audio-Stroke Sync & Export**:
  - Optional lazy `pdfjs-dist` (Apache-2.0) PDF page renderer for in-app markup (keep `PdfExternalBlock` as lightweight fallback!).
  - Camera scan (`capture="environment"`) + Canvas 2D perspective crop/deskew.
  - Audio-stroke sync (`audioId`, `audioOffsetMs`): tap stroke to seek, live stroke highlight during playback.
  - JPEG export + multi-page PDF export; optional Office text/image extraction note for `.docx`/`.pptx` with clear guidance to export as PDF for markup.
  - Tests: attachment isolation (no giant base64 in `localStorage`), PDF page metadata round-trip, audio seek mapping.

- **INK-6 — Handwriting Search, OCR, Links & Optional AI**:
  - Store optional `ocrText` per element/page and feed into `searchWorkerClient.ts` (keep search `< 150 ms` on 5,000 notes).
  - Optional user-triggered on-demand OCR pack (not bundled at startup) + system dictionary/translate handoff links.
  - Optional AI tools (summary, outline, quiz, grading, circle-to-ask, mistake book) — strictly opt-in, off by default, zero auto calls.
  - Tests: search worker integration, opt-in guard (zero network calls when disabled).

---

## 5. Layout Wireframes

### Phone (360–430 px) — Matches User Screenshot
```text
┌────────────────────────────────────┐
│ ←  🔍  ⊞  ✋              ↑  ⋯     │  48 px sticky bar (safe-area top)
│ (Undo ↷ | ✎ A 🖼 ☆ 🎵 ▦ ⧉ ⌌ ⋯)    │  Floating rounded top pill
│                                    │
│        .  .  .  .  .  .  .         │
│        .  full-bleed dot .         │  Canvas (touch-action: none)
│        .  ink paper area .         │  Drawer swipe disabled on canvas
│        .  .  .  .  .  .  .         │
│              ┌──────────────────┐  │
│              │ 10 colors  ○ ○ ○ │  │  Floating brush popover
│              │ 0.2 / 0.6 / 1 mm │  │  (closes first on Back)
│              │ ───●──────────── │  │
│              └──────────────────┘  │
│  ( + [pen][fnt][ball][pnc][hl]... )│  Floating Pen Box (bottom center,
└────────────────────────────────────┘  selected nib raised, safe-area bot)
```

### Tablet (768–1024 px)
```text
┌──────────────────────────────────────────────────────────┐
│ ←  Note Title   🔍  ⊞  ✋  [Split]            ↑  ⋯       │
│        (Undo ↷ | ✎ A 🖼 ☆ 🎵 ▦ ⧉ ⌌ ⋯)                   │
├──────────────────────────────┬───────────────────────────┤
│                              │ (optional Split View:     │
│      Ink Canvas / PDF        │  linked note or PDF ref)  │
│    (draggable Pen Box on     │                           │
│     left/right/bottom edge)  │             ┌──────────┐  │
│                              │             │ minimap  │  │
│  ( + [nibs...] 0.6 )         │             └──────────┘  │
└──────────────────────────────┴───────────────────────────┘
```

### PC (>= 1024 px)
```text
┌──────┬────────────────────────────────────────────┬──────┐
│      │ ←  Note Title   🔍  ⊞  ✋  [Split]  ↑  ⋯   │      │
│ Pages│     (Undo ↷ | ✎ A 🖼 ☆ 🎵 ▦ ⧉ ⌌ ⋯)        │Props │
│  &   ├────────────────────────────────────────────┤  &   │
│Thumbs│                                            │Layers│
│      │      Infinite / Paged Ink Canvas           │  &   │
│[p1]  │   (wheel zoom, Space+drag pan, shortcuts)  │ Fav  │
│[p2]  │                                            │ Pens │
│[p3]  │           ( + [nibs...] 0.6 )              │(20)  │
└──────┴────────────────────────────────────────────┴──────┘
```

---

## Approved Decisions (Recorded `27-12-2026`)
1. **"New Ink / Draw Note" entry point**: Opens full-screen directly, saved as a `Jeevan Draw` block inside a normal note so search, folders, tags, links, and sync keep working unchanged. Existing draw blocks gain a full-screen button.
2. **Legacy `SketchpadBlock`**: Kept strictly for existing old notes; all new handwriting and canvas work uses `ExcalidrawCanvas`. Never auto-convert or delete old sketches.
3. **PDF markup (`INK-5`)**: Lazy-load `pdfjs-dist` (Apache-2.0) on demand in `INK-5`, keeping `PdfExternalBlock` as the zero-bloat external reader option.
4. **Handwriting OCR (`INK-6`)**: Do **not** add `tesseract.js` for handwriting; leave OCR for an optional later AI step.

---

## HOTFIX INK-2.1 — Pre-INK-2 Feature Audit & Restoration (`27-12-2026`)
> **Honest history note:** This workspace contains **no `.git` repository**, so a commit-by-commit diff against pre-`INK-2` code is unavailable. The table below is compiled strictly from live source code (`ExcalidrawCanvas.tsx`, `FloatingPenBox.tsx`, `CanvasBlock.tsx`, `SketchpadBlock.tsx`), `docs/NOTEIN_PLAN.md`, and `docs/BUILD_LOG.md`. Nothing unverified was guessed.

| Old Feature | Where It Is Now | Restored / Status |
|---|---|---|
| Undo / Redo | Single pair inside Floating Top Pill Toolbar (duplicate removed from outer header) | Kept & verified (1 Undo, 1 Redo) |
| All 26 Brushes (`paint` menu) | `More` → `All 26 Brushes` (`openMenu === 'paint'`) | Accessible in `More` (zero lost brushes) |
| Symmetry & Mandala (`symmetry` menu) | `More` → `Symmetry & Mandala` (`openMenu === 'symmetry'`) | Accessible in `More` |
| Selection Modes (Rectangle, Free-Form Lasso, Magic Wand, Select All / Invert / Deselect) | `More` → `Selection Modes`, plus **1-tap `Mode` chip** in `FloatingPenBox` when Lasso is active | Restored 1-tap phone access |
| Eraser — Rub-out partial eraser (`paint` mode) | `openMenu === 'eraser'` (renamed clearly **Rub-out Eraser**) + `More` → `Eraser & Clear Page` + **1-tap `Mode` chip** in `FloatingPenBox` when Eraser is active | Restored 1-tap phone access |
| Eraser — Whole Stroke / Object / Text (`object` mode) | `openMenu === 'eraser'` (renamed clearly **Whole Stroke / Object**) | Restored & clearly labelled |
| Eraser — Size slider, numeric px & presets (`10/24/48/72px`) | `openMenu === 'eraser'` | Kept & touch targets enlarged |
| Clear Whole Page / Canvas (with confirmation & Undo) | `openMenu === 'eraser'` (**Clear Whole Page** — clears active page in paged mode or canvas in infinite mode, Confirm/Cancel + Undo) | Kept & Undo-tested |
| Lock Active Tool | `More` → `Lock Active Tool` | Accessible in `More` |
| Templates & Kits | `More` → `Templates & Kits` (`openMenu === 'templates'`) | Accessible in `More` |
| Workspace Boards search | `More` → `Workspace Boards` (`openMenu === 'boards'`) | Accessible in `More` |
| Grid & Snap toggle | `More` → `Grid & Snap` | Accessible in `More` |
| Zen Mode | `More` → `Zen Mode` | Accessible in `More` |
| Page Mode (`infinite` / `paged`) & Minimap toggles | `Inspector & Settings` **and** promoted into `More` menu | Restored quick access in `More` |
| Shapes & Curves (22 shapes × 3 roughness styles) | Floating Top Pill → Shapes button | Kept |
| Insert (Sticky, Card, Frame, Live Note, Mind Map, Chart, Network) | Floating Top Pill → `+` button | Kept |
| Layers (4 layers, hide/show, move selected) | Floating Top Pill → Layers button | Kept |
| Color Tools (Fill Bucket, Eyedropper, Swatches) | Floating Top Pill → Color button | Kept |
| Inspector / Paper Templates | Floating Top Pill → Sliders button | Kept |
| Pan / Hand tool | Floating Top Pill → Hand button | Kept |
| Input mode switch (`auto` / `stylus` / `touch`) | Outer fullscreen header (fixed `h-8 w-8 sm:w-auto` sizing, non-clipped) | Fixed clipping |
| Export PNG, Copy PNG, Export SVG, Save/Import `.excalidraw`, Import Spatial Cards | `More` menu | Kept |
| Bottom Contextual Action Pill (Group, Ungroup, Front, Back, **red Delete**, Peek Tape, Open Note) | Lifted to `bottom-[4.85rem]` when Pen Box is docked at bottom | Restored (was hidden behind Pen Box) |
| Floating Top Toolbar Minimise + Draw-Fade | New **Minimise** chevron inside toolbar (persisted in `jivanlekh_ink_prefs_v1`) + auto-fade while drawing | Added in `INK-2.1` |
| Inline Note-Mode Lock Preview | Shared `src/components/blocks/CanvasPreviewLock.tsx` | Added across all 6 canvas/diagram blocks |

### Locked Note-Mode Block Types (all sharing `CanvasPreviewLock`)
1. `CanvasBlock` / `ExcalidrawCanvas` (Jeevan Draw whiteboard, handwriting & legacy spatial boards)
2. `SketchpadBlock` (legacy Paint & Krita Art Studio SVG sketches)
3. `NetworkTopologyBlock` (Network & Firewall Lab topology diagram)
4. `MindMapBlock` (Xmind-style Mind Map canvas)
5. `ChartBlock` (Chart & Graph visual block — now includes Full Screen overlay)
6. `MermaidDiagramBlock` (Process Flowchart / Sequence / State / Mermaid diagram incl. `SimpleFlowchartBuilder` — now includes Full Screen overlay)

---

## INK-3 — Eraser, Lasso, Ruler & Smart Shapes (`27-12-2026`)
> **Status:** DONE (on top of all `INK-2.1` fixes preserved; `INK-4` not started).

### Pre-Existing Features Audited & Extended (Zero Duplicates)
| Existing Feature | Extended In INK-3 |
|---|---|
| Eraser (`paint` Rub-out, `object` Whole Stroke/Object, size presets, Clear Whole Page w/ confirm + Undo) | Kept unchanged + added **optional Pen Pressure Sensitivity (`eraserPressure`)** scaling rub-out and object-hit widths for strokes with `.p`, while continuing to work seamlessly on legacy `.p`-less `freedraw` strokes & `SketchpadBlock`. |
| Selection Modes (`select` rectangle marquee, `select_lasso` freehand lasso, `select_wand` magic wand) | Kept unchanged + added **center Rotation (`angle` on-canvas handle + `+15°` quick button + `Shift` 15° snap)**, **Copy (`Ctrl+C`) & Paste (`Ctrl+V`)**, **Duplicate**, **Recolour**, **Delete**, and **Undo/Redo** on all actions (extending contextual bottom pill at `bottom-[4.85rem]`). |
| Shapes & Lines (`arrow`, `double_arrow`, `curve`, `s_curve`, `step_line`, `cylinder`, `dashed`/`dotted` stroke styles) | Kept all 22 shapes intact + added **`wavy_line`**, **`graph_axes`**, and **3D primitives** (`cube_3d`, `sphere_3d`, `cone_3d`, `pyramid_3d`), each with Crisp / Sketch / Wild previews. |
| Interactive 5-mode Ruler in `SketchpadBlock.tsx` (`straight`, `protractor`, `set_square`, `circle_stencil`, `parallel_grid`) | Extracted into shared `src/components/blocks/excaliself/rulerMath.ts` + `RulerOverlaySvg.tsx` and reused by both `SketchpadBlock` and `ExcalidrawCanvas` (zero duplication). |
| Symmetry & Mandala (`off`, `vertical`, `horizontal`, `quad`, `radial6`) | Preserved intact inside `More → Symmetry & Mandala` with zero conflicts with Hold-Snap / Ruler. |
| Draw-and-Hold Shape Recognition | Added pure geometric classifier `src/components/blocks/excaliself/shapeRecognition.ts` (`line`, `arrow`, `rectangle`, `ellipse`, `triangle`) triggered after 520 ms hold at stroke end, pushing `[preSnap, rawFreehandSnap]` so **1st Undo restores the raw freehand stroke** and **2nd Undo removes it**. |

---

## INK-4 — Text, Images, Tables, Stickers & Layers (`27-12-2026`)
> **Status:** DONE (all `INK-2.1` and `INK-3` behaviours preserved; `INK-5` not started).

### Pre-Existing Features Audited & Extended (Zero Duplicates)
| Existing Feature & File Path | Extended In INK-4 |
|---|---|
| Text tool & inline `<textarea>` (`ExcalidrawCanvas.tsx`, `renderers.ts` `getFontCss` / `wrapTextLines` / `measureMultilineText`) | Added Devanagari font fallbacks (`Noto Sans Devanagari`, `Kohinoor Devanagari`, `Mangal`), improved bilingual Hindi/English word-wrapping + `1.38` line-height, rotated inline `<textarea>` matching element `angle`, floating Text Format Bar (`hand`/`sans`/`mono`, `A-`/`A+`, align cycle), `Edit Text` 1-tap phone pill, and Style menu size/align controls with Undo/Redo. |
| Image insert (`fileInputRef` in `ExcalidrawCanvas.tsx`, inline `imageDataUrl` in `types.ts`, workspace `attachments` pipeline) | Kept gallery insert + inline legacy image compatibility unchanged; added Camera Scan input (`capture="environment"`), interactive non-destructive `crop?: ExcaliImageCrop` (4 corner drag handles, `Apply Crop`/`Reset`/`Cancel`, Canvas 2D + SVG `<clipPath>` export, Undo/Redo), and `src/lib/attachmentStore.ts` IndexedDB offloading for images `> 16 KiB` wired into `storage.ts`, `backupExportImport.ts`, `providers.ts`, `App.tsx`, `NoteEditor.tsx`, `BlockEditor.tsx`, and `CanvasBlock.tsx`. |
| Spreadsheet tables (`src/components/blocks/TableSheetBlock.tsx`) | Extracted shared formula/summary/styling core into `src/components/blocks/tableSheetEngine.ts` (zero duplicate engine); added `type: 'table'` (`drawTableElement` + SVG export + lazy `<LazyTableSheetBlock>` modal editor w/ single-session Undo snapshot). |
| Stickers (`STICKER_MARKERS` in `src/components/blocks/mindmap/types.ts`) | Added `src/components/blocks/excaliself/stickerPack.ts` (18 original vector stamps & bilingual HI/EN study stickers reusing `STICKER_MARKERS` concepts) and `type: 'sticker'` supporting move/resize/rotate/recolour/opacity/layer + Undo/Redo. |
| Layers (`layerId: 1\|2\|3\|4` & `hiddenLayers` in `types.ts` + `ExcalidrawCanvas.tsx`) | Preserved legacy 4-layer scenes via `resolveSceneLayers` and extended to dynamic `ExcaliLayerMeta[]`: Add Layer, Rename, Reorder Up/Down, Hide/Show, Lock/Unlock (blocks draw/erase/select/edit/delete on locked items or layers), and Delete — all with full Undo/Redo. |
| Insert menu (`openMenu === 'insert'` in `ExcalidrawCanvas.tsx`) | Extended in place with `Table Sheet`, `Stickers` picker, `Gallery Photo`, and `Camera Scan` using `>= 44px` hit areas safe at `360 px` phone width, tablet, and PC. |

---

## HOTFIX INK-4.1 — Shapes, Portals, Physical Ruler, Layer Order, Open Note Header & Block Chrome (`28-12-2026`)
> **Status:** DONE (all earlier `INK-1`, `INK-2`, `INK-2.1`, `INK-3`, and `INK-4` fixes preserved; `INK-5` not started).

- **A. Shapes Panel**: Pinned **Text / Frame / Image** bar at the top (`data-testid="shapes-panel-top-bar"`) and compacted shapes into 2 groups per row (`grid-cols-2`, 3 style buttons each: **Crisp**, **Sketch**, **Wild** — 6 across at 360px).
- **B. Unclipped Popups & Dropdowns**: Added shared `src/components/ui/FloatingPortalMenu.tsx` (portaled to `document.body`, `z-index: 240`, `window.visualViewport`-aware height/scroll, mobile `< 640px` bottom sheet) and wired into `CodeBlock`, `TableSheetBlock`, `NoteEditor`, `ExcalidrawCanvas`, `ChartBlock`, `MermaidDiagramBlock`, `NetworkTopologyBlock`, `MindMapBlock`, `FloatingPenBox`, and `VisualStudioSwitcher`.
- **C. Physical Ruler & Drafting Stencils**: Added `triangle_30_60`, `l_square`, `french_curve`, and `ellipse_template` (9 active tools total alongside `straight`, `protractor`, `set_square`, `circle_stencil`, `parallel_grid`). Implemented physical edge locking & non-crossing barrier (`beginRulerStroke`, `snapPointWithRulerLock`, `hitTestRulerBody`), 260 ms press-and-hold drag, and two-finger rotate/pan.
- **D. Layer Order**: Selecting any drawing, text, image, shape, table, or sticker shows **Bring to front**, **Bring forward**, **Send backward**, **Send to back** at 360px with full Undo/Redo.
- **E. Open Note Mobile Header**: Hid the `"Notes · count"` top bar on phones (`< md`) when a note is open while keeping the notes list unchanged; added a 44px touch-target `<Menu />` button (`data-testid="open-note-menu-btn"`) beside the Back arrow.
- **F. All 6 Drawing & Diagram Block Headers**: Removed `"Preview"` badge and bottom `"Full screen"` button from `CanvasPreviewLock`. Across all 6 block types (`ExcalidrawCanvas`/`CanvasBlock`, `SketchpadBlock`, `NetworkTopologyBlock`, `MindMapBlock`, `ChartBlock`, `MermaidDiagramBlock`), inline view now shows type icon only (+ user-set title if present, editable in fullscreen), **Zen** button (`data-testid="block-zen-btn"` opening view-only fullscreen with `Exit Zen`), and merged **Edit + Full screen** button (`data-testid="block-edit-fullscreen-btn"` respecting note lock). Inline views remain locked (`touch-pan-y`, `pointer-events-none`).


### HOTFIX INK-4.2 (`28-12-2026`) — Inline Zen, All-Side Ruler, Free Selection, MS Paint Tools, Tape Order, Auto-Fade Handles, Smooth Pan & Shapes Sizing
- **Root causes fixed**:
  - **#2 Ruler bottom/all sides**: `rulerMath.ts` only checked endpoint containment (`Math.abs(local.y) < 18`, `pointInPolygon`) with no swept-segment barrier and no half-width `padding`, and `ExcalidrawCanvas.tsx` `eraser`/`paint_erase` never called `beginRulerStroke`/`snapPointWithRulerLock`. Added continuous swept-segment barriers, consistent `padding` (`strokeWidth/2` / `eraserSize/2`) across `beginRulerStroke` and `snapPointWithRulerLock` (including `french_curve` polyline and `straight` left/right caps), and wired ruler locking into both `paint_erase` and `erase`.
  - **#6 Tape layer order**: `sortElementsForPaintOrder` in `ExcalidrawCanvas.tsx` had a hardcoded rank override (`ra = a.brushKind === 'tape' ? 2 : 1`) forcing tape above all non-tape items on the same layer. Removed so tape obeys layer and array z-order identically to every other element.
  - **#8 Jittery panning**: `handlePointerMove` (`pan`/`pinch`) and `handleWheel` called `commitViewport()` → `onChangeScene()` on every event, triggering full parent React re-renders and RoughJS rebuilds per frame. Added `liveViewportRef`, `panActiveRef`, `panRafRef`, cached raster pan buffer (`panCacheCanvasRef`), and `scheduleLiveRender()` so dragging transforms the cached raster at 1 rAF update per frame with zero `onChangeScene` calls until `pointerup`/pinch-end/`pointercancel`/wheel debounce.
- **MS Paint Tool Audit**:
  - **Already existed**: `bucket` (shape/board fill), `eyedropper`, `select` (rectangle marquee), `crop` (images), `resize` (8 handles), `rotate` (knob + `+15°`), `spray_can` (`airbrush`/`spatter_brush`), `curve`/`s_curve`, `text` (HI/EN).
  - **Added**: `magnifier` (click zoom in/out, drag-box zoom-to-fit), click-to-place multi-vertex `polygon`, `flipX`/`flipY` (`Flip H`/`Flip V`), `skewX`/`skewY` sliders (`-45°..45°`), and RGBA `scanlineFloodFill` in `bucket` for closed freehand regions with Undo.
- **Other items**: Inline cardless persisted Zen (`inlineZen` / `canvasZen` / `%% inlineZen: true`) with faint 44px `exit-zen-btn` across all 6 block types (stays locked, never opens fullscreen); top-toolbar Ruler picker button (`toolbar-ruler-btn`); separate MS Paint `free_select` cutout loop (`splitFreedrawByPolygon`); thin slim minimised handles with 44px invisible touch areas fading after 2000ms idle; Shapes panel kept 6 across (`grid-cols-2 × 3`) with larger icons/labels.
