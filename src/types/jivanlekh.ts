export type SyncProviderId =
  | 'gdrive'
  | 'dropbox'
  | 'webdav'
  | 'local_folder'
  | 'mega'
  | 's3'
  | 'none';

export type ConcreteProviderId = Exclude<SyncProviderId, 'none'>;
export type BackupDestinationId = 'local_device' | ConcreteProviderId;

export type NoteColorId =
  | 'red'
  | 'orange'
  | 'yellow'
  | 'green'
  | 'blue'
  | 'purple'
  | 'gray';

export interface NoteRevision {
  id: string;
  title: string;
  content: string;
  savedAt: string;
}

export interface EncryptedVaultEnvelope {
  v?: 1 | 2;
  alg: 'XCHACHA20-POLY1305' | 'AES-256-GCM';
  kdf: 'PBKDF2-SHA256' | 'HKDF-SHA256';
  iterations?: number;
  salt: string;
  iv: string;
  aad?: string;
  ciphertext: string;
}

export interface SensitiveNotePayload {
  title: string;
  content: string;
  tags: string[];
  attributes?: NoteAttribute[];
  revisions?: NoteRevision[];
}

export type NotePaperStyle =
  | 'plain'
  | 'ruled'
  | 'cornell'
  | 'legal'
  | 'dots'
  | 'grid'
  | 'engineering'
  | 'isometric';

export interface NoteAttribute {
  id: string;
  kind: 'label' | 'relation';
  key: string;
  value: string;
  promoted?: boolean;
  fieldType?: 'text' | 'number' | 'date' | 'checkbox' | 'url' | 'relation';
}

export interface SavedSearchItem {
  id: string;
  label: string;
  query: string;
}

export type NoteKind = 'note' | 'journal';
export type JournalEntryType = 'journal' | 'quick' | 'ops';
export type JournalMoodId = 'happy' | 'calm' | 'neutral' | 'low' | 'stressed';
export type OpsStatus = 'Done' | 'Failed' | 'Rolled back' | 'Info';

export interface TaskLinkV1 {
  v: 1;
  idempotencyKey: string;
  title: string;
  kind: 'task' | 'event';
  dueDate?: string; // YYYY-MM-DD
  dueTime?: string; // HH:mm
  start?: string; // HH:mm
  end?: string; // HH:mm
  sentAt: string; // ISO
  updatedAt: string; // ISO
}

export interface NoteItem {
  id: string;
  title: string;
  content: string;
  notebookId: string | null;
  clonedNotebookIds?: string[];
  attributes?: NoteAttribute[];
  taskLinks?: Record<string, TaskLinkV1>;
  vimMode?: boolean;
  dayDate?: string | null;
  /** Note kind: normal note (default) or journal entry. */
  kind?: NoteKind;
  /** Local calendar day internal key (YYYY-MM-DD, never UTC). */
  dateKey?: string | null;
  /** Local wall-clock time (HH:mm, 24h internal; displayed via formatTime). */
  time?: string | null;
  /** Journal entry subtype. */
  entryType?: JournalEntryType | null;
  /** Optional journal mood (additive; null/undefined when unset). */
  mood?: JournalMoodId | null;
  /** Optional ops log fields (when entryType === 'ops'). */
  opsDevice?: string | null;
  opsTicket?: string | null;
  opsStatus?: OpsStatus | null;
  workspaceId?: string | null;
  tags: string[];
  pinned: boolean;
  favorite?: boolean;
  color?: NoteColorId | null;
  paperStyle?: NotePaperStyle;
  wordGoal?: number | null;
  locked?: boolean;
  encryptedContent?: EncryptedVaultEnvelope | null;
  encryptedPayload?: EncryptedVaultEnvelope | null;
  contentDigest?: string | null;
  revisions?: NoteRevision[];
  sortIndex?: number;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
  unreadable?: boolean;
  unreadableError?: string | null;
  importBatchId?: string | null;
  importedAt?: string | null;
  importedSourceId?: string | null;
  importedContentHash?: string | null;
}

export interface ReminderItem {
  id: string;
  title: string;
  noteId: string | null;
  dueAt: string;
  repeat: 'none' | 'daily' | 'weekly' | 'monthly';
  completed: boolean;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
}

export type NotebookCoverPatternId =
  | 'none'
  | 'checks'
  | 'waves'
  | 'hearts'
  | 'stripes'
  | 'dots';

export interface NotebookItem {
  id: string;
  name: string;
  description: string;
  iconId?: string;
  iconColor?: string;
  coverId?: string | null;
  coverPattern?: NotebookCoverPatternId | null;
  workspaceId?: string | null;
  isDefault?: boolean;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
  importBatchId?: string | null;
  importedAt?: string | null;
}

export interface WorkspaceSpaceItem {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
}

export interface TagItem {
  id: string;
  name: string;
  color?: string;
  iconId?: string;
  pinned?: boolean;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
  importBatchId?: string | null;
  importedAt?: string | null;
}

export interface ShortcutItem {
  id: string;
  targetType: 'note' | 'notebook' | 'tag';
  targetId: string;
  label: string;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
}

export interface AttachmentMeta {
  id: string;
  noteId: string;
  filename: string;
  mimeType: string;
  size: number;
  dataUrl?: string;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
  importBatchId?: string | null;
  importedAt?: string | null;
}

export type AppLogoId =
  | 'orange-cream'
  | 'dark-mode'
  | 'emerald-green'
  | 'ocean-teal'
  | 'royal-blue'
  | 'ruby-crimson';

export type NoteIndicatorStyleId = 1 | 2 | 3 | 4 | 5 | 6;

export interface WorkspaceSettings {
  id: string;
  theme: 'light' | 'dark';
  themePresetId?: string;
  skinId?:
    | 'warm-cream'
    | 'emerald-classic'
    | 'monochrome-red'
    | 'minimal'
    | 'funky-stitch'
    | 'cherry'
    | 'berry'
    | 'blue';
  themeMode?: 'light' | 'dark' | 'amoled';
  headingFont?: 'sans' | 'serif';
  stitchLevel?: 'off' | 'where-it-fits' | 'everywhere';
  performanceMode?: 'auto' | 'on' | 'off';
  customAccentColor?: string | null;
  appLogoId?: AppLogoId;
  activeWorkspaceId?: string;
  compactNoteList?: boolean;
  indicatorStyle?: NoteIndicatorStyleId;
  chipStyleMigratedV2?: boolean;
  chipStyleMigratedV3?: boolean;
  noteSortBy?: 'updated' | 'created' | 'title';
  noteSortDirection?: 'asc' | 'desc';
  notebookViewMode?: 'covers' | 'icons';
  readOnlyByDefault?: boolean;
  autoRelockSeconds?: number;
  defaultHomepage?: 'all_notes' | 'favorites' | 'reminders';
  dateFormat?: '12h' | '24h';
  dateDisplayFormat?: 'DD-MM-YYYY' | 'MM-DD-YYYY' | 'YYYY-MM-DD';
  listDateStyle?: 'DD-MON' | 'DD-MM';
  defaultTitleFormat?: string;
  defaultEditorMode?: 'blocks' | 'markdown';
  editorFontFamily?: 'sans' | 'display' | 'serif' | 'mono';
  editorFontSize?: number;
  editorLineHeight?: number;
  editorTextAlign?: 'left' | 'center' | 'right';
  focusDimUnfocused?: boolean;
  spellCheck?: boolean;
  vimModeEnabled?: boolean;
  customDictionary?: string[];
  hideNoteTitle?: boolean;
  privacyMode?: boolean;
  /** Show the "On This Day" card on the Journal page (defaults to true). */
  showOnThisDay?: boolean;
  notificationsEnabled?: boolean;
  appLockEnabled?: boolean;
  /** Legacy plaintext PIN — automatically migrated to appLockPinHash on startup and stripped before sync/backup. */
  appLockPin?: string;
  /** Device-only salted PBKDF2-SHA256 PIN hash — never synced or backed up. */
  appLockPinHash?: AppLockPinHash | null;
  maxRevisionHistory?: number;
  pdfOpenMode?: 'ask' | 'system_default' | 'android_intent' | 'google_viewer';
  savedSearches?: SavedSearchItem[];
  jivanosOrigin?: string;
  autoPurgeDays: number;
  updatedAt: string;
}

export interface AppLockPinHash {
  alg: 'PBKDF2-SHA256';
  iterations: number;
  salt: string;
  hash: string;
}

export interface SyncConflictRecord {
  id: string;
  noteId: string;
  title: string;
  conflictCopyId: string;
  detectedAt: string;
  reason: string;
}

export interface JivanlekhWorkspaceData {
  schemaVersion?: number;
  notes: NoteItem[];
  notebooks: NotebookItem[];
  workspaces?: WorkspaceSpaceItem[];
  tags: TagItem[];
  shortcuts: ShortcutItem[];
  attachments: AttachmentMeta[];
  reminders?: ReminderItem[];
  settings: WorkspaceSettings;
  conflicts: SyncConflictRecord[];
}

export type SyncIntervalMinutes = 1 | 2 | 5 | 15 | 30 | 60;
export type NetworkPreference = 'any' | 'wifi_only';
export type BackupIntervalId = '6h' | '12h' | '24h' | '48h' | '7d' | 'manual';

export interface SyncKeyCheckValue {
  iv: string;
  ciphertext: string;
}

export interface SyncRulesConfig {
  activeProvider: SyncProviderId;
  autoSyncOnEdit: boolean;
  intervalMinutes: SyncIntervalMinutes;
  network: NetworkPreference;
  syncEncryptionEnabled?: boolean;
  syncPassphraseHint?: string;
  /** Random base64 salt generated once when sync encryption is first enabled or adopted from remote sync bundle. */
  syncSalt?: string | null;
  /** Encrypted verification token ('jivanlekh-sync-key-check-v1') verifying the derived sync key matches this vault. */
  syncKeyCheck?: SyncKeyCheckValue | null;
}

export interface BackupRulesConfig {
  enabledDestinations: BackupDestinationId[];
  localFolderPath: string;
  schedule: BackupIntervalId;
  dailyTime: string; // HH:mm
  onlyIfChanged: boolean;
  encryptionEnabled: boolean;
  encryptionPasswordHint?: string;
  network: NetworkPreference;
  onlyWhileCharging: boolean;
  lastContentHash?: string | null;
  lastBackupAt?: string | null;
  nextScheduledBackupAt?: string | null;
}

export interface ProviderCredentials {
  accountLabel?: string;
  accessToken?: string;
  webdavUrl?: string;
  username?: string;
  password?: string;
  folderName?: string;
  endpoint?: string;
  bucket?: string;
  region?: string;
  accessKeyId?: string;
  secretAccessKey?: string;
}

export interface ProviderConnectionState {
  id: ConcreteProviderId;
  connected: boolean;
  accountLabel?: string;
  lastSyncedAt?: string | null;
  lastBackupAt?: string | null;
  lastBackupFilename?: string | null;
  lastError?: string | null;
  credentials?: ProviderCredentials;
}

export interface BackupFeedbackState {
  kind: 'success' | 'warning' | 'error';
  message: string;
  destinationId: BackupDestinationId;
  needsGoogleReconnect?: boolean;
  timestamp: string;
}

export interface RemoteVaultMeta {
  hash: string;
  timestamp: string;
}

export interface BackupSnapshotRecord {
  id: string;
  destinationId: BackupDestinationId;
  filename: string; // JivanLekh-backup-DD-MM-YYYY-HHmm.json (legacy YYYY-MM-DD also recognized)
  createdAt: string;
  contentHash: string;
  encrypted: boolean;
  itemCount: number;
  sizeBytes: number;
  /** Legacy inline fields only kept optional for reading pre-migration records; never persisted to localStorage. */
  payloadJson?: string;
  encryptedEnvelope?: EncryptedVaultEnvelope;
}

export interface BackupSnapshotResult {
  record: BackupSnapshotRecord;
  snapshotStorageWarning?: string;
}

export type ActiveNavSection =
  | 'all_notes'
  | 'favorites'
  | 'reminders'
  | 'notebook'
  | 'tag'
  | 'color'
  | 'notebooks_manager'
  | 'tags_manager'
  | 'knowledge_graph'
  | 'journal'
  | 'day_notes'
  | 'bin'
  | 'sync_backup'
  | 'settings';

export type SyncRuntimeStatus =
  | 'idle'
  | 'syncing'
  | 'synced'
  | 'error'
  | 'paused';
