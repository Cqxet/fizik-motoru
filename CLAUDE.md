# CLAUDE.md

Gereksinimlerin tamamı: `docs/MASTER_PROMPT.md`. Mimari ve kararlar: `docs/architecture/README.md`. Açık teknik sorunlar: `docs/architecture/requirements-review.md`. Son durum: `docs/test-reports/` altındaki en yeni rapor.

Kullanıcıyla Türkçe yazış.

## Değişmez kurallar

- Hazır fizik veya araç motoru yok (cannon, rapier, ammo, physx, jolt…). Three.js yalnızca `game-client` içinde.
- `packages/physics-core` hiçbir pakete bağımlı olamaz, DOM kullanamaz, yalnızca kendi `src/` dosyalarını içe aktarabilir. Bu kural `packages/physics-tests/test/architecture.test.ts` ile denetleniyor.
- Koordinatlar: dünya z yukarı, araç ISO 8855 (x ileri, y sola, z yukarı). Three.js eşlemesi yalnızca `game-client/src/rendering/coords.ts` içinde (ADR-008).
- Fizik içinde yalnızca SI: sıcaklık **Kelvin** (ADR-004), açısal hız **rad/s**. Dönüşümler yalnızca `@ccs/units` üzerinden ve yalnızca veri girişi/arayüz katmanında yapılır.
- Araç verisindeki her sayı `Sourced` kaydıdır (measured / calibrated / estimated). Veri uydurma. Bkz. `docs/vehicle-data/provenance.md`.
- Test edilmemiş bir şeyi tamamlandı diye raporlama. Boş iskelet paket veya klasör oluşturma; bir modül, ilk test edilmiş içeriğiyle birlikte eklenir.
- Her aşamanın sonunda `docs/test-reports/phase-N.md` yazılır (MASTER_PROMPT §17 formatında) ve git checkpoint alınır.

## Komutlar

`npm test` · `npm run typecheck` · `npm run bench` · `npm run dev` · `npm run check` (hepsi)

Benchmark'lar Node'un tip silme moduyla çalışır: parametre özelliği, enum ve namespace kullanma (`erasableSyntaxOnly` bunu yakalar).

İç paketler derlenmez; `exports` doğrudan `src/index.ts`'e işaret eder. Göreli içe aktarmalarda `.ts` uzantısı kullanılır.
