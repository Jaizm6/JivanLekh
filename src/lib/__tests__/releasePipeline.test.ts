import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const rootDir = process.cwd();

function readRoot(relPath: string): string {
  return fs.readFileSync(path.join(rootDir, relPath), 'utf8');
}

describe('Part 3: Release pipeline hardening & static security checks', () => {
  it('workflow contains no hardcoded fallback passwords, keygen, rolling latest delete, or npx --yes', () => {
    const wf = readRoot('.github/workflows/build-native-apps.yml');
    expect(wf).not.toContain('jivanlekh123');
    expect(wf).not.toContain('keytool -genkeypair');
    expect(wf).not.toContain('gh release delete');
    expect(wf).not.toContain('npx --yes');
    expect(wf).not.toContain('_npx');
  });

  it('workflow top-level permissions are read-only and contents: write is restricted to publish-release', () => {
    const wf = readRoot('.github/workflows/build-native-apps.yml');
    const [beforeJobs, jobsSection] = wf.split(/\njobs:\s*\n/);
    expect(beforeJobs).toMatch(/^permissions:\s*\n\s+contents:\s*read\s*$/m);
    expect(beforeJobs).not.toMatch(/contents:\s*write/);

    const writeMatches = jobsSection.match(/contents:\s*write/g) ?? [];
    expect(writeMatches.length).toBe(1);

    const publishIdx = jobsSection.indexOf('publish-release:');
    const writeIdx = jobsSection.indexOf('contents: write');
    expect(publishIdx).toBeGreaterThan(-1);
    expect(writeIdx).toBeGreaterThan(publishIdx);
  });

  it('release publishing is gated on v* tags, never attaches debug APKs, and uses RUNNER_TEMP + env: signing', () => {
    const wf = readRoot('.github/workflows/build-native-apps.yml');
    expect(wf).toContain('ANDROID_KEYSTORE_BASE64');
    expect(wf).toContain('ANDROID_KEYSTORE_PASSWORD');
    expect(wf).toContain('ANDROID_KEY_ALIAS');
    expect(wf).toContain('ANDROID_KEY_PASSWORD');
    expect(wf).toContain('${RUNNER_TEMP}/release-keystore.jks');
    expect(wf).toContain('--ks-pass env:ANDROID_KEYSTORE_PASSWORD');
    expect(wf).toContain('--key-pass env:ANDROID_KEY_PASSWORD');
    expect(wf).not.toMatch(/--ks-pass\s+"?pass:/);
    expect(wf).not.toMatch(/--key-pass\s+"?pass:/);
    expect(wf).toContain('storepass:env ANDROID_KEYSTORE_PASSWORD');
    expect(wf).toContain('keypass:env ANDROID_KEY_PASSWORD');
    expect(wf).toContain('jarsigner -verify');
    expect(wf).toContain('retention-days: 7');
    expect(wf).toContain("startsWith(github.ref, 'refs/tags/v')");
    expect(wf).toContain('softprops/action-gh-release@3bb12739c298aeb8a4eeaf626c5b8d85266b0e65');
    expect(wf).toContain('compiled-artifacts/JivanLekh-Android-Universal-*.apk');
    expect(wf).toContain('compiled-artifacts/JivanLekh-Android-Bundle-*.aab');
    expect(wf).not.toContain('compiled-artifacts/*.apk');
    expect(wf).not.toMatch(/compiled-artifacts\/\*Debug\*\.apk\s*$/m);
  });

  it('Linux AppImage and deb matrix job is enabled on ubuntu-latest', () => {
    const wf = readRoot('.github/workflows/build-native-apps.yml');
    expect(wf).toMatch(/^\s+-\s+os:\s+ubuntu-latest\s*$/m);
    expect(wf).toContain('--linux AppImage deb');
    expect(wf).toContain('release/*.AppImage');
    expect(wf).toContain('release/*.deb');
  });

  it('pushes to main/master automatically build and publish named JivanLekh releases directly under GitHub Releases', () => {
    const wf = readRoot('.github/workflows/build-native-apps.yml');
    expect(wf).toContain("github.ref == 'refs/heads/main' || github.ref == 'refs/heads/master'");
    expect(wf).toContain('steps.check_signing.outputs.has_signing == \'true\'');
    expect(wf).toContain('TAG_NAME="v${APP_VERSION}"');
    expect(wf).toContain('REL_TITLE="JivanLekh ${TAG_NAME}"');
    expect(wf).toContain('target_commitish: ${{ github.sha }}');
    expect(wf).toContain('make_latest: true');
    expect(wf).toContain('prerelease: false');
    expect(wf).toContain('No release installer artifacts found to publish.');
  });

  it('Capacitor packages are exact-pinned 7.x devDependencies', () => {
    const pkg = JSON.parse(readRoot('package.json')) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    for (const name of ['@capacitor/core', '@capacitor/cli', '@capacitor/android']) {
      expect(pkg.dependencies?.[name]).toBeUndefined();
      const version = pkg.devDependencies?.[name];
      expect(version).toBeDefined();
      expect(version).toMatch(/^7\.\d+\.\d+$/);
    }
  });

  it('capacitor.config.json contains no secret values besides public OAuth client IDs', () => {
    const raw = readRoot('capacitor.config.json');
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const flatEntries: Array<[string, string]> = [];

    const walk = (obj: unknown, prefix = '') => {
      if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
        for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
          walk(v, prefix ? `${prefix}.${k}` : k);
        }
      } else if (typeof obj === 'string') {
        flatEntries.push([prefix, obj]);
      }
    };
    walk(parsed);

    const allowedIdKeys = new Set([
      'plugins.GoogleAuth.serverClientId',
      'plugins.GoogleAuth.androidClientId',
    ]);
    for (const [keyPath, value] of flatEntries) {
      expect(keyPath).not.toMatch(/secret|password|private|token|apikey/i);
      if (/clientId/i.test(keyPath)) {
        expect(allowedIdKeys.has(keyPath)).toBe(true);
        expect(value).toMatch(/\.apps\.googleusercontent\.com$/);
      }
      expect(value).not.toMatch(/GOCSPX-|AIza[0-9A-Za-z_-]{20,}|sk-[0-9A-Za-z]{20,}|ghp_[0-9A-Za-z]{20,}/);
    }
  });

  it('.gitignore ignores signing keystores, local properties, google-services.json, and bun.lock', () => {
    const lines = readRoot('.gitignore')
      .split(/\r?\n/)
      .map((l) => l.trim());
    for (const entry of [
      '*.jks',
      '*.keystore',
      'keystore.properties',
      'local.properties',
      'google-services.json',
      'bun.lock',
    ]) {
      expect(lines).toContain(entry);
    }
  });

  it('Electron main.cjs enables sandbox/contextIsolation, disables nodeIntegration, restricts openExternal to https:, and blocks off-origin navigation', () => {
    const main = readRoot('electron/main.cjs');
    expect(main).toContain('contextIsolation: true');
    expect(main).toContain('nodeIntegration: false');
    expect(main).toContain('sandbox: true');
    expect(main).toContain('setWindowOpenHandler');
    expect(main).toContain("return { action: 'deny' }");
    expect(main).not.toContain("return { action: 'allow' }");
    expect(main).toContain("on('will-navigate'");
    expect(main).toContain('event.preventDefault()');
    expect(main).toContain("protocol === 'https:'");
  });

  it('electron-builder.yml copyright and Android backup privacy notices are updated', () => {
    const eb = readRoot('electron-builder.yml');
    expect(eb).toContain('copyright: Copyright © 2026 Jaizm6 and contributors');

    const backupSentence =
      "On Android, the system's automatic app backup, if enabled in your phone settings, may copy this app's data, including the device key, to your Google account backup.";
    expect(readRoot('PRIVACY.md')).toContain(backupSentence);
    const settingsSrc = readRoot('src/components/SettingsView.tsx');
    expect(settingsSrc).toContain('automatic app backup, if enabled in your phone settings, may copy this app');
    expect(settingsSrc).toContain('including the device key, to your Google account backup.');
  });

  it('package metadata, Linux deb maintainer, Windows optional bindings recovery, and release date are configured', () => {
    const pkg = JSON.parse(readRoot('package.json')) as {
      description?: string;
      author?: { name?: string; email?: string };
    };
    expect(pkg.description && pkg.description.trim().length > 0).toBe(true);
    expect(pkg.author?.email && pkg.author.email.includes('@')).toBe(true);

    const eb = readRoot('electron-builder.yml');
    expect(eb).toMatch(/maintainer:\s*.+<[^>]+@[^>]+>/);

    const wf = readRoot('.github/workflows/build-native-apps.yml');
    expect(wf).toContain('const parents = ["rolldown", "esbuild", "@tailwindcss/oxide", "lightningcss"]');
    expect(wf).toContain('RELEASE_DATE=$(date -u +%d-%m-%Y)');
    expect(wf).toContain('- **Release Date**: ${releaseDate}');
  });

  it('resolve-version prevents overwriting existing GitHub Release tags and keeps version synchronized across all artifacts', () => {
    const wf = readRoot('.github/workflows/build-native-apps.yml');
    expect(wf).toContain('resolve-version:');
    expect(wf).toContain("git ls-remote --tags origin 'refs/tags/v*'");
    expect(wf).toContain('needs: [resolve-version]');
    expect(wf).toContain('needs: [resolve-version, build-android, build-desktop]');
    expect(wf).toContain('JIVANLEKH_BUILD_VERSION="${RESOLVED_APP_VERSION}" npm run build');
    expect(wf).toContain('-c.extraMetadata.version="${APP_VERSION}"');
    expect(wf).toContain('- **Commit**: \\`${shortSha}\\`');

    const pkg = JSON.parse(readRoot('package.json')) as { version: string };
    const lock = JSON.parse(readRoot('package-lock.json')) as {
      version: string;
      packages?: Record<string, { version?: string }>;
    };
    expect(lock.version).toBe(pkg.version);
    expect(lock.packages?.['']?.version).toBe(pkg.version);

    const viteCfg = readRoot('vite.config.ts');
    expect(viteCfg).toContain('JIVANLEKH_BUILD_VERSION');
  });
});
