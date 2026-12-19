import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { APP_LICENSE, APP_LICENSE_NOTICE } from '../appConfig';
import { THIRD_PARTY_NOTICES } from '../thirdPartyNotices';

function collectFiles(dir: string, predicate?: (filePath: string) => boolean): string[] {
  if (!fs.existsSync(dir)) return [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const results: string[] = [];
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFiles(fullPath, predicate));
    } else if (entry.isFile() && (!predicate || predicate(fullPath))) {
      results.push(fullPath);
    }
  }
  return results;
}

const STANDARD_MIT_LICENSE = `MIT License

Copyright (c) 2026 Jaizm6 and contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`;

describe('Step 8: legal, font self-hosting, and accurate claims checks', () => {
  it('(a) index.html and all CSS files contain no external http(s):// resource links', () => {
    const rootDir = process.cwd();
    const indexHtmlPath = path.join(rootDir, 'index.html');
    const cssFiles = collectFiles(
      path.join(rootDir, 'src'),
      (filePath) => filePath.endsWith('.css')
    );

    const filesToCheck = [indexHtmlPath, ...cssFiles];
    const externalLinkRegex = /https?:\/\/[^\s"'()<>]+/gi;
    const violations: string[] = [];

    for (const filePath of filesToCheck) {
      const content = fs.readFileSync(filePath, 'utf8');
      const matches = content.match(externalLinkRegex);
      if (matches && matches.length > 0) {
        for (const match of matches) {
          violations.push(`${path.relative(rootDir, filePath)} -> ${match}`);
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it('(b) THIRD_PARTY_NOTICES.md includes every production dependency from package.json', () => {
    const rootDir = process.cwd();
    const pkgJson = JSON.parse(
      fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8')
    ) as { dependencies?: Record<string, string> };
    const noticesPath = path.join(rootDir, 'THIRD_PARTY_NOTICES.md');
    expect(fs.existsSync(noticesPath)).toBe(true);

    const noticesText = fs.readFileSync(noticesPath, 'utf8');
    const prodDeps = Object.keys(pkgJson.dependencies ?? {});
    expect(prodDeps.length).toBeGreaterThan(0);

    const missing = prodDeps.filter(
      (dep) => !noticesText.includes(`\`${dep}\``)
    );
    expect(missing).toEqual([]);
  });

  it('(c) user-facing source files contain no exaggerated security claims', () => {
    const rootDir = process.cwd();
    const filesToScan = [
      path.join(rootDir, 'index.html'),
      path.join(rootDir, 'public', 'manifest.webmanifest'),
      ...collectFiles(
        path.join(rootDir, 'src'),
        (filePath) => !filePath.includes(`${path.sep}__tests__${path.sep}`)
      ),
    ];

    const forbiddenPhrases = ['military' + '-grade', 'un' + 'hackable'];
    const violations: string[] = [];

    for (const filePath of filesToScan) {
      if (!fs.existsSync(filePath)) continue;
      const content = fs.readFileSync(filePath, 'utf8').toLowerCase();
      for (const phrase of forbiddenPhrases) {
        if (content.includes(phrase)) {
          violations.push(`${path.relative(rootDir, filePath)} -> ${phrase}`);
        }
      }
    }

    expect(violations).toEqual([]);
  });
});

describe('Step 8b: license, dependency hygiene, asset cleanup, and neutral provider logos', () => {
  it('(a) LICENSE is the standard MIT text and matches package.json and APP_LICENSE', () => {
    const rootDir = process.cwd();
    const licensePath = path.join(rootDir, 'LICENSE');
    expect(fs.existsSync(licensePath)).toBe(true);

    const licenseText = fs.readFileSync(licensePath, 'utf8').replace(/\r\n/g, '\n').trim();
    expect(licenseText).toBe(STANDARD_MIT_LICENSE);

    const pkgJson = JSON.parse(
      fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8')
    ) as { license?: string; private?: boolean };
    expect(pkgJson.license).toBe('MIT');
    expect(pkgJson.private).toBe(true);
    expect(APP_LICENSE).toBe('MIT');
    expect(APP_LICENSE_NOTICE).toBe('License: MIT (see LICENSE)');
  });

  it('(b) package.json dependencies contains none of the known build-tool or dev-only names', () => {
    const rootDir = process.cwd();
    const pkgJson = JSON.parse(
      fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8')
    ) as { dependencies?: Record<string, string> };
    const prodDeps = Object.keys(pkgJson.dependencies ?? {});

    const forbiddenBuildTools = [
      'eslint',
      'vite',
      '@vitejs/plugin-react',
      '@tailwindcss/vite',
      'tailwindcss',
      'autoprefixer',
      'esbuild',
      'rolldown',
      'tsx',
      'dotenv',
      'typescript',
      'vitest',
      'jsdom',
      'fake-indexeddb',
    ];

    const offending = prodDeps.filter(
      (dep) => forbiddenBuildTools.includes(dep) || dep.startsWith('@types/')
    );
    expect(offending).toEqual([]);
  });

  it('(c) no clip_*.jpg or unreferenced jivanlekh-logo.svg exists under public/', () => {
    const rootDir = process.cwd();
    const publicDir = path.join(rootDir, 'public');
    const publicFiles = collectFiles(publicDir);

    const clipJpgs = publicFiles.filter((filePath) =>
      /^clip_.*\.jpg$/i.test(path.basename(filePath))
    );
    expect(clipJpgs).toEqual([]);
    expect(fs.existsSync(path.join(publicDir, 'jivanlekh-logo.svg'))).toBe(false);
  });

  it('(d) ProviderLogos.tsx contains no inline <svg brand marks', () => {
    const rootDir = process.cwd();
    const providerLogosPath = path.join(rootDir, 'src', 'components', 'ProviderLogos.tsx');
    const source = fs.readFileSync(providerLogosPath, 'utf8');
    expect(source).not.toMatch(/<svg\b/i);
  });

  it('(e) THIRD_PARTY_NOTICES.md and in-app THIRD_PARTY_NOTICES cover every entry in dependencies', () => {
    const rootDir = process.cwd();
    const pkgJson = JSON.parse(
      fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8')
    ) as { dependencies?: Record<string, string> };
    const prodDeps = Object.keys(pkgJson.dependencies ?? {});

    const noticesText = fs.readFileSync(path.join(rootDir, 'THIRD_PARTY_NOTICES.md'), 'utf8');
    const missingFromMd = prodDeps.filter((dep) => !noticesText.includes(`\`${dep}\``));
    expect(missingFromMd).toEqual([]);

    const noticeNames = new Set(THIRD_PARTY_NOTICES.map((entry) => entry.name));
    const missingFromInApp = prodDeps.filter((dep) => !noticeNames.has(dep));
    expect(missingFromInApp).toEqual([]);
  });

  it('(f) package.json version, APP_VERSION, CHANGELOG.md, and in-app changelog match', async () => {
    const rootDir = process.cwd();
    const pkgJson = JSON.parse(
      fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8')
    ) as { version?: string };
    const { APP_VERSION } = await import('../appConfig');
    const { CHANGELOG_RELEASES } = await import('../changelog');

    expect(pkgJson.version).toBe(APP_VERSION);
    expect(fs.existsSync(path.join(rootDir, 'CHANGELOG.md'))).toBe(true);
    const changelogMd = fs.readFileSync(path.join(rootDir, 'CHANGELOG.md'), 'utf8');
    expect(changelogMd).toContain(`## [${APP_VERSION}]`);
    expect(CHANGELOG_RELEASES[0]?.version).toBe(APP_VERSION);
  });
});

describe('Step 8c: single lockfile, CI npm ci hygiene, and single version source', () => {
  it('(a) repo requires package-lock.json, forbids yarn.lock/pnpm-lock.yaml, and ignores bun.lock', () => {
    const rootDir = process.cwd();
    expect(fs.existsSync(path.join(rootDir, 'package-lock.json'))).toBe(true);

    const forbiddenLockfiles = ['yarn.lock', 'pnpm-lock.yaml', 'npm-shrinkwrap.json'];
    const presentForbidden = forbiddenLockfiles.filter((name) =>
      fs.existsSync(path.join(rootDir, name))
    );
    expect(presentForbidden).toEqual([]);

    const gitignoreLines = fs
      .readFileSync(path.join(rootDir, '.gitignore'), 'utf8')
      .split(/\r?\n/)
      .map((line) => line.trim());
    expect(gitignoreLines).toContain('bun.lock');
  });

  it('(b) CI workflow files use npm ci and do not use npm install', () => {
    const rootDir = process.cwd();
    const workflowsDir = path.join(rootDir, '.github', 'workflows');
    const workflowFiles = collectFiles(
      workflowsDir,
      (filePath) => filePath.endsWith('.yml') || filePath.endsWith('.yaml')
    );
    expect(workflowFiles.length).toBeGreaterThan(0);

    for (const filePath of workflowFiles) {
      const content = fs.readFileSync(filePath, 'utf8');
      expect(content).toContain('npm ci');
      expect(content).not.toMatch(/\bnpm\s+install\b/i);
    }
  });

  it('(c) About version (APP_VERSION) matches package.json version without hardcoding', async () => {
    const rootDir = process.cwd();
    const pkgJson = JSON.parse(
      fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8')
    ) as { version: string };
    const { APP_VERSION } = await import('../appConfig');

    expect(APP_VERSION).toBe(pkgJson.version);

    const appConfigSource = fs.readFileSync(
      path.join(rootDir, 'src', 'lib', 'appConfig.ts'),
      'utf8'
    );
    expect(appConfigSource).not.toContain(pkgJson.version);
    expect(appConfigSource).toContain('__APP_VERSION__');

    const settingsSource = fs.readFileSync(
      path.join(rootDir, 'src', 'components', 'SettingsView.tsx'),
      'utf8'
    );
    expect(settingsSource).toContain('v{APP_VERSION}');
    expect(settingsSource).toContain('`${APP_NAME} v${APP_VERSION}`');
    expect(settingsSource).not.toContain(pkgJson.version);
  });
});
