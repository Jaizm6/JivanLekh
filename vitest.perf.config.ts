import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vitest/config';

const pkg = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, 'package.json'), 'utf8')
) as { version: string };

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.perf.test.{ts,tsx}'],
    fileParallelism: false,
    maxWorkers: 1,
    pool: 'forks',
    isolate: true,
    sequence: {
      concurrent: false,
    },
  },
});
