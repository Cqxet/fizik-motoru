import { describe, expect, it } from 'vitest';
import { formatResults, runCase } from '../src/harness.ts';

describe('benchmark harness', () => {
  it('yüzdelikler sıralı ve pozitif', () => {
    let x = 0;
    const r = runCase({ name: 'toplama', fn: () => { x += 1; } }, { warmupMs: 5, samples: 50 });
    expect(x).toBeGreaterThan(0);
    expect(r.samples).toBe(50);
    expect(r.p50Ns).toBeGreaterThanOrEqual(0);
    expect(r.p50Ns).toBeLessThanOrEqual(r.p99Ns);
    expect(r.p99Ns).toBeLessThanOrEqual(r.maxNs);
  });

  it('tablo biçimlendirmesi her sonuç için bir satır üretir', () => {
    const r = runCase({ name: 'boş', fn: () => {}, batch: 10 }, { warmupMs: 1, samples: 5 });
    expect(formatResults([r, r]).split('\n')).toHaveLength(4);
  });
});
