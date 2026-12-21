# Aşama 7 raporu — Three.js entegrasyonu

Tarih: 2026-12-21 · Dal: `phase-7/threejs` (`phase-6/telemetry-validation` üzerinden) · Ortam: Ubuntu 24.04, Node 22.24.

**Önemli not:** Bu ortamda tarayıcı yok. Sahne kodu tip denetiminden ve production build'den geçti; sahnenin kullandığı girdi ve zemin modülleri ile pistte sürüş Node testlerinde sınandı. **Görsel doğrulama yapılmadı**; kendi tarayıcında (`npm run dev` → `vehicle.html`) kontrol edilmesi gerekiyor.

## Yapılan çalışmalar

1. **Araç seçimi:** `vehicle.html` artık BMW E46 M3 (AB, manuel; varsayılan) veya sentetik sedanla açılıyor. E46 modeli kurulumda motor kalibrasyonu yaptığı için bir kez kurulup saklanıyor.
2. **Klavye sürüş girdisi** (`src/input/driver-input.ts`):
   - tuşlar: W/↑ gaz, S/↓ fren, A/D/←/→ direksiyon, Boşluk debriyaj, X el freni, Q/E vites;
   - pedallar zaman tabanlı rampalarla süzülüyor (yükselme 4/s, düşme 8/s);
   - direksiyon hızı ve en büyük açı araç hızıyla azalıyor (klavyeyle yüksek hızda aşırı direksiyonu önler);
   - vites değişiminde 0.25 s otomatik debriyaj ve gaz kesme; düşük hızda devir kontrollü kalkış debriyajı.
3. **Test pisti** (`src/scenes/test-track.ts`), fizik ve görselin ortak zemin fonksiyonu:
   - 650 m düz şerit;
   - kenarlarda 1 m genişliğinde 4 cm kerb ("kerb" yüzeyi);
   - 150. metrede sol izde 6 cm kosinüs tümsek;
   - 300–400 m arası %4 yokuş ve iniş;
   - şerit dışı çim.
   - Yükseklikler sürekli, gradyan analitik.
4. **Yeni senaryo** "Test pisti (klavye)". "Serbest sürüş" artık aynı girdi modülünü kullanıyor ve fren ile el freni ekli.
5. **Telemetri CSV indirme:** `@ccs/telemetry` kaydedicisi 50 Hz'de fizik saatine bağlı; bütün standart kanallar.
6. **Dokümantasyon:** ADR-021, mimari tablo, README, bu rapor.

## Oluşturulan dosyalar

- `packages/game-client/src/input/driver-input.ts`, `packages/game-client/src/scenes/test-track.ts`
- `packages/game-client/test/{driver-input,test-track,track-drive}.test.ts`
- `docs/test-reports/phase-7.md`

## Değiştirilen dosyalar

- `packages/game-client/{vehicle.html,package.json}`, `src/vehicle-page.ts`, `src/scenes/vehicle-scenarios.ts`
- `package-lock.json`, `docs/architecture/README.md`, `README.md`

## Uygulanan denklemler

- Pedal rampası `x ← x + clamp(hedef − x, −r_düş·dt, r_yük·dt)`.
- Direksiyon sınırı `δ_max(v) = δ_max·v_ref/(v_ref + v)` (v_ref = 25 m/s); hızı `ω(v) = 6·15/(15 + v)` rad/s.
- Yokuş yüksekliği `z(x) = G·R·[I(u_a) − 2I(u_b) + I(u_c)]`, `I(u) = u/2 − sin(πu)/(2π)` (0 < u < 1).

## Testler ve sonuçlar

`npm run check`: typecheck, test ve build başarılı. **30 test dosyası, 299 test, hepsi geçti.** Aşama 6'ya göre 8 yeni test.

| Dosya | Test | Neyi doğruluyor |
|---|---|---|
| `game-client/test/driver-input.test.ts` | 4 | Gaz rampası ve 240/960 Hz bağımsızlığı; hıza bağlı direksiyon sınırı ve merkeze dönüş; vites sırasında debriyaj ve gaz kesme, vites sınırları; boşta debriyaj, fren ve el freni rampaları |
| `game-client/test/test-track.test.ts` | 3 | Analitik gradyan = sonlu fark (kerb, tümsek, yokuş); süreklilik ve yokuşun sıfıra dönmesi; yüzey türleri |
| `game-client/test/track-drive.test.ts` | 1 | E46 pistte klavye modülüyle kalkış, vites, tümsek (sol ön Fz > 5 kN) ve fren; değerler sonlu, araç şeritte |

### Testlerin ortaya çıkardığı sorunlar (gizlenmedi)

1. **Yokuş yüksekliği süreksizdi:** ilk sürümde eğim profili Simpson yöntemiyle sayısal integralleniyordu ve adım sayısı x'le değiştikçe yükseklik zıplıyordu. Gradyan testi sonlu farkla 2.3'lük bir sapma yakaladı. Kesin integrale geçildi.

## Görsel doğrulama (tarayıcı)

**Yapılmadı** (ortamda tarayıcı yok). Kontrol listesi, kendi tarayıcında:
- E46 ve test pisti seçiliyken pist ve kerblerin görünmesi;
- W/S/A/D, Q/E, X, Boşluk tuşlarının tepkisi;
- 150. metredeki tümsekte sol tekerleklerin sıçraması;
- "Telemetri CSV" düğmesinin dosya indirmesi;
- konsolda hata olmaması.

## Performans ölçümleri

Araç adımı değişmedi (Aşama 4–6: tarayıcı dışında p99 ≈ 130–180 µs, 240 Hz bütçesinin ≈ %3–4'ü). Test pisti zemin fonksiyonu analitik ve sabit maliyetli (yokuşta birkaç sin/cos). Build uyarısı (three.js nedeniyle 500 kB üstü paket) sürüyor.

## Bilinen sorunlar

- **Görsel doğrulama yok** (yukarıda).
- **Oyun kolu ve direksiyon seti desteği yok;** yalnızca klavye.
- **3D araç modeli basit geometri** (Aşama 3 sahnesi: kutu gövde, silindir tekerlekler). Gerçek E46 gövde modeli telif ve varlık gerektirir; eklenmedi.
- **Kod bölme yapılmadı** (Vite 500 kB uyarısı).
- **Web Worker kararı** (R12) açık.

## Tamamlanmayan özellikler

- Oyun kolu girdisi, kuvvet geri beslemeli direksiyon.
- Gövde ile dünya arasında çarpışma (R10) ve pist dışı engeller.
- Kayıtlı telemetrinin sahnede yeniden oynatılması.

## Aşama 8 hedefleri — Garaj ve oyun sistemleri

1. Parça kataloğu (kaynaklı ya da açıkça tahmini işaretli), fiyatlar fizikten ayrı (R14).
2. Modifiye arayüzü için mantık katmanı: parça tak/sök, uyumluluk hataları, kütle/CoG/ağırlık dağılımı özeti.
3. Parça satın alma (bütçe), araç kaydetme ve yükleme (sürümlü JSON).
4. Ayar profilleri (yay ön yükü/sürüş yüksekliği, amortisör, viraj demiri, lastik basıncı, kamber).
5. Sürüş disiplinleri (ör. drag, pist, drift) için hazır ayar ve değerlendirme ölçütleri.
