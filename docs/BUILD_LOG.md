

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
