/**
 * Timing helper for PART 8A3 serial benchmark tests.
 * Runs 1 untimed warm-up pass, then takes the median of at least 5 timed runs
 * so a single GC/scheduler spike cannot flake a real budget check.
 */
export function measureMedianMs(fn: () => void, runs = 5): number {
  const count = Math.max(5, runs);
  // Warm-up run (not timed)
  fn();
  const samples: number[] = new Array(count);
  for (let i = 0; i < count; i++) {
    const t0 = performance.now();
    fn();
    samples[i] = performance.now() - t0;
  }
  samples.sort((a, b) => a - b);
  return samples[Math.floor(samples.length / 2)];
}
