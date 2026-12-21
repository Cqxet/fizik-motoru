# Aşama 4 raporu — Fren ve aerodinamik

Tarih: 2026-12-21 · Dal: `phase-4/brakes-aero` (`phase-3/suspension-tires` üzerinden).

**Ortam notu:** Aşama 4 kodu Aşama 0 raporundaki makinede yazıldı (Windows 11, Node 24) ve "WIP" olarak kaydedildi. Testler, düzeltmeler ve bu rapordaki bütün ölçümler başka bir ortamda yapıldı: Ubuntu 24.04, Node 22.24, 4 çekirdekli Intel Xeon 2.1 GHz. Performans sayıları bu yüzden önceki aşamalarla birebir karşılaştırılamaz.

## Yapılan çalışmalar

1. **Hidrolik fren sistemi** (`brakes/brakes.ts`):
   - pedal → vakum servosu (doyma) → tandem veya çift ana silindir + denge çubuğu → oran valfi → hat gecikmesi → kaliper → disk torku;
   - fren torku, tekerlek dönüş satırında yuvarlanma direnciyle aynı sürtünme elemanına eklenen kapasite olarak PGS'ye girer (blokaj titreşimsiz);
   - el freni (arka, mekanik);
   - disk ısıl modeli (taşınım + ışınım), balata μ(T) tablosu (fade), enerjiyle orantılı balata aşınması.
2. **ABS** (`control/abs.ts`): yalnızca tekerlek hızı algılayıcıları, sınırlı değişimli referans hız tahmini, boşalt–tut–kademeli doldur çevrimi, 120 Hz örnekleme.
3. **TCS** (`control/tcs.ts`): oransal-integral gaz kesme ve tek tekerlek patinajında fren müdahalesi.
4. **Aerodinamik** (`aerodynamics/aero.ts`): basınç merkezli elemanlar (sürüklenme, bastırma/kaldırma, yan kuvvet, yer etkisi), sabit ve esintili rüzgâr, ortamdan hava yoğunluğu, aks bastırma payları.
5. **Lastik ısısı** (`tires/tire-thermal.ts`): tek düğümlü sıcaklık; hamurun sıcaklık penceresi tepe μ'yü ölçekler.
6. **Araç çözücüsüne bağlama** (`vehicle/vehicle.ts`): `brake` ve `handbrake` girdileri, ABS/TCS'nin fren ve gaz yoluna yerleşimi, aero kuvvetleri ve momentleri, telemetri alanları (fren torku, etkin yarıçap, lastik sıcaklığı, kayma gücü, tutuş çarpanı).
7. **Bu oturumda yapılan düzeltmeler** (aşağıda "Testlerin ortaya çıkardığı sorunlar"):
   - TCS integral sınırı (anti-windup);
   - lastikte kaymaya bağlı gevşeme boyu;
   - dört test hatası ve üç tip hatası.
8. **Dokümantasyon:** [docs/physics/brakes-aero.md](../physics/brakes-aero.md), ADR-016 eki, ADR-018, [suspension-tires.md](../physics/suspension-tires.md) eki, README durumu, bu rapor.

**Veri notu:** Fren, ABS/TCS, aero ve lastik ısı katsayılarının hepsi SENTETİK veya tahminidir. Hiçbir gerçek araç verisi kullanılmadı.

## Oluşturulan dosyalar

- `packages/physics-core/src/brakes/brakes.ts`
- `packages/physics-core/src/control/{abs,tcs}.ts`
- `packages/physics-core/src/aerodynamics/aero.ts`
- `packages/physics-core/src/tires/tire-thermal.ts`
- `packages/physics-core/test/{brakes,control,aero,vehicle-brakes-aero}.test.ts`
- `docs/physics/brakes-aero.md`, `docs/test-reports/phase-4.md`

## Değiştirilen dosyalar

- `packages/physics-core/src/vehicle/vehicle.ts`: fren, ABS, TCS, aero ve lastik ısısı bağlantısı.
- `packages/physics-core/src/tires/tire.ts`: ısıl parametreler; **kaymaya bağlı gevşeme boyu** (bu oturum).
- `packages/physics-core/src/tires/compounds.ts`: hamur sıcaklık pencereleri.
- `packages/physics-core/src/index.ts`: yeni dışa aktarımlar.
- `packages/physics-core/test/fixtures.ts`: sentetik fren, aero, ABS ve TCS.
- `packages/physics-core/test/{vehicle,tire}.test.ts`: yeni girdiler; duran lastik testinde tolerans (bu oturum, aşağıda).
- `tools/dyno/src/synthetic.ts`: sentetik fren, aero, ABS ve TCS.
- `tools/benchmark/bench/vehicle.bench.ts`, `packages/game-client/src/vehicle-page.ts`: yeni kontrol alanları.
- `docs/architecture/README.md`, `docs/physics/suspension-tires.md`, `README.md`.

## Uygulanan fizik denklemleri

Tam liste [brakes-aero.md](../physics/brakes-aero.md) içinde. Özet:

**Fren**
- `F_s = min(F_p·oran·kazanç, F_doyma)`, `P = F_s/A_as`, oran valfi `P_arka = P_diz + e(P − P_diz)`.
- `τ dP/dt = P_as − P`.
- `T = 2 μ(T_disk) P A_piston r_etkin`.
- `m c dT/dt = P − hA(T − T₀) − εσA(T⁴ − T₀⁴)`, `h = h₀ + h₁v^0.8`.

**ABS/TCS**
- `s = (v_ref − ωR)/v_ref`.
- TCS: `gaz = clamp(1 − k_p e − k_i ∫e, 0, 1)`, `0 ≤ ∫e ≤ 1/k_i`.

**Aero**
- `F_D = −½ρ|a|²C_xA·â`, `F_z = −½ρ a_x² C_zA(h)`, `F_y = −½ρ|a|² C_yβA·β`.
- Aks payı moment dengesinden.

**Lastik**
- Isı: `C dT/dt = η_k P_kayma + η_y P_yuv − hA(T − T_hava) − G(T − T_yol)`, `μ_etkin = μ·f(T)`.
- Gevşeme boyu: `σ = max(∂F/∂κ', 0.05K)/C`, `κ'` sürekli.

## Testler ve sonuçlar

`npm run check`: typecheck, test ve build başarılı. **22 test dosyası, 254 test, hepsi geçti.** Aşama 3'e göre 47 yeni test.

| Dosya | Test | Neyi doğruluyor |
|---|---|---|
| `physics-core/test/brakes.test.ts` | 12 | Tandem ana silindir basıncı; oran valfi dizi; servo doyması; çift ana silindir + denge çubuğu; hat gecikmesi (t = τ'da 1 − e⁻¹, dt'den bağımsız); kaliper torku ve el freni; soğumasız disk ΔT = E/(mc); taşınımla üstel soğuma (±%1); ışınımın yüksek sıcaklıkta baskınlığı; fade; aşınma ve balata bitişi; doğrulama |
| `physics-core/test/control.test.ts` | 10 | **ABS:** kayma yokken geçirgenlik; kilitlenen tekerlekte boşaltma, diğerleri etkilenmez, basınç sürücü basıncını aşmaz; referans hız düşüş sınırı; düşük hızda ve kapalıyken devre dışı; doğrulama. **TCS:** hedef altında müdahale yok; iki tekerlek patinajında PI gaz kesme; tek tekerlek patinajında yalnız o tekerleğe fren; önden çekişte referans; doğrulama |
| `physics-core/test/aero.test.ts` | 10 | ISA yoğunluğu; ½ρC_xA V² ve ½ρC_zA V²; geri akışta bastırma yok; yan rüzgâr kuvveti; yer etkisi sınırları; esinti sınırı ve ortalaması; doğrulama; lastik sıcaklık penceresi; soğuk slick ve sokak lastiği; sabit güçte denge sıcaklığı (±%0.5) |
| `physics-core/test/vehicle-brakes-aero.test.ts` | 15 | **Fren:** ABS'li 100→0 ideal mesafeye göre verim (%85–101) ve kilitli frenden kısa; ABS'siz blokajda titreşimsizlik ve durunca sınırlı geri sallanma; ABS ile direksiyon; burun dalışı ve anti-dive; 240/480/960 Hz yakınsaması. **Enerji ve ısı:** kinetik enerji dengesi (±%2); fade (±%5); el freninin %15 eğimde tutması ve karşı örnek. **TCS:** ıslak zeminde kalkış. **Aero:** coast-down kuvvet dengesi (±%2); bastırmanın aks payları (±%4); bastırmayla yanal ivme artışı; yan rüzgâr. **Lastik ısısı:** soğuk ve sıcak slick, kaymayla ısınma |

**Ölçülen değerler** (sentetik araç, kuru asfalt, 240 Hz):

| Büyüklük | Model | Beklenen / sınır |
|---|---|---|
| ABS'li 100→0 (fren başında 27.70 m/s) | 36.66 m, 2.69 s | İdeal (her tekerlek tepe μ'de, dinamik yük, a* = 1.141 g): 34.30 m. Verim 0.936 (sınır 0.85–1.01) |
| ABS'siz 100→0 | 46.63 m | ABS'liden uzun olmalı |
| Frenlemede en büyük yunuslama | 2.84° (burun aşağı) | > 0 |
| ABS ile ve ABS'siz direksiyonla frenleme (25 m/s, simit 1.5 rad) | sapma 0.858 rad · 0.129 rad | ABS'siz < 0.3 × ABS'li |
| Kilitli fren sonrası geri sallanma | ≈ 3 cm geri, tepe 0.27 m/s; 2 s sonra < 0.1 mm/s | < 4 cm; 2 s sonra < 1 mm/s |
| Islak kalkış, 2.7 s'deki hız | TCS açık 9.35 m/s · kapalı 6.81 m/s | açık ≥ 0.95 × kapalı; kayma < 0.25 |
| En büyük yanal ivme, 32 m/s | kanatsız 9.15 · kanatlı 9.38 m/s² (×1.025) | ×1.02–1.10 |
| Kilitli frende duruş (25 m/s), 240 / 480 / 960 Hz | 37.82 / 37.89 / 37.93 m | %0.5 içinde |
| ABS'li duruş (25 m/s), 240 / 480 / 960 Hz | 29.90 / 30.38 / 31.05 m (240 ile 960 arası %3.7) | %5 içinde (aşağıda) |
| ABS'siz kısmi pedal (0.25–0.33), 240 → 1920 Hz | en çok %0.2 fark | — |

### Testlerin ortaya çıkardığı sorunlar (gizlenmedi)

Aşama 4 kodu ilk çalıştırıldığında 254 testten 4'ü başarısızdı ve 3 tip hatası vardı.

1. **TCS integrali sınırsız büyüyordu (model hatası).** Kalkışta referans hız küçük olduğundan kayma ≈ 4'e çıkıyor, integral 0.3 s'de ≈ 1.2'ye varıyordu (k_i·∫e ≈ 12). Kayma bittikten sonra integral 0.1/s hızla eridiği için gaz 10 s'den uzun sıfırda kaldı: TCS açık araç 2 m/s'de takılıyordu. İntegral `[0, 1/k_i]` ile sınırlandı. TCS açık kalkış artık kapalıdan hızlı (9.35'e karşı 6.81 m/s).
2. **Kilitli tekerlekle durunca araç geri fırlıyordu (model hatası).** Durduktan sonra hız 0.93 m/s'ye çıkıyor, araç ileri geri salınıyordu. Sebep karkas sapması modelinde sabit gevşeme boyuydu: kilitli tekerlekte κ' = −1 için u = −σ ≈ 18 cm sapma birikiyor, araç durunca bu yay gibi boşalıyordu (fiziksel karkas sapması F/C ≈ 1 cm). Gevşeme boyu o anki kayma eğimine bağlandı (ADR-016 eki). Artık ≈ 3 cm geri sallanma (karkas + burun dalışının boşalması, gerçek araçta da olur) ve sönümlenme var. Testin "durduktan sonra 3 s boyunca hız < 1 mm/s" beklentisi bu fiziksel sallanmayı da yasaklıyordu. Test, geri sallanmanın 4 cm ile sınırlı kalmasını ve 2 s sonra aracın durmuş olmasını sınayacak biçimde yeniden yazıldı.
   - Yan etki: `tire.test.ts`'teki duran lastik testinde v = −∫V_s dt artık yalnızca doğrusal sınırda kesin (0.5 mm'de 2e-4 bağıl fark). Tolerans 1e-9'dan 1e-6'ya indi. Aynı testteki F = C·v kontrolü (%1) değişmeden geçiyor. Aşama 3'ün diğer bütün testleri değişmeden geçiyor.
3. **TCS testi motoru hiç çalıştırmıyordu (test hatası).** Marş verilmediği için motor 0 devirde kaldı ve iki durumda da kayma 0 çıktı. Debriyaj basılıyken 0.5 s marş eklendi.
4. **Bastırma testi araçlar sınıra varmadan bitiyordu (test hatası).** 6 s'de iki aracın da yanal ivmesi hâlâ artıyordu (oran 1.017). Süre 9 s'ye, direksiyon üst sınırı 2.2 rad'a çıkarıldı. Tepeler 5.8 ve 7.1 s'de görülüyor; oran 1.025.
5. **Tip hataları:** `aero.test.ts` hamur parametresini `typeof COMPOUNDS.street` (sabit değerli tip) ile yazıyordu, `CompoundParams` yapıldı. Kullanılmayan `NO_AERO` silindi.

## Görsel doğrulama (tarayıcı)

**Yapılmadı.** Bu ortamda yerel tarayıcı yok. Ayrıca `vehicle.html` sahnesinde fren ve el freni henüz klavyeye bağlı değil (`brake: 0`, `handbrake: 0` sabit). Sahnenin Aşama 4 öncesi davranışının bozulmadığı yalnızca build ve tip denetimiyle doğrulandı.

## Performans ölçümleri

`npm run bench` (Node 22, Intel Xeon 2.1 GHz, 4 çekirdek), World.step + araç, invariant denetimi dahil:

| Senaryo | p50 | p99 | 240 Hz bütçesinin p99 payı |
|---|---|---|---|
| Düz, 3. vites, sabit gaz | 65.1 µs | 180.8 µs | %4.3 |
| Viraj, ~0.8 g | 62.8 µs | 141.2 µs | %3.4 |
| Kalkış patinajı, 1. vites tam gaz | 67.4 µs | 130.2 µs | %3.1 |

Gevşeme boyu değişikliği ek Magic Formula hesabı gerektirmiyor: eğim, zaten hesaplanan türevlerden bir adım önce alınıyor.

## Bilinen sorunlar

- **ABS'li duruş mesafesi fizik frekansına bağlı:** 240 Hz'de 29.90 m, 960 Hz'de 31.05 m (%3.7), 1920 Hz'de 31.90 m. Fark frekansla tekdüze artıyor; yani en iyimser sonuç 240 Hz'de. ABS olmadan araç %0.2 içinde yakınsıyor ve kilitlenme zamanlaması frekanstan bağımsız. Fark, 120 Hz örneklemeli ABS çevrimi ile lastik dinamiğinin etkileşiminden geliyor; kök neden bulunmadı. ABS ayarları değiştikçe fark %1.2 ile %3.7 arasında oynuyor. Tekerlek hızına alçak geçiren süzgeç denendi; farkı büyüttüğü için geri alındı. Test sınırı kullanıcı kararıyla %3'ten **%5'e** çekildi. Gerçek ABS verisiyle (Aşama 5–6) yeniden ele alınmalı.
- **Durunca geri sallanmanın sönümü düşük:** karkas sönümü ve süspansiyon ≈ 3 Hz'lik bir boyuna/yunuslama salınımını yaklaşık 1–2 s'de söndürüyor. 960 Hz'de 2 s sonra hâlâ ≈ 1 mm/s var; 240 Hz'de sayısal sönüm katkısı daha büyük.
- **Kaymaya bağlı gevşeme boyunda alt sınır (0.05·K) seçimi** sayısal bir seçimdir, ölçümle doğrulanmadı.
- **Lastik ısısı tek düğümlü;** sırt/karkas farkı, basınç artışı ve aşınma yok (Aşama 9).
- **Fren ısısı:** sürtünme gücünün tamamı diske yazılıyor (balata payı ihmal); disk ve balata katsayıları tahmini.
- **Aero:** bastırma geri akışta sıfır; yan kuvvet küçük β için doğrusal (|β| ≤ 0.5 ile sınırlı).
- **Tarayıcı sahnesinde fren kontrolü yok** (yukarıda).
- Aşama 3'ün bilinen sorunları geçerliliğini koruyor.

## Tamamlanmayan özellikler

- **Fren ve el freninin klavye/sahne bağlantısı, fren telemetrisi grafikleri:** Aşama 7 sürüş kontrolleriyle birlikte veya ayrı küçük bir iş olarak.
- **ESC (yalpa denetimi), launch control ve diğer elektronikler:** Aşama 9.
- **Ayrıntılı fren ve lastik termali, lastik aşınması:** Aşama 9.
- **Gerçek fren, aero ve ABS verisi:** Aşama 5.

## Aşama 5 hedefleri — Araç konfigürasyonu ve modifiye

1. **BMW E46 M3 (S54) veri seti** (`vehicle-data`): kütle, dingil mesafesi, iz, boyutlar, kütle merkezi, atalet tensörü, motor (deplasman, tork eğrisi, redline, volan ataleti), şanzıman ve diferansiyel, süspansiyon geometrisi, lastik ebatları, fren sistemi, aero. Her sayı `Sourced` kaydı (measured / calibrated / estimated); bilinmeyenler açıkça işaretli, veri uydurulmaz.
2. **Parça veri sistemi:** her parça için kütle, montaj konumu, atalet etkisi, fiziksel özellikler, uyumluluk, fiyat, teknik özellikler.
3. **Dinamik kütle:** parça takma/sökmede toplam kütle, kütle merkezi ve atalet tensörünün yeniden hesabı (Aşama 1'deki paralel eksen hesabı üzerinden) ve bağımlı sistemlerin (süspansiyon ön yükü, statik yükler) tutarlı güncellenmesi.
4. **Parça uyumluluğu** ve modifiye hesapları (motor, aktarma, süspansiyon, jant/lastik, fren, aero, şasi).
5. **Testler:** gerçek E46 M3 değerleriyle karşılaştırma (kütle dağılımı, 0–100, fren mesafesi gibi yayımlanmış verilerle; kaynaklı); parça takınca kütle/CoG/atalet tutarlılığı; uyumsuz parçanın reddi; ABS frekans bağımlılığının gerçek ABS ve fren verisiyle yeniden ölçülmesi.
