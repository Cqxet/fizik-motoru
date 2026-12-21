# Aşama 8 raporu — Garaj ve oyun sistemleri

Tarih: 2026-12-21 · Dal: `phase-8/garage` (`phase-7/threejs` üzerinden) · Ortam: Ubuntu 24.04, Node 22.24.

**Önemli not:** Bu ortamda tarayıcı yok. Garaj sayfası (`garage.html`) tip denetiminden ve production build'den geçti; sayfanın çağırdığı bütün kurallar (bütçe, envanter, tak/sök, ayar, kayıt, ölçüm) Node testlerinde sınandı. **Görsel doğrulama yapılmadı**; kontrol listesi aşağıda.

## Yapılan çalışmalar

1. **Ayar olanakları şeması** (`vehicle-data/src/schemas/adjustability.ts`). Bir aracın veya parçanın hangi ayara hangi aralıkta izin verdiğini tanımlar:
   - sürüş yüksekliği, kamber, toe (aralık + adım);
   - tıklı amortisör (tık sayısı, nominal tık, iki yanda geometrik ölçek);
   - delikli viraj demiri (rijitlik listesi);
   - lastik basıncı.
   Parçanın verdiği olanak, aynı aks ve büyüklük için seri aracınkinin yerini alır.
2. **Parça şeması genişledi** (sürüm 1 ile geriye uyumlu):
   - yeni etkiler: `differential` (plakalı LSD) ve `tireCompound` (fizik çekirdeğindeki hamur kütüphanesi);
   - isteğe bağlı `adjustments` alanı.
3. **E46 modeli:**
   - ön koltuklar gövdeden ayrı kütle elemanı oldu (tahmini 22 kg); toplam kütle, CoG ve atalet değişmedi, koltuk değiştiren parçalar seri koltuğu gerçekten çıkarabiliyor;
   - seri ayar olanakları: lastik basıncı 1.6–3.2 bar, ön toe ±0.3°, arka toe −0.1…+0.4°, arka kamber −2.5…−1.0° (aralıkların hepsi tahmini);
   - parça yuvaları 11'den 19'a çıktı.
4. **Parça kataloğu** (`vehicle-data/src/parts/e46-m3-catalog.ts`): 21 genel parça. Gerçek ürün değiller; bütün değerleri ve fiyatları tahmini.

   | Kategori | Parçalar |
   |---|---|
   | Süspansiyon | coilover ön/arka (yay, amortisör, −40…0 mm yükseklik, 16 tık), alçaltma yayı ön/arka (−30 mm), kamber plakası (ön −3.5…−0.5°), delikli viraj demiri ön (3 delik) / arka (4 delik) |
   | Jant ve lastik | dövme jant ön/arka (köşe başına −2.5 kg, dönme ataleti −0.1 kg·m²), spor ve yarı slick lastik ön/arka, drift lastiği arka |
   | Aktarma | 1.5 yollu plakalı LSD, 3.91 son çevrim |
   | Şasi | cıvatalı roll cage (28 kg), kabuk sürücü koltuğu (9 kg, seri koltuk sökülür), yolcu koltuğu sökümü |
   | Aero | ayaklı arka kanat (C_z·A 0.30 m²), ön splitter (0.10 m²) |

5. **Kurulum** (`tuning-system/src/build.ts`):
   - yeni etkiler uygulanıyor;
   - ayar olanakları birleştiriliyor ve her ayarın kaynağı (seri veya parça) kaydediliyor;
   - rapora statik ön aks payı eklendi.
6. **Uyumluluk:** aynı fizik parametresini iki parça değiştiremez (ör. coilover ve alçaltma yayı aynı aksta). Önceden sonuç takılma sırasına bağlıydı.
7. **Ayar profilleri** (`tuning-system/src/setup.ts`):
   - `validateSetup`, `applySetup`, `currentSetup`;
   - geçersiz değer (olanak dışı, aralık dışı, ızgara dışı, tamsayı olmayan tık) sessizce kırpılmaz, hata verir.
8. **Disiplin hazır ayarları** (`tuning-system/src/presets.ts`): sokak, drag, pist, drift. Genel ayar kuralları kurulumun izin verdiği aralığa uygulanır; her değişikliğin gerekçesi yazılır, ayarlanamayan büyüklük de söylenir. **Kalibre değildir.**
9. **Garaj** (`game-client/src/garage/`):
   - `garage.ts`: bütçe, envanter, satın alma/satma (%60 geri), tak/sök (aynı yuvadaki eski parça envantere döner), parça değişince artık geçersiz ayar alanlarının ayıklanması, kurulum oluşturma/kopyalama/adlandırma/silme;
   - `persistence.ts`: sürümlü JSON, sürüm dönüştürücü tablosu, katalog değişse de eski kaydı açan ama her atılanı uyaran okuyucu;
   - `context.ts`: localStorage deposu (okunamayan kayıt silinmez) ve ayar kaydırıcılarının tanımı;
   - `disciplines.ts`: disiplin ölçütleri (aşağıda).
10. **Test pisti** (`tools/dyno`): hızlanma deneyine mesafe işaretleri (402 m süresi ve çıkış hızı), skidpad'e en iyi penceredeki ön ve arka aks kayma açıları eklendi.
11. **Sayfalar:**
    - yeni `garage.html`: katalog, takılı parçalar, kütle özeti, modellenmeyen etkiler, ayar kaydırıcıları, hazır ayarlar ve gerekçeleri, disiplin ölçümü ve önceki ölçümle karşılaştırma, JSON indir/yükle;
    - `vehicle.html`: "Garajdaki etkin kurulum" aracı ve "Kurulumdaki" lastik seçeneği; `vehicle.html?vehicle=garage` doğrudan açar.
12. **Dokümantasyon:** ADR-022, mimari tablo, README, bu rapor.

## Oluşturulan dosyalar

- `packages/vehicle-data/src/schemas/adjustability.ts`, `packages/vehicle-data/src/parts/e46-m3-catalog.ts`, `packages/vehicle-data/test/catalog.test.ts`
- `packages/tuning-system/src/{setup,presets}.ts`
- `packages/game-client/src/garage/{garage,persistence,context,disciplines}.ts`, `packages/game-client/src/garage-page.ts`, `packages/game-client/garage.html`
- `packages/game-client/test/{garage,disciplines}.test.ts`, `packages/physics-tests/test/setup.test.ts`
- `docs/test-reports/phase-8.md`

## Değiştirilen dosyalar

- `packages/vehicle-data/src/{index.ts,schemas/part.ts}`, `vehicles/e46-m3-eu/{estimates,model}.ts`
- `packages/tuning-system/src/{build,compatibility,index}.ts`
- `tools/dyno/src/proving-ground.ts`
- `packages/game-client/{package.json,vehicle.html,vite.config.ts}`, `src/vehicle-page.ts`
- `package-lock.json`, `docs/architecture/README.md`, `README.md`

## Uygulanan denklemler

- Sürüş yüksekliği ayarı: `P = P_statik(m, CoG) + k_t·Δh`, `k_t = k·MR²` (Aşama 5'teki yay tablası kuralı; Δh o anki toplam kütleyle tasarım yüksekliğine göre).
- Amortisör tıkı (N tık, nominal n): `c < n: s = s_min^((n−c)/n)`, `c > n: s = s_max^((c−n)/(N−1−n))`; `s(0) = s_min`, `s(n) = 1`, `s(N−1) = s_max`.
- Statik ön aks payı: `(x_CoG − x_arka)/(x_ön − x_arka)`.
- Skidpad dengesi: en iyi 1 s penceresinde `ᾱ_ön − ᾱ_arka` (iki tekerleğin mutlak kayma açısı ortalaması).

## Testler ve sonuçlar

`npm run check`: typecheck, test ve build başarılı. **34 test dosyası, 338 test, hepsi geçti.** Aşama 7'ye göre 39 yeni test.

| Dosya | Test | Neyi doğruluyor |
|---|---|---|
| `vehicle-data/test/catalog.test.ts` | 8 | Her parça şemaya ve kaynak kurallarına uyar; kimlikler benzersiz, yuvalar araçta var, fiyatlar var; katalogda yalnızca tahmini değer; delikli demirin ilk deliği seri demir; yeni alanlardaki hatalar yakalanır; aralık ve amortisör şeması; amortisör ölçeği uç değerleri ve geometrik oran; E46 seri ayar değerleri aralıkta ve ızgarada |
| `physics-tests/test/setup.test.ts` | 12 | Her parça tek başına takılır ve kütle farkı = eklenen − kaldırılan (1e-9); koltuk sökümü −35 kg, ön pay ve CoG yönü; aynı parametreyi iki parça değiştiremez; hamur, LSD ve son çevrim parametrelere geçer; ayar olanakları ve kaynakları; aynı ayarı iki parça sağlayamaz; geçersiz ayarlar reddedilir; `currentSetup → applySetup` kurulumu değiştirmez; kamber/toe/basınç/demir/tık doğru uygulanır; sürüş yüksekliği ön yükü (1e-6 N) ve yuvarlanırken ölçülen alçalma (beklenenin %94–102'si); hazır ayarların hepsi geçerli ve gerekçeli |
| `game-client/test/garage.test.ts` | 14 | Bütçe, yetmeyen bütçe, satış oranı, takılı parça satılamaz; envanterden takma, aynı yuvada değişim; uyumsuz değişiklik Türkçe nedenle reddedilir; parça sökülünce ayar ayıklanır; kopya, silme, adlandırma; JSON gidiş-dönüş (durum ve fizik parametreleri aynı); tek kurulum dışa/içe aktarma; eski parça, bilinmeyen ayar, eksik envanter uyarıyla düzeltilir; yapısal hata ve yeni sürüm reddedilir; bilinmeyen temel araç atılır; depo ve kaydırıcılar |
| `game-client/test/disciplines.test.ts` | 5 | Drag ölçütleri tutarlı (0–100 Aşama 6 ile aynı 5.39 s); karşılaştırma yönü; drag hazır ayarı 402 m'yi kısaltır; drift hazır ayarı dengeyi arkaya kaydırır (seri ve tam donanım, > 0.5°); pist hazır ayarı skidpad'i artırır (tam donanım, > 0.01 g) |

### Hazır ayarların ölçülen etkisi

"Tam donanım": coilover ön ve arka, kamber plakası, delikli viraj demiri ön ve arka. Skidpad yarıçapı 30.48 m. Değerler test pistinde, model parametreleriyle (çoğu tahmini).

| Kurulum | Disiplin | Ölçüt | Ayarsız | Hazır ayarla |
|---|---|---|---|---|
| Seri | Drag | 402 m / çıkış hızı / 0–100 | 13.64 s / 177.8 km/h / 5.39 s | 13.60 s / 178.0 km/h / 5.33 s |
| Seri | Pist | skidpad / 100–0 / 0–200 | 0.877 g / 36.2 m / 17.14 s | 0.879 g / 36.4 m / 17.15 s |
| Seri | Drift | denge / skidpad | 6.73° / 0.877 g | 5.71° / 0.893 g |
| Tam | Drag | 402 m / çıkış hızı / 0–100 | 13.66 s / 177.8 km/h / 5.41 s | 13.61 s / 177.9 km/h / 5.35 s |
| Tam | Pist | skidpad / 100–0 / 0–200 | 0.882 g / 36.0 m / 17.16 s | 0.906 g / 36.3 m / 17.20 s |
| Tam | Drift | denge / skidpad | 5.33° / 0.882 g | 4.34° / 0.934 g |

Yorum:
- **Seri E46 modeli sınırda belirgin biçimde önden kayıyor:** skidpad'de ön kayma açısı ≈ 11°, arka ≈ 4.5°. Yanal ivme ön aksla sınırlı.
- **Bu yüzden önden kaymayı azaltan her değişiklik skidpad ivmesini artırıyor.** Drift hazır ayarı (arka lastik basıncı yüksek, arka demir en sert) pist hazır ayarından daha yüksek skidpad değeri veriyor. Bu, skidpad'in tek başına pist performansını ölçmediğini gösterir. Pist hazır ayarı fren mesafesini 0.2–0.3 m uzatıyor (arka basınç artışı boyuna tutunmayı azaltıyor).
- **Seri araçta pist hazır ayarının etkisi küçük,** çünkü ön kamber, viraj demirleri ve amortisörler seri araçta ayarlanamıyor.
- **Hazır ayarlar genel kurallardır, iyileştirme (optimizasyon) değildir.** Tur zamanı ölçütü için pist ve sürücü modeli gerekir.

### Testlerin ortaya çıkardığı sorunlar (gizlenmedi)

1. **Koltuk sökümünde CoG beklentim yanlıştı:** testte CoG'nin alçalmasını bekledim. Seri koltuklar CoG'nin altında (z 0.42 m < 0.47 m), bu yüzden sökülünce CoG yükseliyor. Fizik doğruydu; testin beklentisi düzeltildi ve gerekçesi yazıldı.
2. **İlk pist hazır ayarı skidpad'i iyileştirmiyordu:** arka kamberi daha negatif yapıyor, yani arka tutunmayı artırıp zaten var olan önden kaymayı büyütüyordu. Kural, önden kaymayı azaltacak biçimde değiştirildi: ön demir yumuşak, arka demir sertçe, arka basınç +0.1 bar, arka kamber aralığın ortasında. Tam donanımda skidpad 0.882'den 0.906 g'ye çıktı; fren mesafesindeki küçük artış raporda.
3. **Aynı parametreyi değiştiren iki parça fark edilmiyordu** (Aşama 5'ten kalma): ikinci parça birincinin etkisini sessizce eziyordu. Artık uyumsuzluk sayılıyor.

## Görsel doğrulama (tarayıcı)

**Yapılmadı** (ortamda tarayıcı yok). Kontrol listesi, kendi tarayıcında (`npm run dev` → `garage.html`):
- satın al / sat / tak / sök düğmeleri, bütçe ve sahip/boşta sayıları;
- uyumsuz parça takınca kırmızı ileti (ör. coilover takılıyken ön alçaltma yayı);
- ayar kaydırıcıları, "Hazır ayar → Uygula", gerekçe listesi, "Ayarı kaydet";
- "Ölç" (pist disiplini ≈ 5 s sürer) ve ikinci ölçümde fark sütunu;
- "Garajı indir" ve aynı dosyayı "Garaj yükle" ile geri açma;
- "Etkin kurulumla sür" bağlantısının `vehicle.html`'i kurulumla açması;
- konsolda hata olmaması.

## Performans ölçümleri

- Kurulum (`buildVehicle` + `applySetup`) mikrosaniyeler mertebesinde; arayüzde her değişiklikte yeniden hesaplanıyor.
- Disiplin ölçümleri tarayıcı dışında: drag ≈ 0.5 s, drift ≈ 4 s, pist ≈ 5 s. Ölçüm ana iş parçacığında çalışıyor; o sürede sayfa donar (R12, Web Worker kararı açık).
- Araç adımı değişmedi.

## Bilinen sorunlar

- **Görsel doğrulama yok** (yukarıda).
- **Katalog değerleri ve fiyatları tahmini;** gerçek ürün verisi değil.
- **Seri ayar aralıkları tahmini;** BMW hizalama toleransları doğrulanmadı.
- **Hazır ayarlar genel kurallardır;** tur zamanı ölçütü yok.
- **Disiplin ölçümü sayfayı birkaç saniye donduruyor.**
- **Motor parçaları yok:** motor etkileri parça şemasında henüz modellenmedi (Aşama 9, gelişmiş motor simülasyonu). Katalogda etkisi modellenmemiş bir motor parçası satılmıyor.
- **Fren parçaları yok:** balata/disk etkileri şemada henüz yok.
- **Şasi rijitliği:** roll cage yalnızca kütle ekliyor; burulma rijitliği gövde rijit olduğu için modellenmedi (raporda ve parçada açıkça yazılı).
- **Alçaltmada tampon yolu kısalıyor:** bu modelde doğru; ama gerçek coilover'larda kısa amortisör gövdesiyle tampon payı korunabilir. Modelde amortisör uzunluğu parametresi yok.

## Tamamlanmayan özellikler

- Motor, fren, gövde paneli ve hafifletme parçaları (şema etkileri gerekiyor).
- Tur zamanı ölçütü (pist geometrisi ve sürücü modeli).
- Ölçümlerin Web Worker'da çalışması.
- Birden çok temel araç (şimdilik yalnızca E46 M3).

## Aşama 9 hedefleri — İleri simülasyon

1. Node-beam deformasyonu (R5: ayrı katman; gövde dinamiği rijit kalır), şasi burulma rijitliği.
2. Mekanik hasar (çarpma enerjisinden bileşen hasarı).
3. Gelişmiş motor simülasyonu (motor parçaları için etkiler).
4. Ayrıntılı termal modeller (lastik sırt/karkas, fren, motor suyu ve yağı).
5. İleri elektronik sistemler (ESC, hız sınırlayıcı, launch control).
