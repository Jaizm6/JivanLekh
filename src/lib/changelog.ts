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
          'Removed the legacy Jivanlekh Cloud provider and added safe one-time migration to Google Drive.',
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
