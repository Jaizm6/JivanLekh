/**
 * Single source of truth for every page, dock tab, full-screen view, and
 * settings subpage in JivanLekh Next (PART 7J).
 *
 * Every registered entry MUST render the shared `PageHeader` component inside
 * the sticky app-shell top bar (enforced by the route-registry test).
 */

import type { ActiveNavSection } from '../types/jivanlekh';
import type { SettingsSectionId } from '../components/SettingsView';

/** Canonical single-row sticky header bar height across all pages (px). */
export const PAGE_HEADER_HEIGHT_PX = 48;

export interface PageRegistryEntry {
  id: string;
  label: string;
  kind: 'top_level' | 'dock_tab' | 'subpage' | 'settings_subpage';
  /** Repo-relative component file path checked by the route-registry guard test. */
  componentPath: string;
  usesSharedShellSlot: boolean;
  /** True when the shell displays a Back button to the left of the title. */
  showsBackButton: boolean;
}

export const SETTINGS_SUBPAGE_TITLES: Record<SettingsSectionId, string> = {
  appearance: 'Display & Appearance',
  editor: 'Editor',
  behaviour: 'Behaviour',
  notifications: 'Notifications',
  backup_sync: 'Backup & Sync',
  importer: 'Import Notes',
  security: 'Privacy & Security',
  help_legal: 'Help & Shortcuts',
  about: 'About',
  about_privacy: 'Privacy Policy',
  about_notices: 'Open source notices',
  about_changelog: 'Changelog',
  about_perf: 'Performance diagnostics',
  about_diagnostics: 'Diagnostics',
};

export const PAGE_REGISTRY: readonly PageRegistryEntry[] = [
  // Primary workspace & dock tabs (rendered in NoteList)
  { id: 'all_notes', label: 'Notes', kind: 'top_level', componentPath: 'src/components/NoteList.tsx', usesSharedShellSlot: true, showsBackButton: false },
  { id: 'dock_notebooks', label: 'Notebooks', kind: 'dock_tab', componentPath: 'src/components/NoteList.tsx', usesSharedShellSlot: true, showsBackButton: true },
  { id: 'dock_tags', label: 'Tags', kind: 'dock_tab', componentPath: 'src/components/NoteList.tsx', usesSharedShellSlot: true, showsBackButton: true },
  { id: 'dock_calendar', label: 'Calendar', kind: 'dock_tab', componentPath: 'src/components/NoteList.tsx', usesSharedShellSlot: true, showsBackButton: true },
  { id: 'favorites', label: 'Starred', kind: 'subpage', componentPath: 'src/components/NoteList.tsx', usesSharedShellSlot: true, showsBackButton: true },
  { id: 'notebook', label: 'Notebook', kind: 'subpage', componentPath: 'src/components/NoteList.tsx', usesSharedShellSlot: true, showsBackButton: true },
  { id: 'tag', label: 'Tag', kind: 'subpage', componentPath: 'src/components/NoteList.tsx', usesSharedShellSlot: true, showsBackButton: true },
  { id: 'color', label: 'Color', kind: 'subpage', componentPath: 'src/components/NoteList.tsx', usesSharedShellSlot: true, showsBackButton: true },

  // Secondary / full-screen lazy-loaded pages
  { id: 'journal', label: 'Journal', kind: 'subpage', componentPath: 'src/components/JournalView.tsx', usesSharedShellSlot: true, showsBackButton: true },
  { id: 'day_notes', label: 'Journal', kind: 'subpage', componentPath: 'src/components/JournalView.tsx', usesSharedShellSlot: true, showsBackButton: true },
  { id: 'reminders', label: 'Reminders', kind: 'subpage', componentPath: 'src/components/RemindersView.tsx', usesSharedShellSlot: true, showsBackButton: true },
  { id: 'sync_backup', label: 'Sync & Backup', kind: 'subpage', componentPath: 'src/components/SyncBackupPanel.tsx', usesSharedShellSlot: true, showsBackButton: true },
  { id: 'bin', label: 'Bin', kind: 'subpage', componentPath: 'src/components/TrashBinView.tsx', usesSharedShellSlot: true, showsBackButton: true },
  { id: 'notebooks_manager', label: 'Notebooks', kind: 'subpage', componentPath: 'src/components/NotebooksTagsManagerView.tsx', usesSharedShellSlot: true, showsBackButton: true },
  { id: 'tags_manager', label: 'Tags', kind: 'subpage', componentPath: 'src/components/NotebooksTagsManagerView.tsx', usesSharedShellSlot: true, showsBackButton: true },
  { id: 'knowledge_graph', label: 'Links & Graph', kind: 'subpage', componentPath: 'src/components/KnowledgeGraphView.tsx', usesSharedShellSlot: true, showsBackButton: true },
  { id: 'settings', label: 'Settings', kind: 'subpage', componentPath: 'src/components/SettingsView.tsx', usesSharedShellSlot: true, showsBackButton: true },

  // Settings subpages (all rendered via shared PageHeader in SettingsView)
  ...(Object.entries(SETTINGS_SUBPAGE_TITLES) as Array<[SettingsSectionId, string]>).map(
    ([id, label]): PageRegistryEntry => ({
      id: `settings_${id}`,
      label,
      kind: 'settings_subpage',
      componentPath: 'src/components/SettingsView.tsx',
      usesSharedShellSlot: true,
      showsBackButton: true,
    })
  ),
];

/**
 * Returns the instant shell title used during lazy-chunk Suspense loading
 * so the header never shifts or disappears while a route loads.
 */
export function resolveShellPageHeaderTitle(
  activeSection: ActiveNavSection,
  settingsSubSection?: SettingsSectionId | null
): string {
  switch (activeSection) {
    case 'journal':
    case 'day_notes':
      return 'Journal';
    case 'reminders':
      return 'Reminders';
    case 'sync_backup':
      return 'Sync & Backup';
    case 'bin':
      return 'Bin';
    case 'notebooks_manager':
      return 'Notebooks';
    case 'tags_manager':
      return 'Tags';
    case 'knowledge_graph':
      return 'Links & Graph';
    case 'settings':
      return settingsSubSection
        ? SETTINGS_SUBPAGE_TITLES[settingsSubSection]
        : 'Settings';
    default:
      return 'Notes';
  }
}
