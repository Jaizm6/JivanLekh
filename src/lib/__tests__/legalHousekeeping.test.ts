import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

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
