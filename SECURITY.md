# Security Policy

## Reporting a Vulnerability

If you believe you have found a security vulnerability in JivanLekh-Next, please report it privately rather than opening a public issue.

1. Use **GitHub Security Advisories** (**Security → Advisories → Report a vulnerability**) on the repository if enabled.
2. If private advisories are not available, open a minimal issue asking for a private contact channel without posting exploit details, proof-of-concept payloads, or sensitive information publicly.

Please include as much of the following as you can:

- A clear description of the issue and affected files or features
- Steps to reproduce the issue (or a minimal proof of concept)
- The app version and environment (browser, OS, or desktop/Android build)
- Any suggested mitigation or fix, if you have one

## What to Expect

- Maintainers will review reports on a best-effort basis and aim to acknowledge receipt within 7 days.
- Please allow reasonable time for investigation and a fix before disclosing details publicly.
- If a fix is released, we will describe the issue in the release notes and credit the reporter if they wish.

## Scope & Known Limitations

- JivanLekh-Next is a local-first application that stores notes on the user's device.
- Unlocked notes are sealed in browser storage with a device key stored alongside the data on the same device; this limits casual inspection of storage but does not protect against someone with full access to the device or browser profile.
- Note vault locks and encrypted backups use XChaCha20-Poly1305 with PBKDF2-SHA256 (600,000 iterations), and optional sync encryption uses AES-256-GCM with PBKDF2-SHA256 (600,000 iterations).
- For additional details, see [PRIVACY.md](./PRIVACY.md).
