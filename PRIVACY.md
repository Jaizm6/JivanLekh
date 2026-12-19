# Privacy & Security

- **No accounts, no analytics, no telemetry.** JivanLekh-Next does not require an account and sends no tracking, analytics, or telemetry data.
- **Notes stay on this device.** Your notes, notebooks, tags, and settings are stored locally in browser/device storage.
- **Data leaves this device only when you choose.** Data is transmitted only to sync or backup providers you explicitly connect (such as Google Drive, Dropbox, WebDAV, or a local folder).
- **Note vault locks & encrypted backups:** Individual locked notes and encrypted backups use **XChaCha20-Poly1305** with PBKDF2-SHA256 (600,000 iterations) using your passphrase (legacy AES-256-GCM envelopes remain readable).
- **Optional sync encryption:** When enabled, sync payloads are encrypted client-side with **AES-256-GCM** (PBKDF2-SHA256, 600,000 iterations) using your sync passphrase before leaving this device.
- **Local storage sealing:** Local notes are sealed with a device key stored on this device next to the data. This protects against casual reading of browser storage, but does **not** protect against someone with full access to this device or browser profile.
- **Android automatic backup:** On Android, the system's automatic app backup, if enabled in your phone settings, may copy this app's data, including the device key, to your Google account backup.
