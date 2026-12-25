import type {
  JivanlekhWorkspaceData,
  NoteItem,
  SyncConflictRecord,
  TaskLinkV1,
} from '../types/jivanlekh';
import { stripUnreadableNoteFields } from './cryptoXChaCha';
import { preserveLocalDeviceSettings } from './cryptoBackup';

export function mergeTaskLinks(
  localLinks?: Record<string, TaskLinkV1>,
  remoteLinks?: Record<string, TaskLinkV1>
): Record<string, TaskLinkV1> | undefined {
  if (!localLinks && !remoteLinks) return undefined;
  const merged: Record<string, TaskLinkV1> = {};
  if (localLinks) {
    for (const [key, val] of Object.entries(localLinks)) {
      if (val) merged[key] = val;
    }
  }
  if (remoteLinks) {
    for (const [key, val] of Object.entries(remoteLinks)) {
      if (!val) continue;
      const existing = merged[key];
      if (!existing || parseIsoMs(val.updatedAt) > parseIsoMs(existing.updatedAt)) {
        merged[key] = val;
      }
    }
  }
  return Object.keys(merged).length > 0 ? merged : undefined;
}

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
const CONCURRENT_CONFLICT_WINDOW_MS = 60 * 1000;

interface TimestampedEntity {
  id: string;
  updatedAt: string;
  deletedAt?: string | null;
}

function parseIsoMs(iso?: string | null): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

function effectiveTimestamp(item: TimestampedEntity): number {
  return Math.max(parseIsoMs(item.updatedAt), parseIsoMs(item.deletedAt));
}

function isUnreadableOrSealedNote(note: NoteItem): boolean {
  return Boolean(
    note.unreadable ||
      (note.encryptedPayload && !note.title && !note.content)
  );
}

function mergeEntityArray<T extends TimestampedEntity>(
  local: T[],
  remote: T[]
): T[] {
  const map = new Map<string, T>();

  for (const item of local) {
    map.set(item.id, item);
  }

  for (const remoteItem of remote) {
    const localItem = map.get(remoteItem.id);
    if (!localItem) {
      map.set(remoteItem.id, remoteItem);
      continue;
    }
    const localTs = effectiveTimestamp(localItem);
    const remoteTs = effectiveTimestamp(remoteItem);
    if (remoteTs > localTs) {
      map.set(remoteItem.id, remoteItem);
    }
  }

  return Array.from(map.values());
}

/**
 * Silent item-level Last-Write-Wins (LWW) merge.
 * Zero conflict popups. Preserves concurrent divergent edits as non-blocking
 * `[Conflict Copy]` notes and always preserves the original encrypted payload
 * of an unreadable local note before applying any newer remote overwrite.
 */
export function mergeJivanlekhData(
  local: JivanlekhWorkspaceData,
  remote: JivanlekhWorkspaceData
): JivanlekhWorkspaceData {
  const localNotesMap = new Map<string, NoteItem>(
    local.notes.map((n) => [n.id, n])
  );
  const remoteNotesMap = new Map<string, NoteItem>(
    remote.notes.map((n) => [n.id, n])
  );
  const localUnreadableMap = new Map<string, NoteItem>();

  const mergedNotesMap = new Map<string, NoteItem>();
  const newConflicts: SyncConflictRecord[] = [];
  const existingConflictCopyIds = new Set(
    [...local.conflicts, ...remote.conflicts].map((c) => c.conflictCopyId)
  );

  for (const localNote of local.notes) {
    if (isUnreadableOrSealedNote(localNote)) {
      const preserved = stripUnreadableNoteFields({
        ...localNote,
        unreadable: true,
      });
      localUnreadableMap.set(localNote.id, preserved);
      mergedNotesMap.set(localNote.id, preserved);
    } else {
      mergedNotesMap.set(localNote.id, stripUnreadableNoteFields(localNote));
    }
  }

  const preserveUnreadableRecoveryCopy = (
    originalLocal: NoteItem,
    remoteWinner: NoteItem,
    localTs: number
  ) => {
    const origCipher = originalLocal.encryptedPayload?.ciphertext;
    const alreadyPreserved = Array.from(mergedNotesMap.values()).some(
      (existing) =>
        existing.id.startsWith(`recovery_unreadable_${originalLocal.id}_`) &&
        (!origCipher || existing.encryptedPayload?.ciphertext === origCipher)
    );
    if (alreadyPreserved) return;

    const recoveryId = `recovery_unreadable_${originalLocal.id}_${localTs || Date.now()}`;
    const nowIso = new Date().toISOString();
    const recoveryNote: NoteItem = {
      ...stripUnreadableNoteFields({ ...originalLocal, unreadable: true }),
      id: recoveryId,
      pinned: false,
      deletedAt: null,
    };
    mergedNotesMap.set(recoveryId, recoveryNote);

    if (!existingConflictCopyIds.has(recoveryId)) {
      newConflicts.push({
        id: `confrec_${recoveryId}`,
        noteId: remoteWinner.id,
        title: remoteWinner.title || 'Recovered Encrypted Note',
        conflictCopyId: recoveryId,
        detectedAt: nowIso,
        reason:
          'Preserved original encrypted payload of unreadable local note before applying remote update.',
      });
    }
  };

  for (const rawRemoteNote of remote.notes) {
    const remoteUnreadable = isUnreadableOrSealedNote(rawRemoteNote);
    const remoteNote = stripUnreadableNoteFields(
      remoteUnreadable ? { ...rawRemoteNote, unreadable: true } : rawRemoteNote
    );

    const localNote = localNotesMap.get(remoteNote.id);
    if (!localNote) {
      mergedNotesMap.set(remoteNote.id, remoteNote);
      continue;
    }

    const localTs = effectiveTimestamp(localNote);
    const remoteTs = effectiveTimestamp(remoteNote);

    // Never overwrite an unreadable local note without preserving its original encrypted payload
    const originalUnreadableLocal = localUnreadableMap.get(localNote.id);
    if (originalUnreadableLocal) {
      if (remoteTs > localTs) {
        const samePayload =
          Boolean(originalUnreadableLocal.encryptedPayload?.ciphertext) &&
          originalUnreadableLocal.encryptedPayload?.ciphertext ===
            remoteNote.encryptedPayload?.ciphertext;
        if (!samePayload) {
          preserveUnreadableRecoveryCopy(
            originalUnreadableLocal,
            remoteNote,
            localTs
          );
        }
        mergedNotesMap.set(remoteNote.id, remoteNote);
      }
      continue;
    }

    // If the remote note itself is an undecrypted sealed payload, apply LWW without renaming into [Conflict Copy]
    if (remoteUnreadable) {
      if (remoteTs > localTs) {
        mergedNotesMap.set(remoteNote.id, remoteNote);
      }
      continue;
    }

    const cleanLocal = stripUnreadableNoteFields(localNote);
    const bothActive = !cleanLocal.deletedAt && !remoteNote.deletedAt;
    const localFingerprint =
      cleanLocal.contentDigest || cleanLocal.content.trim();
    const remoteFingerprint =
      remoteNote.contentDigest || remoteNote.content.trim();
    const bothHaveBody =
      localFingerprint.length > 0 && remoteFingerprint.length > 0;
    const bodyDiverged = localFingerprint !== remoteFingerprint;
    const withinConcurrentWindow =
      Math.abs(localTs - remoteTs) <= CONCURRENT_CONFLICT_WINDOW_MS &&
      Math.abs(localTs - remoteTs) > 0;

    if (
      bothActive &&
      bothHaveBody &&
      bodyDiverged &&
      withinConcurrentWindow &&
      !cleanLocal.title.startsWith('[Conflict Copy]') &&
      !remoteNote.title.startsWith('[Conflict Copy]')
    ) {
      const loser = remoteTs > localTs ? cleanLocal : remoteNote;
      const winner = remoteTs > localTs ? remoteNote : cleanLocal;
      const copyId = `conflict_${winner.id}_${Math.min(localTs, remoteTs)}`;

      if (!mergedNotesMap.has(copyId) && !existingConflictCopyIds.has(copyId)) {
        const nowIso = new Date().toISOString();
        const conflictNote: NoteItem = {
          ...stripUnreadableNoteFields(loser),
          id: copyId,
          title: `[Conflict Copy] ${loser.title || 'Untitled Note'}`,
          pinned: false,
          updatedAt: nowIso,
          createdAt: nowIso,
          deletedAt: null,
        };
        mergedNotesMap.set(copyId, conflictNote);
        newConflicts.push({
          id: `confrec_${copyId}`,
          noteId: winner.id,
          title: winner.title || 'Untitled Note',
          conflictCopyId: copyId,
          detectedAt: nowIso,
          reason: 'Concurrent edit on separate devices preserved silently.',
        });
      }
      const mergedTaskLinks = mergeTaskLinks(cleanLocal.taskLinks, remoteNote.taskLinks);
      const winningNote: NoteItem = {
        ...winner,
        ...(mergedTaskLinks ? { taskLinks: mergedTaskLinks } : {}),
      };
      mergedNotesMap.set(winner.id, stripUnreadableNoteFields(winningNote));
      continue;
    }

    const mergedTaskLinks = mergeTaskLinks(cleanLocal.taskLinks, remoteNote.taskLinks);
    if (remoteTs > localTs) {
      mergedNotesMap.set(remoteNote.id, {
        ...remoteNote,
        ...(mergedTaskLinks ? { taskLinks: mergedTaskLinks } : {}),
      });
    } else if (mergedTaskLinks) {
      mergedNotesMap.set(cleanLocal.id, {
        ...cleanLocal,
        taskLinks: mergedTaskLinks,
      });
    }
  }

  // Ensure any remote-only notes not in local are added cleanly
  for (const [id, note] of remoteNotesMap.entries()) {
    if (!mergedNotesMap.has(id)) {
      mergedNotesMap.set(
        id,
        stripUnreadableNoteFields(
          isUnreadableOrSealedNote(note) ? { ...note, unreadable: true } : note
        )
      );
    }
  }

  const mergedConflictsMap = new Map<string, SyncConflictRecord>();
  for (const c of [...local.conflicts, ...remote.conflicts, ...newConflicts]) {
    mergedConflictsMap.set(c.id, c);
  }

  const localSettingsTs = parseIsoMs(local.settings?.updatedAt);
  const remoteSettingsTs = parseIsoMs(remote.settings?.updatedAt);
  const mergedSettings =
    remoteSettingsTs > localSettingsTs && remote.settings
      ? preserveLocalDeviceSettings(local.settings, remote.settings)
      : local.settings;

  const cleanNotes = Array.from(mergedNotesMap.values()).map((n) =>
    stripUnreadableNoteFields(n)
  );

  return {
    schemaVersion: local.schemaVersion ?? remote.schemaVersion,
    notes: cleanNotes,
    notebooks: mergeEntityArray(local.notebooks, remote.notebooks),
    workspaces: mergeEntityArray(local.workspaces ?? [], remote.workspaces ?? []),
    tags: mergeEntityArray(local.tags, remote.tags),
    shortcuts: mergeEntityArray(local.shortcuts, remote.shortcuts),
    attachments: mergeEntityArray(local.attachments, remote.attachments),
    reminders: mergeEntityArray(local.reminders ?? [], remote.reminders ?? []),
    settings: mergedSettings,
    conflicts: Array.from(mergedConflictsMap.values()),
  };
}

function mergeEntityArrayForBackupRestore<T extends TimestampedEntity>(
  local: T[],
  backup: T[],
  nowIso: string
): T[] {
  const map = new Map<string, T>();

  for (const item of local) {
    map.set(item.id, item);
  }

  for (const backupItem of backup) {
    const localItem = map.get(backupItem.id);
    if (!localItem) {
      map.set(backupItem.id, backupItem);
      continue;
    }

    const localDeleted = Boolean(localItem.deletedAt);
    const backupDeleted = Boolean(backupItem.deletedAt);

    // Restoring from a backup should resurrect items that were soft-deleted locally
    if (localDeleted && !backupDeleted) {
      map.set(backupItem.id, {
        ...backupItem,
        deletedAt: null,
        updatedAt: nowIso,
      });
      continue;
    }

    // Never let a deleted item in an older backup delete an active local item
    if (!localDeleted && backupDeleted) {
      continue;
    }

    const localTs = effectiveTimestamp(localItem);
    const backupTs = effectiveTimestamp(backupItem);
    if (backupTs > localTs) {
      map.set(backupItem.id, backupItem);
    }
  }

  return Array.from(map.values());
}

/**
 * Backup-aware merge used when the user imports or restores a backup file and
 * selects "Merge with current notes".
 *
 * Unlike two-way live sync (`mergeJivanlekhData`), newer local deletion
 * tombstones do NOT block active items from the backup — any note, notebook,
 * workspace, tag, or reminder that was deleted locally is resurrected with a
 * fresh `updatedAt` timestamp so it also stays restored on future syncs.
 * Active local notes are never deleted by tombstones in an older backup.
 */
export function mergeBackupIntoWorkspace(
  local: JivanlekhWorkspaceData,
  backup: JivanlekhWorkspaceData
): JivanlekhWorkspaceData {
  const nowIso = new Date().toISOString();
  const localNotesMap = new Map<string, NoteItem>(
    local.notes.map((n) => [n.id, n])
  );
  const localUnreadableMap = new Map<string, NoteItem>();
  const mergedNotesMap = new Map<string, NoteItem>();
  const newConflicts: SyncConflictRecord[] = [];
  const existingConflictCopyIds = new Set(
    [...local.conflicts, ...backup.conflicts].map((c) => c.conflictCopyId)
  );

  for (const localNote of local.notes) {
    if (isUnreadableOrSealedNote(localNote)) {
      const preserved = stripUnreadableNoteFields({
        ...localNote,
        unreadable: true,
      });
      localUnreadableMap.set(localNote.id, preserved);
      mergedNotesMap.set(localNote.id, preserved);
    } else {
      mergedNotesMap.set(localNote.id, stripUnreadableNoteFields(localNote));
    }
  }

  for (const rawBackupNote of backup.notes) {
    const backupUnreadable = isUnreadableOrSealedNote(rawBackupNote);
    const backupNote = stripUnreadableNoteFields(
      backupUnreadable ? { ...rawBackupNote, unreadable: true } : rawBackupNote
    );

    const localNote = localNotesMap.get(backupNote.id);
    if (!localNote) {
      mergedNotesMap.set(backupNote.id, backupNote);
      continue;
    }

    const localDeleted = Boolean(localNote.deletedAt);
    const backupDeleted = Boolean(backupNote.deletedAt);

    // Protect unreadable local notes before any overwrite
    const originalUnreadableLocal = localUnreadableMap.get(localNote.id);
    if (originalUnreadableLocal) {
      const shouldReplace =
        (localDeleted && !backupDeleted) ||
        (!backupDeleted &&
          effectiveTimestamp(backupNote) > effectiveTimestamp(localNote));
      if (shouldReplace) {
        const samePayload =
          Boolean(originalUnreadableLocal.encryptedPayload?.ciphertext) &&
          originalUnreadableLocal.encryptedPayload?.ciphertext ===
            backupNote.encryptedPayload?.ciphertext;
        if (!samePayload) {
          const recoveryId = `recovery_unreadable_${originalUnreadableLocal.id}_${Date.now()}`;
          mergedNotesMap.set(recoveryId, {
            ...stripUnreadableNoteFields({
              ...originalUnreadableLocal,
              unreadable: true,
            }),
            id: recoveryId,
            pinned: false,
            deletedAt: null,
          });
          if (!existingConflictCopyIds.has(recoveryId)) {
            newConflicts.push({
              id: `confrec_${recoveryId}`,
              noteId: backupNote.id,
              title: backupNote.title || 'Recovered Encrypted Note',
              conflictCopyId: recoveryId,
              detectedAt: nowIso,
              reason:
                'Preserved original encrypted payload of unreadable local note before backup merge.',
            });
          }
        }
        mergedNotesMap.set(backupNote.id, {
          ...backupNote,
          deletedAt: null,
          updatedAt: localDeleted ? nowIso : backupNote.updatedAt,
        });
      }
      continue;
    }

    const mergedTaskLinks = mergeTaskLinks(localNote.taskLinks, backupNote.taskLinks);

    // 1. Soft-deleted locally + active in backup => RESTORE the deleted note
    if (localDeleted && !backupDeleted) {
      mergedNotesMap.set(backupNote.id, {
        ...backupNote,
        ...(mergedTaskLinks ? { taskLinks: mergedTaskLinks } : {}),
        deletedAt: null,
        updatedAt: nowIso,
      });
      continue;
    }

    // 2. Active locally + deleted in backup => NEVER delete active local note
    if (!localDeleted && backupDeleted) {
      continue;
    }

    // 3. Both active (or both deleted) => keep newer version
    if (effectiveTimestamp(backupNote) > effectiveTimestamp(localNote)) {
      mergedNotesMap.set(backupNote.id, {
        ...backupNote,
        ...(mergedTaskLinks ? { taskLinks: mergedTaskLinks } : {}),
      });
    } else if (mergedTaskLinks) {
      mergedNotesMap.set(localNote.id, {
        ...stripUnreadableNoteFields(localNote),
        taskLinks: mergedTaskLinks,
      });
    }
  }

  const mergedConflictsMap = new Map<string, SyncConflictRecord>();
  for (const c of [...local.conflicts, ...backup.conflicts, ...newConflicts]) {
    mergedConflictsMap.set(c.id, c);
  }

  const cleanNotes = Array.from(mergedNotesMap.values()).map((n) =>
    stripUnreadableNoteFields(n)
  );

  return {
    schemaVersion: local.schemaVersion ?? backup.schemaVersion,
    notes: cleanNotes,
    notebooks: mergeEntityArrayForBackupRestore(
      local.notebooks,
      backup.notebooks,
      nowIso
    ),
    workspaces: mergeEntityArrayForBackupRestore(
      local.workspaces ?? [],
      backup.workspaces ?? [],
      nowIso
    ),
    tags: mergeEntityArrayForBackupRestore(local.tags, backup.tags, nowIso),
    shortcuts: mergeEntityArrayForBackupRestore(
      local.shortcuts,
      backup.shortcuts,
      nowIso
    ),
    attachments: mergeEntityArrayForBackupRestore(
      local.attachments,
      backup.attachments,
      nowIso
    ),
    reminders: mergeEntityArrayForBackupRestore(
      local.reminders ?? [],
      backup.reminders ?? [],
      nowIso
    ),
    // Keep current device settings intact when merging notes from a backup
    settings: local.settings,
    conflicts: Array.from(mergedConflictsMap.values()),
  };
}

export function getRemainingTrashDays(deletedAt?: string | null): number {
  if (!deletedAt) return 30;
  const elapsed = Date.now() - parseIsoMs(deletedAt);
  const remainingMs = Math.max(0, THIRTY_DAYS_MS - elapsed);
  return Math.ceil(remainingMs / (24 * 60 * 60 * 1000));
}

export function isExpiredTrashItem(
  deletedAt?: string | null,
  purgeDays = 30
): boolean {
  if (!deletedAt) return false;
  const ms = parseIsoMs(deletedAt);
  if (!ms) return false;
  return Date.now() - ms >= purgeDays * 24 * 60 * 60 * 1000;
}

export function purgeExpiredTrash(
  data: JivanlekhWorkspaceData,
  purgeDays = 30
): JivanlekhWorkspaceData {
  return {
    ...data,
    notes: data.notes.filter((n) => !isExpiredTrashItem(n.deletedAt, purgeDays)),
    notebooks: data.notebooks.filter(
      (nb) => !isExpiredTrashItem(nb.deletedAt, purgeDays)
    ),
    workspaces: (data.workspaces ?? []).filter(
      (w) => !isExpiredTrashItem(w.deletedAt, purgeDays)
    ),
    tags: data.tags.filter((t) => !isExpiredTrashItem(t.deletedAt, purgeDays)),
    shortcuts: data.shortcuts.filter(
      (s) => !isExpiredTrashItem(s.deletedAt, purgeDays)
    ),
    attachments: data.attachments.filter(
      (a) => !isExpiredTrashItem(a.deletedAt, purgeDays)
    ),
    reminders: (data.reminders ?? []).filter(
      (r) => !isExpiredTrashItem(r.deletedAt, purgeDays)
    ),
  };
}
