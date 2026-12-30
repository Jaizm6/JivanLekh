export interface ChangelogRelease {
  version: string;
  date: string;
  sections: {
    heading: string;
    items: string[];
  }[];
}

export const CHANGELOG_RELEASES: ChangelogRelease[] = [
  {
    version: '3.4.14',
    date: '30-12-2026',
    sections: [
      {
        heading: 'Imports & Editor Polish',
        items: [
          'Improved Joplin (.jex) and other importers with proper record separation, attachment/image import, HTML-to-block cleanup, working note links with backlinks, duplicate prevention, undo import, and safe repair for imported notes.',
          'Made note boxes compact and replaced inline headers on all six drawing/diagram blocks with floating corner controls and cropped previews.',
          'Fixed the Jeevan Draw header palm icon to cleanly toggle canvas pan/drag mode and restore the previous tool.',
        ],
      },
      {
        heading: 'Build & Release Fixes',
        items: [
          'CI now automatically advances to the next unused patch tag when main/master is pushed without bumping package.json, keeping the GitHub Release version, date, source archives, Android APK/AAB, and desktop installers in sync.',
          'Synced package.json, package-lock.json, CHANGELOG.md, and in-app changelog to 3.4.14 (30-12-2026).',
        ],
      },
    ],
  },
  {
    version: '3.4.13',
    date: '29-12-2026',
    sections: [
      {
        heading: 'Storage & Stability',
        items: [
          'Moved workspace storage from localStorage to IndexedDB with verified automatic migration, fallback protection, close/background save safety, and persistent storage status in Settings.',
          'Fixed drawing preview sync across all six drawing block types and Zen mode, plus newer-note overwrite protection during backup restore.',
        ],
      },
      {
        heading: 'Build & Release Fixes',
        items: [
          'Fixed Windows CI missing native bindings (npm optional dependency bug) after npm ci.',
          'Added package description, author email, and Linux .deb maintainer metadata for electron-builder.',
          'Bumped version to 3.4.13 and added the DD-MM-YYYY release date to GitHub Release notes.',
        ],
      },
    ],
  },
  {
    version: '3.4.12',
    date: '25-12-2026',
    sections: [
      {
        heading: 'Automatic Native Builds & Direct Releases',
        items: [
          'Every push to main/master (as well as v* tags) now automatically builds and publishes Android (.apk / .aab), Windows (.exe installer & portable), and Linux (AppImage & .deb) directly under GitHub Releases as Latest.',
          'Release titles are clearly named (JivanLekh v3.4.12), with strict signing checks and no Debug APKs attached.',
        ],
      },
      {
        heading: 'Fixes & UX Improvements',
        items: [
          'Fixed Android and PWA system bar / safe-area insets so the header sits cleanly below the status bar.',
          'Improved side drawer swipe gestures with a left 30% thumb zone, vertical scroll preservation, and Android Back button support.',
          'Fixed the build parse error in motion utilities and synced package-lock.json for clean CI installs.',
        ],
      },
    ],
  },
  {
    version: '3.4.11',
    date: '2026-12-14',
    sections: [
      {
        heading: 'Native & Release Preparation',
        items: [
          'Synchronized version 3.4.11 across web, Windows (.exe installer & portable), Android (.apk / .aab), and GitHub Releases.',
          'Configured GitHub Actions to build Android APK and Windows EXE releases while Linux and macOS targets remain paused until stable.',
          'Added this in-app Changelog viewer and automatic GitHub Release notes.',
        ],
      },
      {
        heading: 'Free & Open Source Housekeeping',
        items: [
          'Made JivanLekh-Next completely free with no account, trial, or payment gates.',
          'Removed the legacy JivanLekh Cloud provider and added safe one-time migration to Google Drive.',
          'Released under the MIT License with self-hosted fonts, neutral provider icons, Privacy & Security disclosure, Open Source Notices, and Security Policy.',
        ],
      },
      {
        heading: 'Storage, Sync & Security Hardening',
        items: [
          'Isolated safety snapshots from backup slots and sealed safety snapshots at rest with the device master key.',
          'Added read-back verification on localStorage and IndexedDB writes plus strict device key persistence checks.',
          'Clarified exact encryption behavior: XChaCha20-Poly1305 for note locks and encrypted backups, and optional AES-256-GCM for sync encryption.',
        ],
      },
    ],
  },
];
