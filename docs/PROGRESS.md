# HOTFIX L1 Progress — JivanLekh Task Links

## STEP 0 — DISCOVER
1. **Note storage & IDs**: Notes are stored in local IndexedDB/localStorage workspace snapshots (`src/lib/storage.ts`, `NoteItem` in `src/types/jivanlekh.ts`) with a stable string `note.id` (`note_<id>`) and optional `deletedAt` tombstones; optional cloud sync mirrors `NoteItem` under `/users/{userId}/notes/{noteId}` (`firebase-blueprint.json` / `firestore.rules`).
2. **Block storage & IDs**: Block content is stored inside `note.content` as Markdown and parsed into `EditorBlock[]` by `parseMarkdownToBlocks()` / `serializeBlocksToMarkdown()` (`src/components/BlockEditor.tsx`); currently `EditorBlock.id` (`makeId()`, `b_...`) is ephemeral in memory per parse and is not persisted across reloads or moves (needs an additive persisted ID / anchor mechanism once `INTEGRATIONS.md` confirms `subRefId` / `taskRef` rules).
3. **Existing checkbox / todo syntax**: Notes support Markdown task lists (`- [ ] ...`, `- [x] ...`, `1. [ ] ...`, `☐/☑`), expense checklists (`:::expense`), and indented child items stored as leading indentation on serialized Markdown lines (`BlockEditor.tsx` & `src/lib/pastePipeline.ts`).
4. **Transport (N+18) — BLOCKED**: `docs/INTEGRATIONS.md` from the JivanOS repo (created in HOTFIX N+18) is not present in this repository and the JivanOS repository is unreachable in this isolated container (`/app/applet`). Exact transport choice (A same storage, B shared backend, or C URL handoff), intake schema & validation contract fixtures, N+13 deep link URL format, status sync subscription channel, and `updateFromExternal` / `unlink` contracts cannot be verified.
5. **Dev rules fallback**: This repo has no `docs/DEV_RULES.md` (and JivanOS `docs/DEV_RULES.md` is unreachable), so changes follow `GEMINI_RULES.md` (dates `DD-MM-YYYY`, `vitest` + `jsdom` + `fake-indexeddb`, `tsc --noEmit`, `npm run build`, bundle ceiling `702,971` B, zero silent catches, mobile-first `>= 44 px` touch targets).

## Status (24-12-2026)
- Completed **STEP 0 (Discovery)** and **PROCESS (a) Golden-master tests** (`src/lib/__tests__/noteGoldenMasterL1.test.tsx`) covering note create, edit, move across notebooks, soft-delete/restore, and `BlockEditor` checkbox/paragraph parsing, editing, block move/reorder, delete, and rendering.
- **STOPPED before implementing unverified JivanOS integration contracts** to avoid inventing incompatible payload schemas, URL formats, or storage transports without JivanOS `docs/INTEGRATIONS.md`.

## Device-Only Unverified Items (Pending N+18 / N+13 Verification on Real Device)
- Create a task from a real note on the phone (`Send to JivanOS as task` sheet -> JivanOS intake -> linked chip renders in note).
- Tap the task link chip in JivanLekh to open JivanOS at the exact task and navigate back to the exact note and block.
- Notification tap in JivanOS -> task -> source note chip -> exact highlighted block in JivanLekh round trip (cold start, background, foreground).
- Installed PWA vs mobile/desktop browser deep-link handling parity.
