# Aşama 9 raporu — İleri simülasyon

Tarih: 2026-12-21 · Dal: `phase-9/advanced` (`phase-8/garage` üzerinden) · Ortam: Ubuntu 24.04, Node 22.24.

## Yapılan çalışmalar

1. **Elektronik hız sınırlayıcı** (`physics-core/src/control/speed-limiter.ts`):
   - yalnızca tekerlek hızı algılayıcılarını kullanıyor ve gazı kesiyor;
   - PI denetimi, koşullu integral (gaz tamamen kesikken integral büyümez, sınırın altına inince gaz hemen döner);
   - E46: sınır hızı BMW verisi (250 km/h, `specs.performance.topSpeedLimited`), kazançlar tahmini.
2. **ESC — elektronik denge denetimi** (`control/esc.ts`):
   - algılayıcılar: yalpa hızı, direksiyon açısı, tekerlek hızları;
   - referans yalpa hızı tek iz modelinden, yolun taşıyabileceği yalpa hızıyla sınırlı;
   - aşırı dönmede dış ön, az dönmede iç arka tekerlek frenleniyor; aşırı dönmede gaz da kesiliyor;
   - az dönme müdahalesi hata 0.25 s sürerse başlıyor (direksiyon çevrilirkenki doğal gecikmeye karışmıyor);
   - ESC'nin fren isteği ABS'nin girişine veriliyor, böylece ESC frenlemesi de kilitlenmiyor.
3. **Motor ısıl modeli ve mekanik hasar** (`engine/engine-thermal.ts`):
   - iki düğüm: soğutma suyu + blok ve yağ;
   - silindir duvarı ısısı, sürtünme ısısı, yağ–su eşanjörü, termostat, radyatör (araç hızı ve fan hava akışı, pompa debisi), fan histerezisi, karter ve yüzey kayıpları;
   - hasar: aşırı devir (mekanik sınır 8600 d/d), suyun kaynaması (125 °C), yağ (150 °C); hasar yanma torkunu düşürüyor, sürtünmeyi artırıyor, %100'de motor kilitleniyor.
4. **Üç düğümlü lastik ısıl modeli** (`tires/tire-thermal.ts`, isteğe bağlı `layered`):
   - sırt yüzeyi (kayma ısısı, tutuş penceresi bununla), karkas (histerezis), iç hava;
   - şişirme basıncı iç hava sıcaklığıyla ideal gaz yasasına göre değişiyor ve Magic Formula'ya etkin basınç olarak giriyor;
   - E46'da açık.
5. **Node-beam deformasyon katmanı** (`softbody/node-beam.ts`), R5 kararı gereği araç dinamiğinden ayrı:
   - kütleli düğümler ve eksenel kirişler, sönüm;
   - ideal plastiklik (kalıcı uzama), kırılma (toplam gerinime göre);
   - yarı uzay temasları (zemin, duvar): ceza yayı, sönüm, Coulomb sürtünmesi;
   - alt adımlı yarı örtük Euler, kararlı adım otomatik hesaplanıyor;
   - enerji muhasebesi: kinetik, elastik, sönüm, plastik iş, kırılma, temas kaybı;
   - dikdörtgen kafes üretici (`boxLattice`).
   **Araç gövdesine henüz bağlanmadı** (aşağıda).
6. **Test pisti:** FMVSS 126 manevraları (yavaş artan direksiyon, sinüs + bekleme) ve elektronikleri açıp kapama seçenekleri.
7. **Telemetri ve sahne:**
   - yeni kanallar: ESC, sınırlayıcı, su/yağ sıcaklığı, hasar, karkas sıcaklığı, lastik basıncı;
   - `vehicle.html`'de motor ısısı, lastik ve elektronik göstergeleri.
8. **Benchmark:** node-beam katmanı ölçümü.
9. **Dokümantasyon:** ADR-023, yol haritasına Aşama 10, mimari tablo, README, bu rapor.

## Oluşturulan dosyalar

- `packages/physics-core/src/control/{esc,speed-limiter}.ts`, `src/engine/engine-thermal.ts`, `src/softbody/node-beam.ts`
- `packages/physics-core/test/{engine-thermal,tire-thermal-layered,node-beam}.test.ts`
- `packages/physics-tests/test/{electronics,engine-damage,tire-heat}.test.ts`
- `tools/benchmark/bench/node-beam.bench.ts`, `docs/test-reports/phase-9.md`

## Değiştirilen dosyalar

- `packages/physics-core/src/{index.ts,vehicle/vehicle.ts,engine/engine.ts,tires/tire-thermal.ts}`
- `packages/vehicle-data/src/vehicles/e46-m3-eu/{estimates,model}.ts`
- `tools/dyno/src/proving-ground.ts`, `tools/benchmark/src/run.ts`
- `packages/telemetry/src/vehicle-channels.ts`, `packages/game-client/src/vehicle-page.ts`
- `packages/physics-tests/test/e46-validation.test.ts`, `packages/game-client/test/disciplines.test.ts`
- `docs/architecture/README.md`, `README.md`

## Uygulanan denklemler

- **Hız sınırlayıcı:**
  - `e = v − v_maks`;
  - gaz çarpanı `= clamp(1 − k_p·max(e, 0) − k_i·∫e, 0, 1)`;
  - integral `0 ≤ ∫e ≤ 1/k_i`, gaz kesikken büyümez.
- **ESC:**
  - `r_ref = v·δ/(L·(1 + v²/v_ch²))`, `|r_ref| ≤ a_maks/v`;
  - `e = r − r_ref`, ölü bant `b = b₀ + b₁·|r_ref|`;
  - `P = min(k·(|e| − b), P_maks)`, tek tekerlek.
- **Motor ısısı:**
  - `C_s·Ṫ_s = f_d·(P_yakıt − P_i) + (1 − f_y)·P_s + G_ys·(T_y − T_s) − a·min(ε·ṁ_hava·c_p, k_pompa·ω)·(T_s − T_hava) − h_m·(T_s − T_hava)`;
  - `C_y·Ṫ_y = f_y·P_s − G_ys·(T_y − T_s) − G_karter(v)·(T_y − T_hava)`.
- **Motor hasarı:**
  - aşırı devir `ḋ = k·((ω − ω_mek)/ω_mek)²`; ısı kaynaklı terimler doğrusal;
  - etki: yanma `×(1 − 0.5·d)`, sürtünme `×(1 + 3·d)`.
- **Lastik:**
  - sırt, karkas ve iç hava düğümleri arasında iletim;
  - sırtta taşınım ve yol iletimi, karkasta yanak taşınımı, iç havada jant iletimi;
  - basınç `P = P_ayar·T_h/T_ref`.
- **Node-beam:**
  - `F = k·(l − l₀) + c·(v_j − v_i)·n`;
  - plastik iş `½k·[(l − l₀,eski)² − (l − l₀,yeni)²]`;
  - temas kaybı `−v_n·(F_n + k_c·d)·Δt`;
  - kararlı adım `Δt < (2/ω)(√(1+ζ²) − ζ)`, güvenlik katsayısı 0.3.

## Testler ve sonuçlar

`npm run check`: typecheck, test ve build başarılı. **40 test dosyası, 367 test, hepsi geçti.** Aşama 8'e göre 29 yeni test.

| Dosya | Test | Neyi doğruluyor |
|---|---|---|
| `physics-tests/test/electronics.test.ts` | 6 | ESC referans yalpa hızı formülü ve tavanı; tekerlek seçimi (aşırı/az dönme, iki yön, geri savrulma); az dönme gecikmesi, ölü bant, en düşük hız; hız sınırlayıcı bandı, kesme, koşullu integral; **E46 FMVSS 126 sinüs + bekleme, kuru ve ıslak asfalt** |
| `physics-tests/test/e46-validation.test.ts` | +1 | Sınırlayıcı açıkken en yüksek hız BMW'nin 250 km/h'si ±%1 (ölçülen 250.2 km/h) |
| `physics-core/test/engine-thermal.test.ts` | 7 | Parametre denetimi; her adımda enerji korunumu; rölantide ısınma süresi; termostat kapalıyken radyatör sıfır; seyirde denge; fan histerezisi; duran araçta tam yükte aşırı ısınma ve hasar; aşırı devir hasar formülü ve kilitlenme |
| `physics-tests/test/engine-damage.test.ts` | 3 | E46 120 km/h seyirde su 88–100 °C, yağ < 130 °C; normal tam gaz hızlanmada hasar yok; 160 km/h'de 5.'den 2.'ye yanlış viteste aşırı devir, hasar ve aynı devirde tork kaybı |
| `physics-core/test/tire-thermal-layered.test.ts` | 5 | Parametre denetimi; enerji korunumu; ideal gaz basıncı; kayma ısısında sırt > karkas > iç hava, sırt hızlı ısınır; yuvarlanma kaybında karkas en sıcak |
| `physics-tests/test/tire-heat.test.ts` | 1 | E46'da başlangıç basıncı, soğuk lastik basıncı, seyirde iç havanın ısınması ve basınç = P_ayar·T_h/T_ref |
| `physics-core/test/node-beam.test.ts` | 6 | İki kütle–yay periyodu (±%0.5) ve enerji korunumu; serbest uçuşta momentum korunumu ve rijit harekette kirişlerin uzamaması; ideal plastik kalıcı uzama; kırılma; duvara çarpmada enerji dengesi ve hatanın alt adımla birinci dereceden küçülmesi; ezilme, plastik işin payı, geri sekme |

### ESC doğrulaması (FMVSS 126 sinüs + bekleme)

Ölçütler testten önce standarttan alındı:
- direksiyon bitişinden 1.00 s sonra yalpa hızı ≤ tepe yalpa hızının %35'i;
- 1.75 s sonra ≤ %20'si;
- 5·A₀ ve üstü genliklerde 1.07 s'de yanal yer değiştirme ≥ 1.83 m.

A₀ (0.3 g veren simit açısı): kuru 19.9°, ıslak 20.6°. Genlikler 1.5·A₀'dan max(6.5·A₀, 270°)'ye.

| Araç ve zemin | ESC kapalı | ESC açık |
|---|---|---|
| Seri E46, kuru | 129° ve üstünde geçmiyor (1.00 s oranı 0.60–0.65) | Bütün genliklerde, iki yönde geçiyor; 5·A₀'da yer değiştirme 2.85 m |
| Seri E46, ıslak | 93° ve üstünde geçmiyor (0.63–0.71) | Bütün genliklerde, iki yönde geçiyor |
| Drift kurulumu (arka drift lastiği, yarı slick ön, LSD, drift hazır ayarı), kuru | 49° ve üstünde savruluyor | 107°'ye kadar geçiyor; 180° ve 270°'de geçmiyor (oran 0.9–1.3) |

Drift kurulumunda ESC'nin yetmemesi bulgu olarak bırakıldı: arka tutunma o kadar düşük ki tek ön tekerleği frenlemek yalpayı durduramıyor. Kazancı artırmak 180°'de sonucu kötüleştirdi.

Standart, filtreleme ve sürücü robotu ayrıntıları içeriyor; burada yalpa hızı filtresiz, sürücü programlı. Bu bir sertifikasyon değil, standardın ölçütleriyle yapılmış bir model doğrulaması.

### Diğer ölçülen değerler

- **Hız sınırlayıcı:** sınırlayıcı açık 250.2 km/h, kapalı 281.2 km/h (Aşama 6 ile aynı).
- **Motor ısısı:** seyirde su ≈ 90 °C; yağ 50 km/h'de 96 °C, 120 km/h'de 98 °C, 200 km/h'de 125 °C. Rölantide soğuk motorun termostat açılma sıcaklığına gelmesi 15–40 dk aralığında (rölantide ısınmanın bilinen yavaşlığı).
- **Yanlış vites:** 160 km/h'de 5.'den 2.'ye geçince motor 10 431 d/d'ye zorlandı, hasar %83. Bu, gerçek araçta da motoru bitiren türden bir hatadır; hasar hızı tahmini.
- **Lastik basıncı:** soğuk (20 °C) 2.20 bar → 120 km/h'de 5 dk sonra 2.32 bar (+%5.6). İç hava ≈ 37 °C, karkas ≈ 41 °C.
- **Node-beam çarpma:** 2.0 × 1.0 × 0.6 m, 180 düğümlü, 300 kg kafes 15 m/s'de duvara çarptı:
  - boyca 14 cm ezilme;
  - enerjinin %77'si plastik işe gitti;
  - geri sekme 3.1 m/s;
  - enerji hatası varsayılan adımda %3.2, üç kat küçük adımda %1.1.

### Testlerin ortaya çıkardığı sorunlar (gizlenmedi)

1. **Hız sınırlayıcıda integral birikmesi:** gaz tamamen kesikken integral büyümeye devam edince, hız sınırın altına indikten sonra gaz onlarca saniye kesik kalıyordu. Koşullu integral eklendi.
2. **ESC'nin direksiyon çevrilirken iç arka tekerleği frenlemesi:** yalpa hızının doğal gecikmesini az dönme sanıyordu ve sonraki aşırı dönmeyi büyütüyordu. Az dönme için 0.25 s süreklilik koşulu eklendi.
3. **Lastik iç havası başlangıçta dengede değildi:** T_ref ile hamurun en iyi sıcaklığı farklıyken iç hava ilk saniyede hızla soğuyordu. Bütün düğümler hamurun en iyi sıcaklığında başlıyor. E46'da ayar basıncının sıcaklığı sokak hamurunun en iyi sıcaklığı (47 °C). Jant iletkenliği düşürüldü, çünkü jantın ısıl kütlesi modelde yok ve ortam sıcaklığında sayılıyor.
4. **Skidpad değeri değişti:** 0.877 g'den 0.860 g'ye. Üç düğümlü modelde ince sırt yüzeyi uzun skidpad koşusunda ön lastiklerde en iyi sıcaklığı aşıyor. Regresyon değeri gerekçesiyle güncellendi. Kaynaklı hedef (Edmunds 0.87 g, [0.84, 0.90]) içinde.
5. **Drift hazır ayarının seri araçtaki etkisi kayboldu:** seri araçta denge 4.99°'den 5.18°'ye gitti, oysa Aşama 8'de 6.73°'den 5.71°'ye iniyordu. Seri araçta yalnızca arka kamber, basınç ve toe ayarlanabildiği için etki, ön lastiklerin ısınmasının yanında küçük kalıyor. Yön testi tam donanımda tutuldu (4.90° → 4.12°).
6. **Node-beam kırılması hiç olmuyordu:** kırılma ölçütü elastik gerinime bakıyordu, oysa ideal plastiklik elastik gerinimi akma sınırında tutuyor. Toplam gerinime geçildi.
7. **Node-beam temas enerjisi yanlış sayılıyordu:** kuvvet sıfıra kırpıldığında kayıp eksik hesaplanıyordu. Kayıp −v_n·(F_n + k·d) olarak düzeltildi. Kalan enerji hatası adım boyuyla doğru orantılı (birinci derece), testte bu da sınanıyor.

## Performans ölçümleri (`npm run bench`, tarayıcı dışında)

| Durum | Ortalama | p99 | 240 Hz bütçesinin %'si (p99) |
|---|---|---|---|
| Araç adımı (düz, viraj, kalkış) | 81–87 µs | 148–200 µs | %3.6–4.8 |
| Node-beam, 180 düğüm / 1535 kiriş (51 alt adım) | 6.7 ms | 12.4 ms | %298 |
| Node-beam, 1000 düğüm / 10 056 kiriş (183 alt adım) | 129 ms | 188 ms | %4519 |

- ESC, sınırlayıcı, motor ısısı ve üç düğümlü lastik araç adımının maliyetini ölçülebilir biçimde değiştirmedi.
- **Node-beam şu hâliyle gerçek zamanlı değil.** Açık entegrasyon sert kirişlerde ve hafif düğümlerde çok alt adım istiyor. Gerçek zaman için seçenekler: örtük entegrasyon, daha az düğüm (≈ 50–100) ile kaba gövde kafesi, Web Worker ve WebAssembly. Karar Aşama 10 sonrasına bırakıldı (R5, R12).

## Bilinen sorunlar

- **Node-beam araç gövdesine bağlı değil:** çarpışma algılama (araç–dünya, R10), kafesin gövdeye bağlanması ve görsel örgü yok. Kafes bağımsız doğrulandı.
- **Node-beam gerçek zamanlı değil** (yukarıda).
- **ESC yalnızca yalpa hızına dayanıyor;** yanal kayma açısı (β) tahmini yok. Aşırı düşük arka tutunmada (drift kurulumu) yetmiyor.
- **Motor ısıl katsayıları ve hasar hızları tahmini.** Soğuk motorda artan sürtünme, ısıya bağlı ateşleme geri çekme ve vuruntu yok.
- **Lastikte sırt boyunca (iç/orta/dış) sıcaklık dağılımı ve aşınma yok.** Jantın ısıl kütlesi yok.
- **Launch control yok;** kalkış TCS ve programlı debriyajla yapılıyor.
- **Fren balatası ve disk parçaları, motor parçaları** hâlâ parça şemasında değil.

## Tamamlanmayan özellikler

- Node-beam'in araca bağlanması, çarpışma algılama, mekanik bileşen hasarı (ör. çarpmada bükülen salıncak).
- β tahminli ESC, launch control.
- Sırt boyunca lastik sıcaklığı, aşınma; jant ısısı.
- Gelişmiş motor simülasyonu (vuruntu, ateşleme haritası, motor parçalarının etkileri).

## Aşama 10 hedefleri — Garajda canlı 3B görünüm (kullanıcının isteği)

Ana gereksinim belgesinde Aşama 9'dan sonrası yok. Aşama 10 kullanıcının isteğiyle eklendi.

1. `garage.html`'de dönebilen 3B araç görünümü.
2. Parça takılıp sökülünce görünüm anında değişiyor: jant, lastik, kanat, splitter, roll cage ve kabuk koltuk ayrı adlandırılmış düğümler.
3. Sürüş yüksekliği, kamber ve toe kaydırıcıları aracın fizik modelinin hesapladığı duruşu gösteriyor: araç yerine oturtulup yuvarlatılıyor, süs değil.
4. Kütle merkezi ve aks yükleri sahnede işaretli; değişiklik öncesi ve sonrası karşılaştırma.
5. Gövde modeli: yeniden dağıtıma ve değiştirmeye izin veren açık lisanslı (CC0/CC-BY) bir GLB bulunursa o kullanılacak, kaynağı ve lisansı depoya yazılacak. Bulunmazsa model Blender'da betikle, parçaları ayrı düğümler olarak otomatik üretilecek.
