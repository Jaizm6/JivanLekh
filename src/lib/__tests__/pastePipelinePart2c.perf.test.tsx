// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import {
  PASTE_INSERT_SYNC_CHUNK_SIZE,
  parseClipboardPayloadAsync,
  parsePlainTextToPasteBlocks,
} from '../pastePipeline';

function buildMixedFixture(scale: number): string {
  const lines: string[] = [];
  const headings = Math.max(1, Math.round(100 * scale));
  const todos = Math.max(1, Math.round(1000 * scale));
  const bullets = Math.max(1, Math.round(500 * scale));
  const nums = Math.max(1, Math.round(500 * scale));
  const sections = Math.max(1, Math.round(10 * scale));
  const per = (n: number) => Math.max(1, Math.round(n / sections));

  for (let s = 0; s < sections; s += 1) {
    for (let h = 0; h < per(headings); h += 1) {
      lines.push(`## Section ${s}.${h} Network & Tasks`);
    }
    for (let t = 0; t < per(todos); t += 1) {
      const m = t % 6;
      if (m === 0) lines.push(`- [ ] Check switch port Gi0/${t} status and VLAN trunk`);
      else if (m === 1) lines.push(`- [x] Verified backup config for router R${t}`);
      else if (m === 2) lines.push(`☐ Buy patch cables cat6 qty ${t} from vendor`);
      else if (m === 3) lines.push(`[ ] Renew SSL cert for portal-${t}.example.com`);
      else if (m === 4) lines.push(`1. [ ] Audit firewall rule #${t} on DMZ edge`);
      else lines.push(`- [ ] ₹ ${150 + t} vendor tea & travel`);
    }
    for (let b = 0; b < per(bullets); b += 1) {
      lines.push(`- Bullet detail ${b} see [docs](https://example.com/${b})`);
    }
    for (let n = 0; n < per(nums); n += 1) {
      lines.push(`${n + 1}. Step ${n} run diagnostics check`);
    }
    lines.push('```bash\nshow ip route summary\nping 10.0.0.' + s + '\n```');
    lines.push(`| Device | Status | Latency |\n| --- | --- | --- |\n| core-${s} | Up | 2ms |`);
  }
  return lines.join('\n');
}

describe('PART 2C — Paste pipeline benchmarks (1/6 slow-CPU rule)', () => {
  it('parses 20 KB mixed fixture with 100% checklist accuracy within 1/6 slow-CPU budget', () => {
    const md = buildMixedFixture(0.2);
    const tFirst0 = performance.now();
    const res = parsePlainTextToPasteBlocks(md);
    const firstBatchMs = performance.now() - tFirst0;

    expect(res.stats.checkboxLinesFound).toBe(200);
    expect(res.stats.checklistItemsCreated).toBe(200);
    expect(res.blocks.slice(0, PASTE_INSERT_SYNC_CHUNK_SIZE).length).toBeGreaterThan(0);
    // <= 50ms first visible batch, <= 16ms longest single task/chunk
    expect(firstBatchMs).toBeLessThanOrEqual(50);
    expect(res.stats.maxChunkMs).toBeLessThanOrEqual(16);
    console.info(
      `[2C-PERF 20KB] bytes=${md.length} todos=${res.stats.checklistItemsCreated}/${res.stats.checkboxLinesFound} blocks=${res.stats.blocksCreated} parseMs=${res.stats.parseMs} maxChunkMs=${res.stats.maxChunkMs} chunks=${res.stats.chunks}`
    );
  });

  it('time-slices 100 KB mixed fixture with 100% checklist accuracy and every chunk <= 16 ms', async () => {
    const md = buildMixedFixture(1.0);
    const res = await parseClipboardPayloadAsync({ plain: md });

    expect(res.stats.checkboxLinesFound).toBe(1000);
    expect(res.stats.checklistItemsCreated).toBe(1000);
    expect(res.stats.chunks).toBeGreaterThan(1);
    expect(res.stats.maxChunkMs).toBeLessThanOrEqual(16);
    console.info(
      `[2C-PERF 100KB] bytes=${md.length} todos=${res.stats.checklistItemsCreated}/${res.stats.checkboxLinesFound} expense=${res.stats.expenseItemsCreated} blocks=${res.stats.blocksCreated} parseMs=${res.stats.parseMs} maxChunkMs=${res.stats.maxChunkMs} chunks=${res.stats.chunks}`
    );
  });
});
