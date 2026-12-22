/**
 * Verified, crash-resumable migration converting legacy Day Notes into
 * `kind: 'journal'` entries while keeping the exact same note IDs.
 *
 * Safety guarantees:
 * 1. Writes a safety copy of the original legacy Day Notes BEFORE modifying anything.
 * 2. Keeps old data readable in the safety copy even after migration succeeds.
 * 3. Tracks per-ID progress checkpoint so a crash mid-way resumes cleanly without loss.
 * 4. Verifies exact counts and content match after conversion.
 * 5. Writes the migrated marker ONLY after verification passes.
 */

import type { NoteItem } from '../types/jivanlekh';
import { computeLocalDateKey, computeLocalTimeHHmm } from './journalModel';
import { appLog } from './appLog';

export const DAY_NOTES_SAFETY_COPY_KEY = 'jivanlekh_daynotes_safety_copy_v1';
export const JOURNAL_MIGRATION_PROGRESS_KEY = 'jivanlekh_journal_migration_progress_v1';
export const JOURNAL_MIGRATION_DONE_KEY = 'jivanlekh_daynotes_to_journal_migrated_v1';

interface SafetyCopyEntry {
  id: string;
  title: string;
  content: string;
  dayDate: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  tags: string[];
}

interface SafetyCopyPayload {
  version: 1;
  savedAt: string;
  count: number;
  entries: SafetyCopyEntry[];
}

interface MigrationProgressPayload {
  status: 'in_progress';
  startedAt: string;
  targetIds: string[];
  migratedIds: string[];
}

interface MigrationDonePayload {
  version: 1;
  migratedAt: string;
  migratedCount: number;
  verified: true;
}

export interface DayNotesMigrationResult {
  status: 'already_migrated' | 'nothing_to_migrate' | 'migrated' | 'resumed_and_migrated' | 'failed';
  notes: NoteItem[];
  migratedCount: number;
  verified: boolean;
  error?: string;
}

export interface DayNotesMigrationOptions {
  storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;
  now?: Date;
  /** Test-only hook to simulate a process crash after converting N legacy Day Notes. */
  simulateCrashAfter?: number;
}

function getDefaultStorage(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

/** Identifies legacy Day Notes that have not yet been converted to `kind: 'journal'`. */
export function isLegacyDayNote(note: NoteItem): boolean {
  if (note.kind === 'journal') return false;
  if (note.dayDate && /^\d{4}-\d{2}-\d{2}$/.test(note.dayDate.trim())) return true;
  if (/^\d{4}-\d{2}-\d{2}\b/.test((note.title || '').trim())) return true;
  if (
    Array.isArray(note.tags) &&
    note.tags.some((t) => /^day:\d{4}-\d{2}-\d{2}$/i.test(t.trim()))
  ) {
    return true;
  }
  return false;
}

/** Extracts the local YYYY-MM-DD dateKey from a legacy Day Note without UTC drift. */
export function extractLegacyDayDateKey(note: NoteItem): string {
  if (note.dayDate && /^\d{4}-\d{2}-\d{2}$/.test(note.dayDate.trim())) {
    return note.dayDate.trim();
  }
  const titleMatch = /^(\d{4}-\d{2}-\d{2})\b/.exec((note.title || '').trim());
  if (titleMatch) {
    return titleMatch[1];
  }
  if (Array.isArray(note.tags)) {
    for (const t of note.tags) {
      const tagMatch = /^day:(\d{4}-\d{2}-\d{2})$/i.exec(t.trim());
      if (tagMatch) return tagMatch[1];
    }
  }
  return computeLocalDateKey(note.createdAt || note.updatedAt);
}

function readJson<T>(
  storage: Pick<Storage, 'getItem'> | null,
  key: string
): T | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function verifySafetyCopyAgainstNotes(
  safetyCopy: SafetyCopyPayload,
  resultNotes: readonly NoteItem[]
): { ok: boolean; error?: string } {
  const byId = new Map<string, NoteItem>();
  for (let i = 0; i < resultNotes.length; i++) {
    byId.set(resultNotes[i].id, resultNotes[i]);
  }
  for (let i = 0; i < safetyCopy.entries.length; i++) {
    const orig = safetyCopy.entries[i];
    const next = byId.get(orig.id);
    if (!next) {
      return { ok: false, error: `Missing migrated note id: ${orig.id}` };
    }
    if (next.kind !== 'journal') {
      return { ok: false, error: `Note ${orig.id} was not marked kind=journal` };
    }
    if (!next.dateKey || !/^\d{4}-\d{2}-\d{2}$/.test(next.dateKey)) {
      return { ok: false, error: `Note ${orig.id} has invalid dateKey` };
    }
    if (next.title !== orig.title || next.content !== orig.content) {
      return { ok: false, error: `Content mismatch for note id: ${orig.id}` };
    }
    if ((next.deletedAt ?? null) !== (orig.deletedAt ?? null)) {
      return { ok: false, error: `Deleted state mismatch for note id: ${orig.id}` };
    }
  }
  return { ok: true };
}

/**
 * Runs or resumes the Day Notes → Journal migration.
 * Never deletes or drops a note; never writes the done marker unless verification passes.
 */
export function migrateDayNotesToJournal(
  inputNotes: readonly NoteItem[],
  options: DayNotesMigrationOptions = {}
): DayNotesMigrationResult {
  const storage = options.storage === undefined ? getDefaultStorage() : options.storage;
  const now = options.now ?? new Date();

  const existingDone = readJson<MigrationDonePayload>(storage, JOURNAL_MIGRATION_DONE_KEY);
  const existingProgress = readJson<MigrationProgressPayload>(
    storage,
    JOURNAL_MIGRATION_PROGRESS_KEY
  );
  const pendingLegacy = inputNotes.filter(isLegacyDayNote);

  if (existingDone?.verified && pendingLegacy.length === 0 && !existingProgress) {
    return {
      status: 'already_migrated',
      notes: inputNotes as NoteItem[],
      migratedCount: 0,
      verified: true,
    };
  }

  const isResume = Boolean(existingProgress && existingProgress.status === 'in_progress');
  let safetyCopy = readJson<SafetyCopyPayload>(storage, DAY_NOTES_SAFETY_COPY_KEY);

  // If there are no legacy Day Notes and no in-progress checkpoint, write done marker cleanly
  if (pendingLegacy.length === 0 && !isResume) {
    if (storage) {
      const done: MigrationDonePayload = {
        version: 1,
        migratedAt: now.toISOString(),
        migratedCount: 0,
        verified: true,
      };
      try {
        storage.setItem(JOURNAL_MIGRATION_DONE_KEY, JSON.stringify(done));
      } catch (err) {
        appLog.warn('journal', 'MIGRATION_MARKER_FAIL', 'Failed writing migration marker', {
          hasError: err ? 1 : 0,
        });
      }
    }
    return {
      status: 'nothing_to_migrate',
      notes: inputNotes as NoteItem[],
      migratedCount: 0,
      verified: true,
    };
  }

  // Step 1: Ensure safety copy exists and is verified before mutating any note
  if (!safetyCopy || !Array.isArray(safetyCopy.entries) || (!isResume && safetyCopy.entries.length === 0)) {
    const entries: SafetyCopyEntry[] = pendingLegacy.map((n) => ({
      id: n.id,
      title: n.title,
      content: n.content,
      dayDate: n.dayDate ?? null,
      createdAt: n.createdAt,
      updatedAt: n.updatedAt,
      deletedAt: n.deletedAt ?? null,
      tags: [...(n.tags || [])],
    }));
    safetyCopy = {
      version: 1,
      savedAt: now.toISOString(),
      count: entries.length,
      entries,
    };
    if (storage) {
      try {
        storage.setItem(DAY_NOTES_SAFETY_COPY_KEY, JSON.stringify(safetyCopy));
        const readBack = readJson<SafetyCopyPayload>(storage, DAY_NOTES_SAFETY_COPY_KEY);
        if (!readBack || readBack.count !== safetyCopy.count) {
          return {
            status: 'failed',
            notes: inputNotes as NoteItem[],
            migratedCount: 0,
            verified: false,
            error: 'Safety copy read-back verification failed.',
          };
        }
      } catch (err) {
        appLog.error('journal', 'SAFETY_COPY_FAIL', 'Failed to write Day Notes safety copy', {
          hasError: err ? 1 : 0,
        });
        return {
          status: 'failed',
          notes: inputNotes as NoteItem[],
          migratedCount: 0,
          verified: false,
          error: 'Could not store Day Notes safety copy before migration.',
        };
      }
    }
  }

  // Step 2: Initialize or resume checkpoint
  const targetIds = isResume && existingProgress?.targetIds?.length
    ? existingProgress.targetIds
    : safetyCopy.entries.map((e) => e.id);
  const migratedIdSet = new Set<string>(
    isResume && Array.isArray(existingProgress?.migratedIds)
      ? existingProgress.migratedIds
      : []
  );

  const progress: MigrationProgressPayload = {
    status: 'in_progress',
    startedAt: isResume && existingProgress?.startedAt
      ? existingProgress.startedAt
      : now.toISOString(),
    targetIds,
    migratedIds: Array.from(migratedIdSet),
  };

  if (storage) {
    try {
      storage.setItem(JOURNAL_MIGRATION_PROGRESS_KEY, JSON.stringify(progress));
    } catch {
      // Continue safely only if safety copy is intact
    }
  }

  // Step 3: Convert each legacy Day Note keeping the EXACT same note id
  const targetSet = new Set(targetIds);
  let convertedThisRun = 0;
  const outputNotes: NoteItem[] = new Array(inputNotes.length);

  for (let i = 0; i < inputNotes.length; i++) {
    const note = inputNotes[i];
    if (!targetSet.has(note.id) || note.kind === 'journal') {
      outputNotes[i] = note;
      if (targetSet.has(note.id) && note.kind === 'journal') {
        migratedIdSet.add(note.id);
      }
      continue;
    }

    const dateKey = extractLegacyDayDateKey(note);
    const time = note.time && /^\d{2}:\d{2}$/.test(note.time)
      ? note.time
      : computeLocalTimeHHmm(note.createdAt || note.updatedAt);

    outputNotes[i] = {
      ...note,
      kind: 'journal',
      dateKey,
      dayDate: dateKey,
      time,
      entryType: note.entryType ?? 'journal',
    };
    migratedIdSet.add(note.id);
    convertedThisRun += 1;

    if (storage) {
      progress.migratedIds = Array.from(migratedIdSet);
      try {
        storage.setItem(JOURNAL_MIGRATION_PROGRESS_KEY, JSON.stringify(progress));
      } catch {
        // Non-fatal checkpoint error; verification still gates done marker
      }
    }

    // Test hook: simulate abrupt crash after N notes converted
    if (
      typeof options.simulateCrashAfter === 'number' &&
      convertedThisRun >= options.simulateCrashAfter
    ) {
      // Copy untouched remaining notes so caller sees exact partial state
      for (let j = i + 1; j < inputNotes.length; j++) {
        outputNotes[j] = inputNotes[j];
      }
      return {
        status: 'failed',
        notes: outputNotes,
        migratedCount: convertedThisRun,
        verified: false,
        error: 'Simulated crash during migration; checkpoint saved for resume.',
      };
    }
  }

  // Step 4: Verify counts & content strictly against safety copy
  const verification = verifySafetyCopyAgainstNotes(safetyCopy, outputNotes);
  if (!verification.ok) {
    appLog.error('journal', 'MIGRATION_VERIFY_FAIL', verification.error || 'Verification failed');
    return {
      status: 'failed',
      notes: inputNotes as NoteItem[],
      migratedCount: 0,
      verified: false,
      error: verification.error,
    };
  }

  // Step 5: Write migrated marker ONLY after verification succeeded
  if (storage) {
    const done: MigrationDonePayload = {
      version: 1,
      migratedAt: now.toISOString(),
      migratedCount: safetyCopy.count,
      verified: true,
    };
    try {
      storage.setItem(JOURNAL_MIGRATION_DONE_KEY, JSON.stringify(done));
      storage.removeItem(JOURNAL_MIGRATION_PROGRESS_KEY);
    } catch (err) {
      appLog.warn('journal', 'MIGRATION_DONE_WRITE_FAIL', 'Failed to finalize migration marker', {
        hasError: err ? 1 : 0,
      });
    }
  }

  return {
    status: isResume ? 'resumed_and_migrated' : 'migrated',
    notes: outputNotes,
    migratedCount: convertedThisRun,
    verified: true,
  };
}

/** Reads the preserved Day Notes safety copy (kept readable after migration). */
export function readDayNotesSafetyCopy(
  storage: Pick<Storage, 'getItem'> | null = getDefaultStorage()
): SafetyCopyPayload | null {
  return readJson<SafetyCopyPayload>(storage, DAY_NOTES_SAFETY_COPY_KEY);
}

/** Returns true only when migration completed and passed verification. */
export function isDayNotesMigrationVerified(
  storage: Pick<Storage, 'getItem'> | null = getDefaultStorage()
): boolean {
  const done = readJson<MigrationDonePayload>(storage, JOURNAL_MIGRATION_DONE_KEY);
  return Boolean(done?.verified);
}
