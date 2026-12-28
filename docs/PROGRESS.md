# HOTFIX L2 Progress — JivanLekh Task Links (Transport C)

## Status (25-12-2026)
- **Contract Saved**: Saved verbatim JivanOS external intake v1 contract in `docs/INTEGRATIONS_JIVANOS.md`.
- **Completed**:
  - Added stable block markers (`<!--jl:lk_[a-z0-9]{10}-->`) in `src/lib/linkMarker.ts` and `NoteItem.taskLinks` + `WorkspaceSettings.jivanosOrigin` in `src/types/jivanlekh.ts` (zero-dependency helpers kept out of the main bundle hot path).
  - Updated `BlockEditor.tsx` to preserve/deduplicate `linkId` across text edits, checkbox toggles, reorders, turn-into, and undo/redo; drop `linkId` on block split/clone/duplicate/paste/non-linkable blocks; render isolated memoized `JivanosTaskChip` (`"In JivanOS · Sent · DD-MM-YYYY"`); and support `/jivanos` slash command and `BlockActionMenu` actions.
  - Added lazy-loaded Transport C handoff module (`src/lib/jivanosLink.ts`) and bottom sheet (`src/components/JivanosSendSheet.tsx`) supporting Task & Event payloads, UTF-8 `base64url`, `4096`-character query limit warnings + `"Remove notes"` / `"Trim checklist"` recovery, inline origin configuration, `"Open in JivanOS"` (`?open=source:...`), and explicit local-only unlink confirmation.
  - Added `Settings → General & Behaviour → JivanOS Integration` (`SettingsView.tsx`) with strict `https://` / `http://localhost[:port]` origin validation, Save, Clear, and Test link.
  - Stripped `<!--jl:lk_...-->` markers across all non-editor readers, previews, metadata index, search, BigNote stats, paste pipeline, Share PNG, Trash/Bin view, and Markdown/MDZ exports while keeping raw JSON & encrypted backups lossless.
  - Wired sync merge (`mergeTaskLinks` per `linkId`, newer `updatedAt` wins, `jivanosOrigin` synced) in `src/lib/syncMerge.ts`.
  - Added deep-link return handling (`?note=<id>&block=<linkId>` and `jivanlekh://open?note=<id>&block=<linkId>`) in `src/lib/incomingDeepLink.ts` + `src/App.tsx` (URL param cleanup via `history.replaceState`, 800 ms dedupe, App Lock queuing, Trash/Bin toast, missing note toast, cross-workspace switch).
  - Configured native protocol handling in Electron (`electron/main.cjs`, `electron/preload.cjs`, `electron/deepLinkHelpers.cjs`, `electron-builder.yml`) and Capacitor/Android (`@capacitor/app` listener + AndroidManifest intent filter step in `.github/workflows/build-native-apps.yml`).
  - Left existing `ReminderItem`, `RemindersView`, and JivanLekh notification scheduling completely untouched.
- **Note on Raw Markdown Mode**:
  - Toggling into Raw Markdown mode intentionally displays `<!--jl:lk_xxxxxxxxxx-->` trailing comments inline so markers remain lossless, standard, editable Markdown without separate hidden files.

## Device-Only Unverified Items (Manual Verification Required on Target Hardware)
- **Live browser / PWA round trip with JivanOS**: Send a task/event from a real note to the deployed/local JivanOS app, save it in JivanOS, tap the source chip back in JivanOS, and verify JivanLekh opens to the exact note and scrolls/highlights the linked block (also verify while App Lock is enabled).
- **Android APK/AAB deep link (`jivanlekh://open`)**: Build via CI workflow, install on an Android device alongside JivanOS, and test tapping `"Back to note"` from JivanOS on cold start, background resume, and foreground.
- **Electron desktop shells (Windows / Linux / macOS)**: Build desktop installers and verify `jivanlekh://` OS protocol registration (single-instance `second-instance` on Windows/Linux and `open-url` on macOS) plus `shell.openExternal` handoff to JivanOS.

## HOTFIX CLOCK CARD FINAL — Device-Only Unverified Items (`28-12-2026`)
- **Real-phone visual check at `360px` and `412px` widths**:
  - Final rendered height and exact `400:170` aspect ratio scaling with zero clipping, wrapping, or margins.
  - Vertical spacing balance (`14px` top/bottom padding; `~13.5px` above and below the date row).
  - Visual evenness of the 60 equal-arc ticks along the squircle and alignment of numerals `1..12`.
  - Visibility and crispness of the `2px` vertical divider and `3px` solid rounded horizontal divider (`#D3D8E4`) in both light and dark host themes (card stays white).
  - Local `Roboto Condensed` Bold (`700`) font rendering and `textLength` digit/date alignment on Android WebView / iOS Safari.
