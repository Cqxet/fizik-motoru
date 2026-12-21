# Aşama 0 raporu — Proje denetimi ve altyapı

Tarih: 2026-12-21 · Dal: `phase-0/infrastructure`

## Ortam

| Bileşen | Sürüm / değer |
|---|---|
| İşletim sistemi | Windows 11 Pro 10.0.26100 x64 |
| CPU | AMD Ryzen 7 2700X, 16 mantıksal çekirdek |
| GPU (tarayıcı raporu) | AMD Radeon RX 570 Series, ANGLE / Direct3D11 |
| Node | 24.11.0 · npm 11.6.1 · git 2.45.1 |
| TypeScript | 7.1.2 · Vitest 5.1.2 · Vite 8.4.4 · three 0.188.0 |

## Başlangıç durumu

`fizik-motoru` klasörü boştu: kod, git deposu veya veri yoktu. Analiz edilecek mevcut bir kod bulunmadığından proje sıfırdan kuruldu.

## Yapılan çalışmalar

1. Git deposu ve npm workspaces tabanlı monorepo kuruldu.
2. TypeScript için ortak strict yapılandırma hazırlandı (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`, `verbatimModuleSyntax` vb.).
3. Vitest test altyapısı kuruldu. Testler bilerek Node ortamında çalışıyor.
4. `@ccs/physics-core`: NaN/Inf ve fiziksel aralık denetimleri (`PhysicsInvariantError`).
5. `@ccs/units`: sınır katmanı için birim dönüşümleri, tam tanımlı katsayılarla.
6. `@ccs/vehicle-data`: veri kaynağı (provenance) şeması ve doğrulayıcısı.
7. `@ccs/physics-tests`: mimari kurallarının otomatik testleri.
8. `@ccs/game-client`: WebGL2/GPU ortam kontrol sayfası.
9. `tools/benchmark`: grafikten bağımsız, yüzdelik raporlayan benchmark aracı.
10. Dokümantasyon: mimari ve ADR'ler, gereksinim değerlendirmesi, veri kaynak politikası, bu rapor.

## Uygulanan fizik denklemleri

Yok. Aşama 0 altyapı aşamasıdır. Yalnızca birim dönüşüm katsayıları tanımlandı. Bunlar uluslararası tanımlardan türetildi (ör. 1 in = 0.0254 m, 1 lb = 0.45359237 kg, g₀ = 9.80665 m/s²) ve testlerle doğrulandı.

## Testler

`npm run typecheck`: 6 paketin hepsi hatasız.

`npm test`: **5 dosya, 50 test, hepsi geçti.**

| Dosya | Test | Kapsam |
|---|---|---|
| `physics-tests/test/architecture.test.ts` | 8 | Yasaklı fizik kütüphaneleri, physics-core bağımlılıksızlığı ve içe aktarma sınırı, DOM yokluğu, bağımlılık yönü, Three.js sınırı, import ayrıştırıcı |
| `physics-core/test/invariants.test.ts` | 10 | NaN/±Inf yakalama, hata bilgisi, aralık, pozitiflik, negatif olmama |
| `units/test/units.test.ts` | 22 | Referans değerler ve 15 dönüşüm için gidiş-dönüş hassasiyeti (≤1e-12 bağıl) |
| `vehicle-data/test/provenance.test.ts` | 8 | Sınıf kuralları, bilinmeyen kaynak, çıplak sayı, NaN, özet |
| `benchmark/test/harness.test.ts` | 2 | Yüzdelik sıralaması, tablo biçimi |

**Mimari testlerinin gerçekten hata yakaladığı da denendi:** `physics-core/src/index.ts` dosyasına geçici olarak `import 'three'` ve `import { fromKmh } from '@ccs/units'` eklendi. Test iki ihlali de yakalayarak başarısız oldu. Dosya geri alındı ve test tekrar geçti.

`npm run build`: production build başarılı (546.8 kB JS, gzip 135.4 kB; büyük kısmı three.js). Vite'ın 500 kB uyarısı biliniyor; kod bölme Aşama 7'de ele alınacak.

**Tarayıcı kontrolü** (Claude masaüstü uygulamasının dahili Chromium tarayıcısında):
- WebGL2 destekleniyor; GPU AMD Radeon RX 570 olarak raporlandı.
- Sahne çiziliyor.
- Paket zinciri tarayıcıda çalışıyor.
- Konsolda hata yok.

## Performans ölçümleri

`npm run bench` (Node 24, Ryzen 7 2700X; birbirini izleyen iki koşu tutarlı):

| Durum | p50 | p99 | 240 Hz bütçesinin p99 payı |
|---|---|---|---|
| 80 elemanlı durumun NaN/Inf denetimi | ~125 ns | ~0.9–1.0 µs | ~%0.02 |
| 10 000 elemanlı durumun NaN/Inf denetimi | ~17.2 µs | ~19.6–20.7 µs | ~%0.5 |

**Sonuç:** Her adımda bütün durumu NaN/Inf'e karşı denetlemek, node-beam ölçeğinde bile 240 Hz bütçesine rahatça sığıyor.

**Ölçüm sırasında bulunan sorun:** İlk ölçüm 10 000 elemanda ~142 µs verdi. İnceleme, farkın denetimden değil benchmark düzeneğinden geldiğini gösterdi: dizi modül düzeyinde `const` olarak tanımlanıp closure ile yakalandığında V8 aynı döngüyü ~5–9 kat yavaş çalıştırıyor. Benchmark durumları fabrika fonksiyonuna taşındı ve not olarak kaydedildi.

**Görsel FPS:** Dahili tarayıcı panelinde ~31 FPS ölçüldü. Bu panel kısıtlı bir gömülü görünüm olduğu için bu sayı gerçek donanım performansı olarak **kabul edilmiyor**. Bağımsız bir tarayıcıda (Chrome / Edge / Firefox) ölçülmeli.

## Bilinen sorunlar ve sınırlamalar

- Bağımsız tarayıcılarda, NVIDIA ve Intel GPU'larda henüz test yapılmadı. Ortam kontrol sayfası bu matris için hazır.
- `invariants.ts` denetimleri istisna fırlatıyor. Simülasyon döngüsünde bu istisnanın nasıl ele alınacağı (durdurma, son geçerli duruma dönme, telemetri) henüz tasarlanmadı; Aşama 1'in işi.
- Vite build 500 kB uyarısı (three.js).
- TypeScript 7 yeni bir ana sürüm. Bir sorun çıkarsa sürüm düşürmek kolay (ADR-007).

## Tamamlanmayan özellikler

Fizik çekirdeğinin hiçbir dinamik bileşeni henüz yok: matematik kütüphanesi, rijit gövde, entegratör ve zaman adımı yöneticisi yazılmadı. `tuning-system`, `telemetry`, `dyno`, `telemetry-viewer` ve `vehicle-validator` paketleri bilerek oluşturulmadı. Araç verisi yok.

## Gereksinimlerde tespit edilen sorunlar

Ayrıntılar [requirements-review.md](../architecture/requirements-review.md) içinde. En önemlileri:
- **R1:** 240 Hz'de açık entegrasyonla tekerlek dinamiği kararsız olabilir. Çözüm: gevşeme uzunluğu, yarı-örtük güncelleme, gerekirse alt adım.
- **R4:** İç sıcaklık birimi Kelvin olacak (gereksinimden sapma).
- **R5:** Tek rijit gövde şasi burulma rijitliğini temsil edemez.
- **R6:** Motor iç parçalarının fiziksel etkisi için ortalama değerli motor modeli gerekiyor.

## Aşama 1 hedefleri

1. `math/`: Vec3, Mat3, Quat. Ayırma (allocation) yapmayan işlemler ve testleri: ortogonallik, normalizasyon, dönüşüm tutarlılığı.
2. `rigid-body/`: kütle, CoM, gövde ve dünya atalet tensörü, kuvvet ve moment uygulama, açısal momentum.
3. Parça listesinden toplam kütle, CoG ve atalet tensörünün hesabı (paralel eksen teoremi). Parça takma ve sökmede yeniden hesap.
4. `integration/`: sabit adımlı zaman yöneticisi (240 Hz, birikimli zaman, render interpolasyon katsayısı) ve entegratör seçimi. Yarı-örtük Euler ile RK4 testle karşılaştırılacak.
5. Testler:
   - serbest düşme ve sabit kuvvet (Newton);
   - tork ile açısal ivme;
   - kuvvetsiz asimetrik cisimde açısal momentum korunumu ve Dzhanibekov (ara eksen) kararsızlığı;
   - yay–kütle sisteminde enerji sapmasının sınırlı kalması;
   - quaternion normunun korunması;
   - 240, 480 ve 960 Hz'de yakınsama;
   - NaN yayılmasının yakalanması.
6. Rijit gövde adımı için benchmark.
