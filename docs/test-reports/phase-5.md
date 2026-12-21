# Aşama 5 raporu — Araç konfigürasyonu ve modifiye

Tarih: 2026-12-21 · Dal: `phase-5/vehicle-tuning` (`phase-4/brakes-aero` üzerinden) · Ortam: Ubuntu 24.04, Node 22.24, Intel Xeon 2.1 GHz (Aşama 4 raporundaki ortam notu geçerli).

**Kapsam notu:** Bu aşamanın çekirdeği tamamlandı: kaynaklı araç verisi, E46 M3 fizik modeli, parça şeması, dinamik kütle, uyumluluk ve modellenmiş parça etkileri. Gerçek bir parça kataloğu ve motor iç parçalarının etkileri henüz yok (aşağıda "Tamamlanmayan özellikler").

## Yapılan çalışmalar

1. **Pazar seçimi:** AB, coupe, 6 vites manuel (S54B32, 252 kW / 343 PS). Kullanıcı kararı (provenance.md süreç adımı 2, R8).
2. **Kaynaklar** (`vehicle-data/src/vehicles/e46-m3-eu/sources.ts`):
   - **BMW AG**, "Technische Daten BMW M Fahrzeuge", M3 Coupé veri sayfası (PressClub, 1 Şubat 2005). Birincil AB kaynağı. Bu ortam BMW PressClub'dan dosya indiremediği için kullanıcı indirip gönderdi; kopyası proje klasöründe.
   - **BMW of North America** basın bülteni (15 Kasım 2001): yalnızca AB sayfasında olmayan statik ağırlık dağılımı ve disk kalınlıkları.
   - **BMW eğitim modülü** "M Engines – S54B32": devir sınırı ve supap ölçüleri.
   - Veri siteleri (auto-data, ultimatespecs vb.) **kullanılmadı**: değerleri birbirini tutmuyor (ör. ön iz 1508 / 1518 mm, dingil 2729 / 2731 mm).
3. **Ölçülmüş değerler** (`specs.ts`): 47 kayıt — boyutlar, dingil mesafesi, iz, dönüş çapı, AB ve DIN ağırlığı, izin verilen aks yükleri, cX·A, motor (hacim, çap/strok, sıkıştırma, tepe güç/tork ve devirleri, devir sınırı), vites oranları, son çevrim, direksiyon oranı, jant/lastik, fren diskleri, üretici performans değerleri.
4. **Tahmini değerler** (`estimates.ts`): 69 kayıt, hepsi `estimated` ve notlu — CoG yüksekliği, atalet yarıçapları, asılı olmayan kütleler, sürüş frekansından yay sabitleri, sönüm oranlarından amortisörler, viraj demirleri, süspansiyon geometrisi, lastik MF seti (R7), motor sürtünmesi ve tork eğrisinin ölçülmemiş noktaları, fren pistonları, aero kaldırma. Araca özgü olmayan genel değerler alt sistem başına tek kayıtta.
5. **Fizik modeli** (`model.ts`, `e46M3EuModel()`): ölçülmüş + tahmini değerlerden `VehicleParams` ve kütle elemanları. Motorun hacimsel verim eğrisi BMW'nin iki tepe noktasına ve tahmini ara noktalara kalibre edilir.
6. **Parça şeması** (`vehicle-data/src/schemas/part.ts`): kaynaklı kütle elemanları, kaldırılan temel elemanlar, modellenmiş etki türleri (yay, amortisör, viraj demiri, tekerlek takımı, aero eleman, son çevrim), `notModeled`, uyumluluk etiketleri, fiyat (fiziğe girmez, R14). `validatePart` kaynak ve yapı kurallarını denetler.
7. **Modifiye sistemi** — yeni paket `@ccs/tuning-system`:
   - `buildVehicle(temelAraç, parçalar)`: kütle, CoG ve atalet her kurulumda bütün elemanlardan paralel eksenle yeniden hesaplanır.
   - Sürüş yüksekliği: yayı değişmeyen aksta ön yük sabit (eklenen kütle aracı alçaltır), yayı değişen aksta istenen yükseklik.
   - Tekerlek takımı asılı olmayan kütleyi ve dönme ataletini değiştirir.
   - Temel araç ve parçalar değiştirilmez.
   - `checkCompatibility`: yuva, tek parça/yuva, gerektirme ve iki yönlü çakışma.
8. **Dokümantasyon:** ADR-019, mimari paket tablosu, provenance.md süreç notları, README, bu rapor.

## Oluşturulan dosyalar

- `packages/vehicle-data/src/schemas/part.ts`
- `packages/vehicle-data/src/vehicles/e46-m3-eu/{sources,specs,estimates,model}.ts`
- `packages/vehicle-data/test/e46-m3-eu.test.ts`
- `packages/tuning-system/{package.json,tsconfig.json}`, `packages/tuning-system/src/{index,build,compatibility}.ts`
- `packages/physics-tests/test/{tuning,e46-m3}.test.ts`
- `docs/test-reports/phase-5.md`

## Değiştirilen dosyalar

- `packages/vehicle-data/{package.json,src/index.ts}`: physics-core bağımlılığı, yeni dışa aktarımlar.
- `packages/physics-tests/package.json`: dyno, vehicle-data, tuning-system bağımlılıkları.
- `package-lock.json`, `docs/architecture/README.md`, `docs/vehicle-data/provenance.md`, `README.md`.

## Uygulanan fizik denklemleri

- Kütle özellikleri (Aşama 1): `m = Σmᵢ`, `c = Σmᵢcᵢ/m`, `I = Σ[Iᵢ + mᵢ(|dᵢ|²E − dᵢdᵢᵀ)]`. Gövde elemanı, toplamı veriyle birebir tutacak biçimde negatif paralel eksen terimleriyle türetilir.
- Sürüş yüksekliği: `P = P_statik(m, CoG) + k_t·Δh`, `k_t = k·MR²`.
- Yay sabiti sürüş frekansından: `k_t = (2πf)²·m_asılı`, `k = k_t/MR²`.
- Amortisör: `c = ζ·2√(k_t·m_asılı)/MR²` (milde).
- Lastik nominal yarıçapı: `R₀ = (D_jant + 2·oran·genişlik)/2`.
- Tepe güç noktasındaki tork: `T = P/ω` (252 kW / 7900 d/d → 304.6 N·m).

## Testler ve sonuçlar

`npm run check`: typecheck, test ve build başarılı. **25 test dosyası, 278 test, hepsi geçti.** Aşama 4'e göre 24 yeni test.

| Dosya | Test | Neyi doğruluyor |
|---|---|---|
| `vehicle-data/test/e46-m3-eu.test.ts` | 4 | Ölçülmüş verinin kaynak kuralları; kaynak kimlikleri; hacim = π/4·çap²·strok·6 (±%0.1); AB/ABD iz uyumu (2 mm); P/ω < tepe tork; DIN = AB − 75 kg |
| `physics-tests/test/tuning.test.ts` | 13 | Temel aracın tutarlılığı; parçasız kurulum; roll cage ile kütle/CoG/atalet (1e-9) ve sökünce geri dönüş; eleman kaldırma; hafif jant; eklenen kütleyle alçalma; coilover −20 mm (±1 mm); amortisör/viraj demiri/aero/son çevrim etkileri ve `notModeled` raporu; uyumluluk kuralları; parça verisi doğrulaması |
| `physics-tests/test/e46-m3.test.ts` | 7 | Tahmini değerlerin hepsi notlu; veri durumu sayımı; kütle elemanları = params; BMW verisinin modele taşınması; motor kalibrasyonu; ΣFz = m·g ve ön aks %50.3 (±%1); sürücü eklenince CoG |

**Veri durumu** (`summarizeProvenance`): 47 ölçülmüş, 69 tahmini kayıt. Hacimsel verim eğrisi kalibre edilmiştir (8 düğüm; 2'si BMW noktası).

**Ölçülen değerler:**

| Büyüklük | Model | Beklenen |
|---|---|---|
| Tam gaz tork, 4900 d/d | 365 N·m (hata < 1e-3) | 365 N·m (BMW) |
| Tam gaz güç, 7900 d/d | 252 kW (hata < 1e-3) | 252 kW (BMW) |
| Hacimsel verim aralığı | 0.75 (1000 d/d) – 1.18 (6000 d/d) | atmosferik motor için ≤ ~1.2 |
| Statik ön aks payı | %50.3 (±%1) | %50.3 (BMW NA, ABD coupe) |
| Yay sabitleri (yayın kendisi) | ön 32.9 kN/m, arka 75.6 kN/m | tahmini (1.5 / 1.7 Hz sürüş frekansından) |
| 100 kg balastla alçalma / ΔP/k_t | ön 0.989, arka 0.958 | 1. Fark, kamber kazancı ve yuvarlanma merkezinden gelen küçük geometrik rijitlik (kamber kazancı 0 iken 0.994 / 0.970) |
| 0–100 km/h (kaba bilgi denemesi, test değil) | 6.2 s | 5.2 s (BMW). Basit sürücü (0.25 s vites, sabit debriyaj), kalibre edilmemiş lastik. Aşama 6'nın işi |

### Testlerin ortaya çıkardığı sorunlar (gizlenmedi)

1. **Durgun araçta sürüş yüksekliği yanal lastik sürtünmesiyle sertleşiyor.** Eklenen kütleyle alçalma beklentinin %87–96'sında kalıyordu: eğik süspansiyon doğrultusu iz genişliğini değiştiriyor, durgun lastik bunu yanal karkas yayıyla tutuyor (Aşama 3 raporu, madde 4). Ölçüm, araç 3 m/s ile yuvarlanırken yapılacak biçimde değiştirildi (gerçek ayar ölçümünde de araç yuvarlatılır). Kalan fark kamber kazancından gelen geometrik etkidir; sınır %94–102.
2. **Veri sitelerindeki çelişkiler:** CSL sütununu "manuel" diye veren bir dergi tablosu ve iz/dingil değerleri birbirini tutmayan siteler bulundu. Hiçbiri "ölçülmüş" olarak girilmedi.
3. **BMW PressClub dosyaları bu ortamdan indirilemiyor** (ağ kısıtı). AB veri sayfası kullanıcı tarafından sağlandı.

## Görsel doğrulama (tarayıcı)

Yapılmadı (yerel tarayıcı yok). E46 modeli henüz `vehicle.html` sahnesine bağlanmadı.

## Performans ölçümleri

Araç adımı Aşama 4'tekiyle aynı çözücüyü kullanır. Model kurulumu (`e46M3EuModel()`, η_v kalibrasyonu dahil) bir kez çalışır ve test içinde milisaniyeler mertebesindedir. `buildVehicle` en çok birkaç düzine kütle elemanı üzerinde tam yeniden hesap yapar; adım bütçesine girmez.

## Bilinen sorunlar

- **Model parametrelerinin çoğu tahmini** (69 kayıt): özellikle lastik MF seti, CoG yüksekliği, ataletler, yay/amortisör/viraj demiri. Araç davranışı gerçek E46'nın davranışı olarak sunulamaz; Aşama 6'da kalibre edilecek.
- **Tork eğrisinin şekli tahmini:** yalnızca iki nokta BMW verisi. η_v tepe değeri 1.18 (yüksek ama atmosferik ve ayarlı emme için olanaklı); yanma verim çarpanı tahmini olduğundan bu ikisi birlikte belirsiz.
- **M Variable Diff Lock hız farkına duyarlıdır; model tork duyarlı plakalı LSD'dir.** Eşdeğer kilitleme katsayısı tahmini; bu bir model yaklaşımıdır.
- **DSC yerine genel ABS/TCS ayarları** kullanılıyor; Aşama 4'teki ABS frekans bağımlılığı (%3.7) bu araçta yeniden ölçülmedi.
- **Ağırlık dağılımı ABD coupe değerinden**; AB aracının donanım farkı küçük bir sapma yaratabilir.
- **Tekerlek takımı parçası** eksene dik ataleti eski elemanın kütle oranıyla ölçekler (benzer geometri kabulü).
- `tools/vehicle-validator` ayrı araç olarak yazılmadı; doğrulama testlerde.

## Tamamlanmayan özellikler

- **Gerçek parça kataloğu** (coilover, jant, fren kiti, kanat… kaynaklı verilerle): şema ve kurulum hazır, katalog yok.
- **Motor ve aktarma parçalarının etkileri** (eksantrik, manifold, ECU, turbo, volan, debriyaj): MVEM'in parametreleri hazır (R6), etki türleri şemaya eklenmedi.
- **Lastik ve hamur değişimi, lastik ölçüsü değişimi, fren parçaları, şasi rijitliği (R5):** etki türü yok.
- **Parça değişiminin sahneye bağlanması ve garaj arayüzü:** Aşama 8.

## Aşama 6 hedefleri — Telemetri ve gerçekçilik testleri

1. **Programlanmış test sürücüsü** (R9): deterministik kalkış, vites ve fren girdileri; koşullar (sıcaklık, basınç, yakıt, sürücü kütlesi) belgeli.
2. **Kaynaklı hedef aralıklar**, testlerden önce: BMW 0–100 5.2 s, 0–1000 m 24.2 s, 80–120 (4. vites) 5.3 s, 250 km/h sınırı; dergi ölçümleri (fren mesafesi, skidpad) kaynaklarıyla.
3. **Kalibrasyon:** lastik MF seti, CoG yüksekliği, viraj demirleri ve tork eğrisi şekli; her değişiklik önceki değer ve gerekçesiyle `calibrated` olarak.
4. **Telemetri paketi** (`@ccs/telemetry`) ve regresyon testleri.
5. **ABS frekans bağımlılığının** E46 modeliyle yeniden incelenmesi.
