# GEMINI_RULES.md

1. **Self-verify**: After each task run `npm test`, `npx tsc --noEmit` and `npm run build`. Fix failures and re-run until all pass. If a sub-change can't pass after 3 attempts, revert only that sub-change and log it as NOT DONE with the reason.
2. **Tests**: Add tests for every new behavior (`vitest`, `jsdom`, `fake-indexeddb`). Never delete or weaken an existing test unless the behavior was intentionally removed; log it.
3. **Safety first**: Never delete user data; never change encryption formats, storage keys or data formats without a verified, idempotent migration plus tests; a failed load never overwrites data; every caught error shows a visible message or is logged via `appLog` once it exists. No silent `catch {}`.
4. **Dependencies & Network**: No new dependency without checking its license (`MIT`, `ISC`, `BSD`, `Apache-2.0`, `OFL` only), pinning an exact version at least 14 days old, and adding it to `THIRD_PARTY_NOTICES`. No analytics, telemetry or new network hosts.
5. **UI**: Mobile first (360–430 px), dark mode, touch targets ≥ 44 px, CSS-only motion on `transform`/`opacity`, respect `prefers-reduced-motion`, no `backdrop-blur`, no WebGL, no animation libraries.
6. **Before finishing**: Grep for leftover `console.log`, `TODO`, secrets and unused code; append to `docs/BUILD_LOG.md` (date, part number and title, what changed, test counts, NOT DONE items, files touched).
7. **Reply format**: Your chat reply must be only: `PART <n> — <title>: DONE` (or `PARTIAL: <one line reason>`), then `tests: <passed>/<total>, tsc: ok/fail, build: ok/fail`. No code, logs or file lists in chat.
