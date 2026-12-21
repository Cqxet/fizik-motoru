/**
 * Küçük, bağımlılıksız mikro-benchmark aracı.
 *
 * Neden kendi aracımız: Fizik adımı için ortalama süre yetmez; 240 Hz'de
 * takılmayı belirleyen şey kuyruk gecikmesidir (p99, en kötü). Bu araç her
 * örneği ayrı ölçer ve yüzdelikleri raporlar. Ayrıca test çatısının sürüm
 * değişikliklerinden etkilenmez.
 *
 * Yöntem: Bir "örnek" = `batch` kez çağrı; örnek süresi batch'e bölünerek
 * çağrı başına süre bulunur (zamanlayıcı çözünürlüğünü aşmak için).
 */

export interface BenchCase {
  readonly name: string;
  readonly fn: () => void;
  /** Bir örnekteki çağrı sayısı. Varsayılan: otomatik (~0.2 ms'lik örnek hedefi). */
  readonly batch?: number;
}

export interface BenchResult {
  readonly name: string;
  readonly batch: number;
  readonly samples: number;
  /** Çağrı başına süre, nanosaniye. */
  readonly meanNs: number;
  readonly p50Ns: number;
  readonly p99Ns: number;
  readonly maxNs: number;
}

export interface BenchOptions {
  readonly warmupMs?: number;
  readonly samples?: number;
}

function percentile(sorted: readonly number[], p: number): number {
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1));
  return sorted[idx] as number;
}

function calibrateBatch(fn: () => void, targetMs: number): number {
  let batch = 1;
  for (;;) {
    const t0 = performance.now();
    for (let i = 0; i < batch; i++) fn();
    const dt = performance.now() - t0;
    if (dt >= targetMs || batch >= 1 << 24) return batch;
    batch *= 2;
  }
}

export function runCase(c: BenchCase, opts: BenchOptions = {}): BenchResult {
  const warmupMs = opts.warmupMs ?? 200;
  const nSamples = opts.samples ?? 500;

  // Isınma: JIT derlemesinin tamamlanması için.
  const warmEnd = performance.now() + warmupMs;
  while (performance.now() < warmEnd) c.fn();

  const batch = c.batch ?? calibrateBatch(c.fn, 0.2);
  const perCallNs: number[] = new Array<number>(nSamples);
  for (let s = 0; s < nSamples; s++) {
    const t0 = performance.now();
    for (let i = 0; i < batch; i++) c.fn();
    perCallNs[s] = ((performance.now() - t0) * 1e6) / batch;
  }
  const sorted = [...perCallNs].sort((a, b) => a - b);
  const mean = perCallNs.reduce((a, b) => a + b, 0) / nSamples;
  return {
    name: c.name,
    batch,
    samples: nSamples,
    meanNs: mean,
    p50Ns: percentile(sorted, 0.5),
    p99Ns: percentile(sorted, 0.99),
    maxNs: sorted[sorted.length - 1] as number,
  };
}

/** 240 Hz fizik adımının bütçesi (ns). */
export const STEP_BUDGET_240HZ_NS = 1e9 / 240;

function fmtNs(ns: number): string {
  if (ns < 1e3) return `${ns.toFixed(1)} ns`;
  if (ns < 1e6) return `${(ns / 1e3).toFixed(2)} µs`;
  return `${(ns / 1e6).toFixed(3)} ms`;
}

export function formatResults(results: readonly BenchResult[]): string {
  const header = ['durum', 'ort.', 'p50', 'p99', 'maks.', '240 Hz bütçesinin %si (p99)'];
  const rows = results.map((r) => [
    r.name,
    fmtNs(r.meanNs),
    fmtNs(r.p50Ns),
    fmtNs(r.p99Ns),
    fmtNs(r.maxNs),
    `${((r.p99Ns / STEP_BUDGET_240HZ_NS) * 100).toFixed(4)} %`,
  ]);
  const widths = header.map((h, i) => Math.max(h.length, ...rows.map((row) => (row[i] as string).length)));
  const line = (cells: readonly string[]): string => cells.map((c, i) => c.padEnd(widths[i] as number)).join('  ');
  return [line(header), line(widths.map((w) => '-'.repeat(w))), ...rows.map(line)].join('\n');
}
