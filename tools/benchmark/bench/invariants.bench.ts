/**
 * Aşama 0 ölçümü: NaN/Inf denetiminin maliyeti.
 *
 * Soru: Her fizik adımında bütün durum vektörünü denetlemek 240 Hz bütçesine
 * sığar mı? Bütçe: 1/240 s ≈ 4.17 ms. Tahmini durum boyutu: gövde (13) +
 * 4 tekerlek × ~10 + motor/aktarma ~20 ≈ 80 sayı. Node-beam (Aşama 9) ile
 * binlerce sayıya çıkabileceği için 10 000 elemanlı durum da ölçülür.
 *
 * Ölçüm notu: Durum dizileri modül düzeyinde `const` olarak tanımlanıp
 * closure ile yakalandığında V8'de eleman başına ~5–9 ns ölçüldü; aynı döngü
 * fonksiyon içinde kurulan diziyle ~1 ns. Bu, denetimin değil ölçüm
 * düzeneğinin maliyetidir. Bu yüzden durumlar fabrika fonksiyonu içinde
 * kuruluyor (gerçek simülasyonda da durum bir nesnenin alanında tutulacak).
 */
import { assertAllFinite } from '@ccs/physics-core';
import type { BenchCase } from '../src/harness.ts';

function stateCheckCase(name: string, n: number): BenchCase {
  const state = new Float64Array(n);
  for (let i = 0; i < n; i++) state[i] = Math.sin(i) * 1000;
  return { name, fn: () => assertAllFinite('state', state) };
}

export function invariantCases(): readonly BenchCase[] {
  return [
    stateCheckCase('80 eleman (gövde + 4 tekerlek + aktarma)', 80),
    stateCheckCase('10 000 eleman (node-beam ölçeği)', 10_000),
  ];
}
