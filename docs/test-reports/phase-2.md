# Aşama 2 raporu — Güç aktarımı

Tarih: 2026-12-21 · Dal: `phase-2/powertrain` (`phase-1/physics-core` üzerinden) · Ortam: Aşama 0 raporundakiyle aynı (Node 24, Windows 11, Ryzen 7 2700X).

## Yapılan çalışmalar

1. **Motor modeli** (`physics-core/src/engine/`): ortalama değerli motor modeli (MVEM; ADR-011, R6 kapandı).
   - **Hava yolu:** sıkıştırılabilir gaz kelebeği akışı (boğulmuş akış dahil), yarı-statik manifold çözümü, artık gaz düzeltmesi, egzoz karşı basıncı.
   - **Tork:** Otto verimi × kayıp faktörü, zengin karışım (λ haritası), pompalama torku, piston hızına bağlı FMEP sürtünmesi.
   - **Ortam koşulları:** ortam basıncı ve sıcaklığı (rakım, sıcak gün) modelin doğal girdisidir.
2. **ECU** (`Engine` sınıfı):
   - rölanti PI kontrolü (anti-windup)
   - histerezisli devir kesici
   - yavaşlamada yakıt kesme
   - minimum yanma hızı (stop)
   - marş motoru
   - yakıt tüketimi
3. **η_v kalibrasyonu** (`calibration.ts`): yayımlanmış tam gaz tork eğrisinden hacimsel verim eğrisi çıkarılır; elde edilemeyen hedef reddedilir.
4. **Sürtünme çözücüsü** (`drivetrain/friction-solver.ts`): hız düzeyinde projected Gauss–Seidel. Kapasiteler itmelere bağlı olabilir (LSD). Önceki adımın itmeleriyle başlar (warm start). ADR-012.
5. **Aktarma organı** (`drivetrain/drivetrain.ts`):
   - motor ataleti, debriyaj, şanzıman (ileri/geri/boş, senkromeçli vites değişimi), final dişli, dört tekerlek;
   - **RWD, FWD ve AWD** (orta diferansiyel, tork bölüşümü α);
   - kayıplar: yöne bağlı dişli verimi, sabit sürüklenme, viskoz kayıp;
   - motor iç sürtünmesi yere karşı bir sürtünme elemanı (duran motor titremez).
6. **Diferansiyel** (`differential/`): açık, kaynaklı ve lamelli LSD (1 / 1.5 / 2-way, ön yük).
7. **Powertrain:** motor ve aktarma organının adım sırası.
8. **`tools/dyno` (`@ccs/dyno`):**
   - kararlı durum dyno taraması;
   - ECU dahil zaman adımlı dyno noktası;
   - kaymasız hızlanma düzeneği (test düzeneği, lastik yok);
   - sentetik test verisi;
   - `npm run dyno` CLI.
9. **Tarayıcı sayfası** `dyno.html`: tork ve güç eğrileri (ayrı grafikler, tek eksen), hız ve devir–zaman grafikleri, ortam/gaz/vites karşılaştırması, araç ipucu, tablo görünümü.
10. **Benchmark:** motor ve aktarma organı ölçümleri.
11. **Dokümantasyon:**
    - [docs/physics/powertrain.md](../physics/powertrain.md)
    - ADR-011, ADR-012, ADR-013
    - R6 durumu ve paket tablosu güncellendi

**Veri notu:** Bu aşamada **gerçek araç verisi kullanılmadı**. Bütün testler ve sayfalar SENTETİK bir motor (atmosferik 3.0 L, 6 silindir) ve araç (1500 kg, RWD) ile çalışıyor; dosyalarda bu açıkça yazılı. BMW E46 M3 / S54 verisi, kaynak takibiyle birlikte Aşama 5'te eklenecek.

## Oluşturulan dosyalar

- `packages/physics-core/src/math/table1d.ts`
- `packages/physics-core/src/engine/{air,engine-model,engine,calibration}.ts`
- `packages/physics-core/src/drivetrain/{friction-solver,drivetrain,powertrain}.ts`
- `packages/physics-core/src/differential/differential.ts`
- `packages/physics-core/test/{fixtures,engine.test,drivetrain.test}.ts`
- `tools/dyno/`: `package.json`, `tsconfig.json`, `src/{index,engine-dyno,acceleration,synthetic,cli}.ts`, `test/dyno.test.ts`
- `tools/benchmark/bench/powertrain.bench.ts`
- `packages/game-client/dyno.html`, `src/dyno-page.ts`, `src/charts/line-chart.ts`
- `docs/physics/powertrain.md`, `docs/test-reports/phase-2.md`

## Değiştirilen dosyalar

- `packages/physics-core/src/index.ts`: yeni modüllerin dışa aktarımı.
- `packages/physics-tests/test/architecture.test.ts`: `@ccs/dyno` kenarları (ADR-013).
- `packages/game-client/{package.json,vite.config.ts,index.html}`: dyno bağımlılığı, çok sayfalı build, Aşama 2 sayfasına bağlantı.
- `tools/benchmark/{package.json,src/run.ts}`, kök `package.json` (`dyno` betiği).
- `docs/architecture/README.md`, `docs/architecture/requirements-review.md`.

## Uygulanan fizik denklemleri

Tam liste ve gerekçeler [powertrain.md](../physics/powertrain.md) içinde. Özet:

**Hava yolu**
- Gaz kelebeği akışı: `ṁ = C_d·A·p₀/√(RT₀)·Ψ(p_m/p₀)`; boğulmuş akışta Ψ* = 0.6847.
- Silindire giren hava: `ṁ_sil = η_v·f_art·p_m/(RT)·V_d·ω/4π`.
- Manifold: `ṁ_gaz = ṁ_sil` koşuluyla p_m ikiye bölme yöntemiyle çözülür.

**Tork**
- Endike verim: `η_i = k·(1 − r_c^(1−γ))`.
- `T_end = η_i·Q_AID·min(ṁ_yakıt, ṁ_hava/AFR)/ω`.
- `T_pomp = −V_d(p_eg − p_m)/4π`.
- `T_sürt = V_d·FMEP(S_p)/4π`.

**Aktarma organı**
- Kütle matrisi: `M = ΣJ·gᵀg`.
- PGS: `λ ← clamp(λ − v/(gM⁻¹gᵀ), ±C·dt)`.

**Kayıplar**
- Çekişte kayıp `(1 − η)|T|`.
- Motor freninde kayıp `(1/η − 1)|T|`.

**Diferansiyel**
- `T_yavaş − T_hızlı ≤ T_ön + k·|T_giriş|`.
- k, güç akış yönüne göre seçilir.

## Testler ve sonuçlar

`npm run check`: typecheck, test ve build başarılı. **15 test dosyası, 160 test, hepsi geçti.** Aşama 1'e göre 47 yeni test eklendi:

| Dosya | Test | Neyi doğruluyor |
|---|---|---|
| `physics-core/test/engine.test.ts` | 21 | Tablo interpolasyonu; Ψ fonksiyonu (boğulmuş akış değeri, kritik oranda süreklilik); manifold kütle korunumu (< 1e-9); tam gaz BMEP 8–14 bar; BSFC (en iyi kısmi yük 220–300 g/kWh, tam gaz < 360); fren verimi 0.27–0.37; gaz konumuyla monotonluk; motor freni (negatif, devirle artar, 3000 rpm'de 20–80 N·m); rakımda tork hava yoğunluğu oranında (±%2); sıcak havada tork düşüşü; η_v kalibrasyonu (1e-6) ve elde edilemeyen hedefin reddi; rölanti (800 ± 15 rpm, salınım < 10 rpm); marşla çalışma; devir kesici; yavaşlamada yakıt kesme (stop etmeden rölantiye dönüş); kontak kapalıyken tam durma; yakıt tüketimi integrali; parametre doğrulama |
| `physics-core/test/drivetrain.test.ts` | 21 | PGS tek eleman kilitlenme (momentum) ve kayma (Δω = −C·dt/J); debriyajın anlık kilitlenmesinde indirgenmiş atalet ile momentum korunumu (1e-9); sabit kapasiteyle kaymanın kesin ayrık çözümü ve kilitlenme hızı; ayrık debriyaj; vites değişiminde hızların korunması; verimin iki yönde sabit hız dengesi (1e-9); kayıpsız sistemde iş = kinetik enerji değişimi (1e-9); diferansiyeller (açık: eşit tork; kaynaklı: eşit hız; LSD çekiş, 1-way, 1.5-way ve 2-way kilit torkları, 1e-6); FWD = RWD'nin aynası; AWD tork bölüşümü 0.4; kilitli orta diferansiyel; debriyaj bırakılınca stop; kademeli kalkış; 240/480/960 Hz yakınsaması (< %0.1) |
| `tools/dyno/test/dyno.test.ts` | 5 | Zaman adımlı Engine = kararlı durum çözümü (1e-9, 15 nokta); güç = T·ω; vites sırası ve devir sınırı; 0–100 süresinin dt bağımsızlığı (< %1); en yüksek vitesteki son hızın bağımsız kuvvet dengesine eşitliği (±%0.5) |
| `physics-tests/test/architecture.test.ts` | (mevcut) | Yeni `@ccs/dyno` kenarları tabloda; physics-core hâlâ bağımlılıksız |

Makullük aralıkları, testler yazılmadan önce genel motor mühendisliği bilgisine dayanarak belirlendi ve test dosyasının başında yazılı. Sentetik motor için bilerek geniş tutuldular. Bunlar bir aracın doğrulaması değildir.

### Testlerin ortaya çıkardığı sorunlar (gizlenmedi)

1. **Kapalı kelebekte süreksiz pompalama torku:** Kelebek alanı 0 iken ω → 0'da pompalama torku süreksizdi ve statik sürtünmeye rağmen motoru geri döndürebiliyordu. Zorunlu `leakageArea` eklendi ve özel durum kaldırıldı.
2. **Diferansiyel kilit torku 2 katı çıkıyordu:** `e_sol − e_sağ` satırına uygulanan λ itmesi, tekerlekler arasında 2λ fark yaratıyor. Satır ½ ile ölçeklendi; kapasite artık doğrudan `T_yavaş − T_hızlı` sınırı. LSD testleri bu hatayı yakaladı.
3. **`kineticEnergy()` eski giriş mili hızını kullanıyordu:** Vites takıldıktan sonra tekerlek hızı elle değiştirilince enerji yanlış hesaplanıyordu. Vitesteyken giriş hızı artık tekerleklerden türetiliyor.
4. **Kontak kapalıyken motor −1.2e-17 rad/s'de duruyor:** Bu bir yuvarlama düzeyi sapma, geri dönme değil. Test `|ω| < 1e-12` olarak yazıldı ve bu açıkça not edildi.
5. **Hızlanma düzeneğinde vites sürekli büyüyordu:** Sürücü modelindeki bir mantık hatası (CLI çalıştırılınca yakalandı). Tek seferlik bayrakla düzeltildi.

## Görsel doğrulama (tarayıcı)

`http://localhost:5173/dyno.html` incelendi:

- Tork ve güç eğrileri çiziliyor.
- 2000 m seçildiğinde referansla karşılaştırma görünüyor: tepe tork 262 → 210 N·m (%80). Hava yoğunluğu oranı 0.82; sürtünme rakımla azalmadığı için fren torku daha çok düşüyor.
- Araç ipucu bütün serileri gösteriyor.
- Hız ve devir–zaman grafiklerinde vites değişimleri görünüyor.
- Konsol hatası yok.

Çizgi sonu etiketleri dar pencerede kesiliyordu; kısa etiketlere geçildi (tam ad lejantta).

## Performans ölçümleri

`npm run bench` (Node 24, Ryzen 7 2700X):

| Durum | p50 | p99 | 240 Hz bütçesinin p99 payı |
|---|---|---|---|
| Engine.update (hava yolu + ECU) | 5.70 µs | 6.60 µs | %0.16 |
| steadyState (tek nokta) | 5.66 µs | 7.73 µs | %0.19 |
| Drivetrain.step (açık diferansiyel) | 4.34 µs | 6.36 µs | %0.15 |
| Drivetrain.step (2-way LSD, kayan) | 6.46 µs | 8.59 µs | %0.21 |
| Powertrain.step (motor + aktarma) | 7.27 µs | 10.65 µs | %0.26 |

**PGS yakınsaması** (3 s, kayan debriyaj + kayan LSD senaryosu): ortalama 8, en fazla 11 yineleme; bağıl kalıntı ≤ 1e-13.

**Tarayıcı:** 30 s'lik hızlanma simülasyonu (7200 adım) ve 66 dyno noktası birlikte ~60–120 ms'de hesaplanıyor.

**Motor adımı maliyeti:** Bütçe sorun değil; motor adımının çoğu manifold ikiye bölme çözümünden geliyor (48 yineleme). Gerekirse Newton veya bir önceki adımdan başlatma ile hızlandırılabilir.

## Bilinen sorunlar

- **Motor torku adım içinde sabit** (adım başındaki ω ile hesaplanıyor). Yakınsama testleri hatanın 240 Hz'de < %0.1 olduğunu gösteriyor. Daha sert motor dinamiğinde (turbo) yeniden ölçülmeli.
- **Kaymasız kalkışta devir düşüyor:** Lastik kayması olmadığı için debriyaj bırakılırken motor ~1500 rpm'e iniyor. Bu düzeneğin bir yapay sonucu; gerçek kalkış Aşama 3'teki lastik modeliyle değerlendirilecek. Hızlanma süreleri bu yüzden performans iddiası değildir.
- **LSD yön seçimi:** Taşıyıcı dururken "çekiş" kabul ediliyor. Duran araçta motor freni yönünde tork tanımsız sayılıyor.
- **Debriyaj kapasitesi pedalla doğrusal;** debriyaj sıcaklığı ve aşınması yok.
- **Vites değişiminde senkromeç enerjisi ihmal ediliyor** (giriş mili ataleti küçük).
- **`Drivetrain.step` adım başına küçük bir dizi kopyası oluşturuyor** (`Float64Array.from`); GC baskısı Aşama 7 profilinde değerlendirilecek.
- **Rölanti PI kazançları** yalnızca sentetik motor için ayarlandı.
- **Sentetik test verisi iki yerde var** (`physics-core/test/fixtures.ts` ve `tools/dyno/src/synthetic.ts`). Bu bilinçli bir tercih (ADR-013).

## Tamamlanmayan özellikler

- **Motor termal modeli:** soğutma suyu ve yağ sıcaklığı, yağ basıncı, motor hasarı. Plan gereği bu aşamaya alınmadı; MASTER_PROMPT'a göre ayrıntılı termal modeller ve mekanik hasar Aşama 9'da (ileri simülasyon).
- **Vuruntu sınırı ve ateşleme avansı:** η_i sabit bir faktör.
- **Dinamik manifold;** turbo ve kompresör (Aşama 5, modifiye).
- **Vuruntu ve gelişmiş motor simülasyonu:** Aşama 9.
- **Viskoz LSD, Torsen, elektronik kilit;** otomatik ve çift kavramalı şanzıman.
- **Frenler:** PGS'ye yere karşı sürtünme elemanı olarak eklenecek (Aşama 4).
- **Lastikler:** tekerlek torkları şimdilik dışarıdan veriliyor (Aşama 3).
- **E46 M3 / S54 verisi:** henüz yok (Aşama 5). Tork eğrisi kalibrasyonu, kaynak takibiyle o aşamada yapılacak.

## Aşama 3 hedefleri — Lastik, süspansiyon, zemin teması

1. **Zemin sorgusu:** düzlem ve yükseklik alanı, temas noktası ve normali (R15).
2. **Süspansiyon:** yay, amortisör, viraj denge çubuğu. İlk sürümde tekerlek dikey serbestlik derecesi ve geometri (kamber, toe) yaklaşımı.
3. **Lastik modeli:** Pacejka Magic Formula (boylamasına, yanal, birleşik kayma; karar burada verilecek), yük hassasiyeti, rölaksasyon uzunluğu.
4. **Tekerlek dönüş dinamiğinin sertliği (R1):** Lastik boylamasına kuvveti PGS'ye kapasitesi sınırlı bir eleman olarak mı eklenecek, yoksa örtük tekerlek adımı mı kullanılacak? 240 Hz'de düşük hız kararlılığı testle gösterilecek.
5. **Bağlantı:** Powertrain tekerlek torkları ↔ lastik kuvvetleri ↔ rijit gövde (World).
6. **Testler:**
   - durgun araçta yük dağılımı;
   - sabit yarıçaplı virajda yanal ivme;
   - patinaj ve blokaj;
   - düşük hızda (v → 0) titreşimsiz durma;
   - 240/480/960 Hz yakınsaması.
