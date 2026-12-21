# Aşama 6 raporu — Telemetri ve gerçekçilik testleri

Tarih: 2026-12-21 · Dal: `phase-6/telemetry-validation` (`phase-5/vehicle-tuning` üzerinden) · Ortam: Ubuntu 24.04, Node 22.24, Intel Xeon 2.1 GHz.

## Yapılan çalışmalar

1. **Telemetri paketi** `@ccs/telemetry` (yeni):
   - `TelemetryRecorder`: kanallar fizik adımından bağımsız sabit bir frekansta örneklenir, böylece 240/480/960 Hz koşuları aynı zaman tabanında karşılaştırılabilir.
   - Kanal istatistikleri, eşik geçiş zamanı (doğrusal ara değer) ve CSV çıktısı.
   - `standardVehicleChannels()`: hız, konum, sapma hızı, yanal ivme, motor devri, vites ve pedallar, bastırma; köşe başına tekerlek hızı, Fz, κ, α, lastik ve disk sıcaklığı.
2. **Test pisti** (`tools/dyno/src/proving-ground.ts`), programlanmış deterministik sürücüyle:
   - **hızlanma:** duran araçtan; debriyaj motoru kalkış devrinde tutacak biçimde kaydırılır; vites devri ve süresi parametre; hız eşiklerine varış ve 1000 m süresi;
   - **ara hızlanma:** sabit viteste;
   - **tam fren:** ABS'li; mesafe, eşik hızının geçildiği andan ölçülür;
   - **en yüksek hız:** ivme 0.005 m/s² altına inene kadar;
   - **skidpad:** sabit yarıçap; direksiyon eğrilik hatasına PI denetimiyle, hız yavaşça artar; yarıçapı ±%3 içinde 1 s tutan en büyük yanal ivme.
3. **Kaynaklı hedefler** (testten önce tanımlandı):
   - BMW AG: 0–100 km/h 5.2 s, 1000 m 24.2 s, 4. viteste 80–120 km/h 5.3 s, 250 km/h sınırı.
   - Edmunds uzun süreli test (ABD aracı, manuel, ~50 000 mil, orijinal lastikler): 0–60 mph 5.3 s, 60–0 mph 111 ft, skidpad 0.87 g.
4. **Kalibrasyon** (her biri `calibrated` olarak önceki değer, yöntem ve kaynakla kaydedildi):
   - Tork eğrisinin BMW'nin vermediği ≤ 4000 d/d noktaları ortak bir çarpanla (0.876) ölçeklendi; hedef 80–120 km/h = 5.3 s. Önceki değerler 250/300/325/350 N·m, yeni değerler 219/263/285/306 N·m.
   - Lastik boyuna tutuş çarpanı (PDX1) 1.0 → 0.97; hedef 60–0 mph = 111 ft.
   - Lastik yanal tutuş çarpanı (PDY1) değişmedi (1.0): skidpad modeli zaten 0.876 g veriyor.
5. **Doğrulama ve regresyon testleri** (`physics-tests/test/e46-validation.test.ts`).
6. **Dokümantasyon:** ADR-020, mimari paket tablosu, README, bu rapor.

## Oluşturulan dosyalar

- `packages/telemetry/{package.json,tsconfig.json}`, `packages/telemetry/src/{index,recorder,vehicle-channels}.ts`, `packages/telemetry/test/recorder.test.ts`
- `tools/dyno/src/proving-ground.ts`
- `packages/physics-tests/test/e46-validation.test.ts`
- `docs/test-reports/phase-6.md`

## Değiştirilen dosyalar

- `tools/dyno/src/index.ts`: test pisti dışa aktarımı.
- `packages/vehicle-data/src/vehicles/e46-m3-eu/{sources,estimates,model}.ts`: Edmunds kaynağı; üç kalibre değer; kalibrasyon için geçici değer arayüzü (`E46M3ModelOverrides`).
- `packages/vehicle-data/src/index.ts`, `packages/physics-tests/test/e46-m3.test.ts` (kalibre kayıt sayısı).
- `package-lock.json`, `docs/architecture/README.md`, `README.md`.

## Uygulanan denklemler

- Ortalama fren yavaşlaması `a = v₀²/(2s)`.
- Skidpad eğriliği `κ = r/v`; direksiyon `δ_simit = i·(L/R + k_p·L·(1/R − κ) + k_i·L·∫(1/R − κ)dt)`.
- En yüksek hızda güç dengesi `η_kutu·η_diferansiyel·P_motor(ω) = ½ρC_xA·v³ + f_r(v)·m·g·v`.
- Kalkış debriyajı (sürücü) `p = clamp(max(1 − t/T, 0.5 + 2(ω_hedef − ω_motor)/ω_hedef), 0, 1)`.

## Testler ve sonuçlar

`npm run check`: typecheck, test ve build başarılı. **27 test dosyası, 291 test, hepsi geçti.** Aşama 5'e göre 13 yeni test.

| Dosya | Test | Neyi doğruluyor |
|---|---|---|
| `telemetry/test/recorder.test.ts` | 4 | Kayıt ızgarası fizik adımından bağımsız; gecikme ≤ 1 fizik adımı; istatistik, eşik geçişi, CSV; geçersiz girişlerin reddi |
| `physics-tests/test/e46-validation.test.ts` | 9 | Altı kaynaklı aralık; en yüksek hız > 250 km/h ve güç dengesi (±%6); 240/480 Hz bağımsızlığı (±%2); regresyon (±%1.5) |

**Sonuçlar** (240 Hz, DIN boş ağırlık 1495 kg, sürücüsüz, TCS açık kalkış):

| Test | Model | Hedef (kaynak) | Durum |
|---|---|---|---|
| 0–100 km/h | 5.39 s | 5.2 s (BMW), aralık 4.9–5.6 | bağımsız doğrulama, +%3.7 |
| 0–60 mph | 5.18 s | 5.3 s (Edmunds) | bağımsız doğrulama, −%2.3 |
| 0–1000 m | 24.05 s | 24.2 s (BMW) | bağımsız doğrulama, −%0.6 |
| 80–120 km/h, 4. vites | 5.30 s | 5.3 s (BMW) | kalibrasyon hedefi |
| 60–0 mph | 33.84 m (111.0 ft) | 111 ft (Edmunds) | kalibrasyon hedefi |
| 100–0 km/h | 36.20 m (1.087 g) | — | bilgi |
| Skidpad, R = 30.48 m | 0.877 g | 0.87 g (Edmunds) | bağımsız doğrulama (yarıçap varsayımı) |
| En yüksek hız (sınırlayıcısız) | 281.2 km/h | BMW 250 km/h'de elektronik sınırlı | > 250 ve güç dengesi ±%6 |
| 0–200 km/h | 17.14 s | — | bilgi |

### Testlerin ortaya çıkardığı sorunlar (gizlenmedi)

1. **İlk kalkış stratejisi motoru boğuyordu.** Debriyaj 0.3 s'de tamamen bırakılınca motor 1000 d/d'ye düştü; ilk 0–100 denemesi 7.7 s çıktı.
2. **Patinaj vites büyütmeyi tetikliyordu.** Arka tekerlek patinajında motor devri vites devrine çıktı ve sürücü 2 m/s'de 2. vitese geçti. Bu da kalkış ayarının sonuçları hiç değiştirmemesine yol açıyordu: bütün denemeler 7.66–7.68 s.
   - İlk iki sorun sürücü stratejisindeydi, araç modelinde değil. Debriyaj kaydırmalı kalkış ve TCS açık kalkış (araçta DSC var) ile 0–100 5.39 s oldu.
3. **Elastikiyet ilk modelde %13 hızlıydı** (4.60 s, hedef 5.3 s): tahmini tork eğrisi düşük devirde fazla yüksekti. Kalibrasyonla düzeltildi. Tek bir ara hızlanma ölçümü eğrinin şeklini değil, yalnızca 2900–4400 d/d ortalamasını belirleyebilir. Sonuçtaki 4000 → 4900 d/d artışı (306 → 365 N·m) dik ve gerçek S54 eğrisinden farklı olabilir.
4. **Fren mesafesi kalibrasyonu tekdüze değil:** çarpanı 0.967'den 0.959'a düşürünce mesafe 34.02'den 34.03 m'ye ancak değişiyor; ABS çevriminin kaotik doğası (Aşama 4 bilinen sorunu). Kalibre değer, mesafeyi hedefe en yakın veren 0.97 seçildi.
5. **Skidpad sonucu yarıçapa duyarlı:** 45.7 m'de 0.80 g, 30.48 m'de 0.877 g. Edmunds çapı belirtmediğinden hedef tek bir yarıçapta karşılaştırıldı. Bu fark (aero kaldırma, yük aktarımı, hız) Aşama 7–9'da ayrıştırılmalı.

## Görsel doğrulama (tarayıcı)

Yapılmadı (yerel tarayıcı yok). Telemetri CSV çıktısı tablo araçlarında incelenebilir.

## Performans ölçümleri

Test pisti koşuları gerçek zamandan çok hızlı (240 Hz): 0–1000 m hızlanması ≈ 0.8 s, en yüksek hız ≈ 1.8 s, skidpad ≈ 3.5 s duvar saati. Bütün test takımı ≈ 15 s.

## Bilinen sorunlar

- **Kalibrasyon ABD ve AB kaynaklarını karıştırıyor:** fren ve skidpad ölçümleri, aşınmış orijinal lastikli bir ABD aracından. AB aracı ve yeni lastikle değerler farklı olabilir.
- **Ölçüm koşulları belgelenmemiş:** BMW verisinde sürücü kütlesi, yakıt ve sıcaklık; Edmunds'ta yol ve sıcaklık. Model sürücüsüz DIN ağırlığıyla koşuyor; sürücü kütlesi süreleri uzatır (etkisi bu aşamada ölçülmedi).
- **Elektronik hız sınırlayıcı modellenmedi** (Aşama 9, elektronik sistemler).
- **Tork eğrisinin şekli** hâlâ büyük ölçüde tahmini (yukarıda madde 3).
- **Skidpad yarıçap varsayımı** (61 m çap) doğrulanmadı.
- Aşama 4'ün ABS frekans bağımlılığı sürüyor; fren regresyonu bu yüzden ±%1.5 ile 240 Hz'de kilitli.

## Tamamlanmayan özellikler

- **Ölçülmüş dyno eğrisiyle tork kalibrasyonu** (kaynak bulunamadı).
- **Diğer MASTER_PROMPT §11 testleri:** slalom, viraj geçişi davranışı (sapma hızı kazancı, geçici tepki); modifiye karşılaştırma testleri (lastik, turbo, diferansiyel, yay, jant, aero). Modifiye sistemi hazır, bu testler parça kataloğuyla birlikte gelmeli.
- **Telemetri akışı ve görüntüleyici** (`tools/telemetry-viewer`): kayıt hazır, görüntüleyici yok.

## Aşama 7 hedefleri — Three.js entegrasyonu

1. E46 modelinin sahnede sürülmesi: gövde, tekerlekler ve süspansiyon hareketi fiziğin durumundan.
2. Test pisti zemini (düz, eğim, tümsek, kerb) ve kamera modları.
3. Sürüş kontrolleri: gaz, fren, el freni, debriyaj, vites, direksiyon (klavye; oyun kolu varsa).
4. Fizik–görsel senkronizasyonu: sabit adım + render ara değeri (sabit adım yöneticisinin interpolasyon katsayısı).
5. Canlı telemetri ve kayıt (CSV indirme).
