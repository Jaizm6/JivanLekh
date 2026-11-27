export type SyncProviderId =
  | 'jivanlekh_cloud'
  | 'gdrive'
  | 'dropbox'
  | 'telegram'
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
  alg: 'AES-256-GCM';
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  salt: string;
  iv: string;
  ciphertext: string;
}

export interface NoteItem {
  id: string;
  title: string;
  content: string;
  notebookId: string | null;
  workspaceId?: string | null;
  tags: string[];
  pinned: boolean;
  favorite?: boolean;
  color?: NoteColorId | null;
  locked?: boolean;
  encryptedContent?: EncryptedVaultEnvelope | null;
  revisions?: NoteRevision[];
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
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

export interface NotebookItem {
  id: string;
  name: string;
  description: string;
  workspaceId?: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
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
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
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
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
}

export interface WorkspaceSettings {
  id: string;
  theme: 'light' | 'dark';
  themePresetId?: string;
  activeWorkspaceId?: string;
  compactNoteList?: boolean;
  readOnlyByDefault?: boolean;
  autoRelockSeconds?: number;
  defaultHomepage?: 'all_notes' | 'favorites' | 'reminders';
  dateFormat?: '12h' | '24h';
  dateDisplayFormat?: 'DD-MM-YYYY' | 'MM-DD-YYYY' | 'YYYY-MM-DD';
  defaultTitleFormat?: string;
  defaultEditorMode?: 'blocks' | 'markdown';
  editorFontFamily?: 'sans' | 'display' | 'serif' | 'mono';
  editorFontSize?: number;
  editorLineHeight?: number;
  editorTextAlign?: 'left' | 'center' | 'right';
  spellCheck?: boolean;
  customDictionary?: string[];
  hideNoteTitle?: boolean;
  privacyMode?: boolean;
  notificationsEnabled?: boolean;
  appLockEnabled?: boolean;
  appLockPin?: string;
  autoPurgeDays: number;
  updatedAt: string;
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

export interface SyncRulesConfig {
  activeProvider: SyncProviderId;
  autoSyncOnEdit: boolean;
  intervalMinutes: SyncIntervalMinutes;
  network: NetworkPreference;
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
  botToken?: string;
  chatId?: string;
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
  lastError?: string | null;
  credentials?: ProviderCredentials;
}

export interface BackupSnapshotRecord {
  id: string;
  destinationId: BackupDestinationId;
  filename: string; // Jivanlekh-backup-YYYY-MM-DD-HHmm.json
  createdAt: string;
  contentHash: string;
  encrypted: boolean;
  itemCount: number;
  sizeBytes: number;
  payloadJson?: string;
  encryptedEnvelope?: EncryptedVaultEnvelope;
}

export interface LocalProReceipt {
  plan: 'monthly' | 'yearly';
  method: 'upi' | 'card' | 'license';
  referenceId: string;
  activatedAt: string;
  expiresAt: string;
}

export interface OwnerGatewayConfig {
  merchantUpiId: string;
  merchantName: string;
  razorpayUrl: string;
  stripeUrl: string;
  lemonSqueezyUrl: string;
}

export interface JivanlekhCloudMeta {
  cloudOptInConnected: boolean;
  trialExplicitlyActivated: boolean;
  trialStartedAt?: string | null;
  trialExpiresAt?: string | null;
  localProReceipt: LocalProReceipt | null;
  ownerGateway: OwnerGatewayConfig;
}

export type ActiveNavSection =
  | 'all_notes'
  | 'favorites'
  | 'reminders'
  | 'notebook'
  | 'tag'
  | 'color'
  | 'bin'
  | 'sync_backup'
  | 'settings';

export type SyncRuntimeStatus =
  | 'idle'
  | 'syncing'
  | 'synced'
  | 'error'
  | 'paused';
