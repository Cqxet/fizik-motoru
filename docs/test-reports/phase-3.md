# Aşama 3 raporu — Süspansiyon ve lastikler

Tarih: 2026-12-21 · Dal: `phase-3/suspension-tires` (`phase-2/powertrain` üzerinden) · Ortam: Aşama 0 raporundakiyle aynı (Node 24, Windows 11, Ryzen 7 2700X).

## Yapılan çalışmalar

1. **Zemin sorgusu** (`collision/ground.ts`): düz zemin, eğimli düzlem, analitik fonksiyon zemini ve yükseklik alanı (çift doğrusal ara değer, analitik gradyan). Her örnek yükseklik, normal ve yüzey türü döndürür (R15 kapandı).
2. **Lastik modeli** (`tires/`):
   - Pacejka **MF 6.1** alt kümesi: saf ve birleşik kayma (MF G fonksiyonları), yük hassasiyeti, basınç, kamber itkisi, geri döndürme momenti (ADR-015).
   - Dikey yay-sönüm ve etkin yuvarlanma yarıçapı.
   - Hıza bağlı yuvarlanma direnci.
   - **Karkas sapması geçici modeli** (gevşeme boyu); örtük doğrusallaştırılarak PGS'ye yumuşak eleman olarak girer (ADR-016, **R1 kapandı**).
3. **Yüzeyler** (kuru/ıslak asfalt, çakıl, çim, toprak, kerb) ve **hamurlar** (sokak, spor, yarı slick, slick, drift, ralli): MF ölçek faktörleri. Bütün değerler tahminidir (ADR-017).
4. **Süspansiyon** (`suspension/`):
   - köşe başına tek serbestlik derecesi; ani merkez yaklaşımıyla yuvarlanma merkezi yüksekliği ve anti-dive/anti-squat;
   - yay (ön yük, hareket oranı), iki hızlı ve iki yönlü amortisör, ilerleyen tampon, sarkma sınırı, viraj demiri;
   - sıkışmayla kamber ve toe değişimi;
   - caster/KPI ekseni etrafında direksiyon;
   - Ackermann oranlı direksiyon; statik ön yük hesabı.
5. **Birleşik araç çözücüsü** (`vehicle/vehicle.ts`, ADR-014): gövde + 4 köşe + aktarma organı tek genelleştirilmiş hız sistemindedir (n = 15–16).
   - Kütle matrisi Lagrange'dan kesin olarak kurulur.
   - Jiroskopik, merkezcil ve Coriolis terimleri açıktır.
   - Lastik, amortisör, yuvarlanma direnci ve aktarma sürtünmeleri PGS'de çözülür.
   - Asılı kütle özellikleri toplamdan çıkarılır.
6. **Altyapı değişiklikleri:**
   - `FrictionSolver`: yumuşak elemanlar, değişken kütle matrisi (`setMassMatrix`, ayırmasız Cholesky tersi `SymmetricInverter`).
   - `Drivetrain`: rotor listesi ve genelleştirilmiş sisteme gömülebilen API (`writeVelocities` / `beginStep` / `addGeneralizedForces` / `readVelocities`). Aşama 2 davranışı değişmedi; 42 aktarma ve motor testi aynen geçiyor.
7. **Tarayıcı sahnesi** `vehicle.html`:
   - Three.js ile gövde, yönlendirilen, kamberli ve dönen tekerlekler, lastik kuvveti okları, fiziğin kullandığı zeminden örülen arazi;
   - 8 senaryo: serbest klavye sürüşü, statik, kalkış, sabit viraj, slalom, tümsek, düşme, yan eğim;
   - zemin ve hamur seçimi, 4 kamera;
   - canlı telemetri: fizik adımına bağlı 120 Hz kayıt; tekerlek yükleri, κ, α, q, gövde açıları ve ivmeleri; araç ipucu ve tablo görünümü.
8. **Sentetik araç ve lastik:** `@ccs/dyno` (`syntheticVehicle`, `syntheticTire`); physics-core testlerinin kendi kopyası var (ADR-013).
9. **Benchmark:** bütün araç adımı (3 senaryo).
10. **Dokümantasyon:**
    - [docs/physics/suspension-tires.md](../physics/suspension-tires.md)
    - ADR-014…017
    - R1, R7, R15 durumları
    - paket tablosu

**Veri notu:** Bu aşamada **gerçek araç verisi kullanılmadı**. Lastik katsayıları, süspansiyon, kütle ve atalet SENTETİKTİR (≈1500 kg arkadan itişli sedan, 225/45R17 mertebesinde lastik). Bu dosyalarda ve sayfada açıkça yazılı. Yüzey ve hamur katsayıları `estimated`'dır. E46 M3 verisi Aşama 5'te gelecek.

## Oluşturulan dosyalar

- `packages/physics-core/src/math/dense.ts`
- `packages/physics-core/src/collision/ground.ts`
- `packages/physics-core/src/tires/{magic-formula,tire,surface,compounds}.ts`
- `packages/physics-core/src/suspension/{suspension,steering}.ts`
- `packages/physics-core/src/vehicle/vehicle.ts`
- `packages/physics-core/test/{tire,vehicle}.test.ts`
- `tools/benchmark/bench/vehicle.bench.ts`
- `packages/game-client/vehicle.html`
- `packages/game-client/src/{vehicle-page.ts, scenes/vehicle-scene.ts, scenes/vehicle-scenarios.ts, telemetry/ring-buffer.ts, styles/viz.css}`
- `packages/game-client/test/ring-buffer.test.ts`
- `docs/physics/suspension-tires.md`, `docs/test-reports/phase-3.md`

## Değiştirilen dosyalar

- `packages/physics-core/src/drivetrain/{friction-solver,drivetrain}.ts`: yumuşak eleman, değişken kütle matrisi, gömülebilir aktarma organı.
- `packages/physics-core/src/index.ts`: yeni dışa aktarımlar.
- `packages/physics-core/test/fixtures.ts`: sentetik lastik ve araç.
- `tools/dyno/src/synthetic.ts`, `tools/dyno/test/dyno.test.ts`: sentetik araç ve oturma testi.
- `tools/benchmark/src/run.ts`.
- `packages/game-client/`:
  - `dyno.html`: stil ortak `viz.css`'e taşındı, Aşama 3 bağlantısı eklendi.
  - `vite.config.ts`: `vehicle` girişi eklendi.
  - `src/charts/line-chart.ts`: çizgi sonu etiketlerinin çakışma önleme.
- `docs/architecture/README.md`, `docs/architecture/requirements-review.md`.

## Uygulanan fizik denklemleri

Tam liste ve gerekçeler [suspension-tires.md](../physics/suspension-tires.md) içinde. Özet:

**Lastik**
- MF: `F = D·sin(C·atan(Bx − E(Bx − atan Bx))) + SV`.
- Birleşik kayma: `Fx = Gxα·Fx0`, `Fy = Gyκ·Fy0 + SVyκ`.
- `Fz = max(0, Cz(p)·δ + c·δ̇)`, `δ = R0 cos γ − H`, `Re = R0 − δ/3`.
- Karkas: `u̇ = V_sx − |Vx|u/σ`, `σ = K/C`, `κ' = u/σ`.
- Örtük: `u⁺ = A + B·V_s`, `F ≈ f0 − D·V_s`.

**Süspansiyon**
- `göbek = h₀ + q·s`, `s ∝ (tan φ, ±h_rc/t, 1)`.
- `F_yay = max(0, F_ön + k·MR²·q)` + tamponlar.
- Amortisör parçalı doğrusal (MR²).
- `F_arb = k(q_l − q_r)`.

**Araç**
- `M = diag(m_s, I_s) + Σ m_u J_hᵀJ_h + Σ J j jᵀ`.
- Yanlılık terimleri: `−ω×Iω`, `−J_hᵀm_u(ω×(ω×r) + 2ω×q̇s)`, `−ω×h·a`, `−h·ȧ_bağıl` ve `+h·ω·∂a/∂q`.
- World'e verilen moment: `τ = (I ω⁺ − L)/dt + ω×Iω`.

## Testler ve sonuçlar

`npm run check`: typecheck, test ve build başarılı. **18 test dosyası, 207 test, hepsi geçti.** Aşama 2'ye göre 47 yeni test eklendi.

| Dosya | Test | Neyi doğruluyor |
|---|---|---|
| `physics-core/test/tire.test.ts` | 23 | **MF:** tek fonksiyon simetrisi; eğim = analitik K (1e-4); makullük (μ 0.9–1.3, tepe κ 0.08–0.2, tepe α 4–12°, Ky 800–1600 N/°, pnömatik iz 15–45 mm); kayma sonrası düşüş; yük duyarlılığı; Ky'nin PKY2·Fz0'da zirvesi; kamber itkisi ve PDY3; basınç etkisi; Mz işareti. **Birleşik kayma:** karşılıklı azalma; sürtünme sınırı ≤ 1.02·D. **Yüzey ve hamur:** ölçekleme; ralli/çakıl karşılaştırması. **Geçici kayma:** σ/V anında %63 tepki (0.58–0.68); duran lastik yayı F ≈ C·v; havada sıfırlanma. **Diğer:** zemin türleri (gradyan = sonlu fark); SymmetricInverter (1e-12, SPD olmayanı reddi) |
| `physics-core/test/vehicle.test.ts` | 20 | **Statik:** ΣFz = mg (1e-6); aks yükleri (±%0.5); kaymama; asılı kütle geri eklenince toplam kütle merkezi (1e-12); %15 yan eğimde < 2 mm/10 s; %5 eğimde serbest yuvarlanma ivmesi analitik (±%3). **Dikey:** düşme sonrası durulma ve yuvarlanınca statik yüksekliğe dönüş (±1 mm); havada doğrusal ve açısal momentum (birinci derece yakınsama); bounce/pitch frekansı (±%5). **Yük aktarımı:** yanal tam moment dengesi (±%3) ve basit formül (±%10); yuvarlanma gradyanı (±%12); squat ve %100 anti-squat; boyuna yük aktarımı + tekerlek ataleti (±%3). **Yol tutuş:** tek iz sapma hızı (±%8); ıslak/kuru oranı; slick/sokak oranı; titreşimsiz durma; çimde patinaj. **Sayısal:** 240/480/960 Hz yakınsaması (< %1); tümsek geçişi. **Geometri:** Ackermann (1e-9); caster/KPI kamber değişimi (±%15) |
| `game-client/test/ring-buffer.test.ts` | 3 | Telemetri halkası: sıra, taşma, kanal denetimi |
| `tools/dyno/test/dyno.test.ts` | +1 | Sentetik araç düz zeminde oturur, ΣFz = mg |

Beklenen değerler analitik bağıntılardan, testten önce hesaplandı: moment dengesi, Milliken yuvarlanma gradyanı, doğrusal tek iz modeli, eğimde yuvarlanma, momentum korunumu. Toleranslar test içinde gerekçelendirildi.

**Ölçülen değerler** (sentetik araç, kuru asfalt):

| Büyüklük | Model | Analitik / beklenen |
|---|---|---|
| Sapma hızı, 15 m/s, simit 0.5 rad | tek iz modelinin 0.949 katı | 1 (±%8). Yük aktarımıyla aks viraj rijitliğinin düşmesi ve kamber etkisi tek iz modelinde yok |
| Yuvarlanma gradyanı (0.65 g) | 3.30 °/g | 3.05 °/g (+%8). Analitik model jacking ve lastik yanal esnekliğini içermez |
| Basit yanal yük aktarımı | m·a_y·h'nin 1.063 katı | Fark, gövde yatınca kütle merkezinin kayması ve jiroskopik momentten geliyor. Tam moment dengesi %3 içinde |
| En büyük a_y | kuru 0.94 g · ıslak 0.72 g · slick 1.31 g | ıslak/kuru 0.77 (μ ölçeği 0.7); slick/sokak 1.40 (μ 1.35) |
| 240 ve 480 Hz'in 960 Hz'e göre farkı (3 s viraj) | hız 1.3e-4, 4.3e-5 · sapma hızı 1.4e-4, 4.8e-5 | < %1 |
| Havada momentum hatası (0.5 s) | doğrusal 9.3e-6, açısal 8.6e-5 (240 Hz); dt ile doğrusal küçülür | O(dt) |

### Testlerin ortaya çıkardığı sorunlar (gizlenmedi)

1. **Gövdenin jiroskopik terimi iki kez sayılıyordu.** World açısal momentumu saklayıp ω'yı yeni yönelimle türettiği için `ω×Iω` etkisi zaten oradaydı. Havada doğrusal momentum hatası 1.3e-3'te kalıyor, dt ile küçülmüyordu. Moment terimi geri eklenince hata 1.7e-5 oldu ve birinci dereceden yakınsadı.
2. **Tekerlek ekseninin gövdeye göre dönmesinden gelen jiroskopik bağlaşım eksikti.** Kamber değişimi ve direksiyon dönen tekerleğin eksenini değiştirir. Açısal momentum hatası ~5e-5'te taban yapıyordu. `−h·ȧ_bağıl` (gövde) ve `h·ω·∂a/∂q` (q satırı, Lagrange) eklendi; hata dt ile doğrusal küçülüyor.
3. **World yerçekimi çift ekleniyordu:** araç ilk denemede havaya kalktı. Kuvvet "üzerine ekle" yerine çözümün tamamı olarak yazıldı.
4. **Düşmeden sonra gövde 4 mm yüksekte kalıyor.** Eğik süspansiyon doğrultusu inişte iz genişliğini değiştirir; durgun lastik bunu yanal karkas yayıyla tutar (~9 mm sapma, 1.4 kN). Bu gerçek bir fiziksel davranış (ayar ölçümünden önce aracın yuvarlatılmasının sebebi). Test, yuvarlanınca statik yüksekliğe dönüşü (0.4 mm) doğrulayacak biçimde yazıldı.
5. **İlk test beklentilerindeki hatalar** (model değil, test): caster/KPI kamber beklentisi KPI etkisini unutuyordu; basit yük aktarımı formülü kütle merkezi kaymasını ve dönen ataleti içermiyordu; momentum testinde ilk göbek konumu doldurulmamıştı ve araç zemine değiyordu. Bunlar analitik ifadeler tamamlanarak düzeltildi; toleranslar gevşetilmedi.
6. **Lastik testleri:** PEY3 kasıtlı asimetri verdiği için simetri testleri PEY3 = 0 ile yazıldı. Karkas sönümü yüksek hızda gevşeme tepkisini bozuyordu (0.94); hızla sönen karkas sönümü eklendi.

## Görsel doğrulama (tarayıcı)

`http://localhost:5173/vehicle.html` incelendi:

- **Sabit viraj:** dış tekerlek yükleri artıyor; gövde dışa yatıyor (0.65 g'de 2.1°); kayma açıları ve q grafikleri beklenen yönde; ΣFz/mg = 1.000.
- **Kalkış (yan kamera):** burun kalkıyor (−1°), arka tekerleklerde ileri yönlü tahrik oku, arka yük okları büyük.
- **Tümsek:** FL → RL → FR → RR sırasıyla ~14 kN, ~70 mm tepki.
- Konsol hatası yok.

Sahne incelenirken bulunan ve düzeltilen sorunlar:
- Telemetri kare hızında kaydediliyordu ve 70 ms'lik tümsek olaylarını kaçırıyordu; fizik adımına bağlı 120 Hz kayda geçildi.
- q halkası senaryo değişince temizlenmiyordu.
- Küçük değerli eksenlerde ("0.00 0.00") ve zaman ekseninde biçim sorunu vardı.
- Altı grafiği birden çizmek 15 ms sürüyor ve takılma yaratıyordu; grafikler karelere dağıtıldı.

**Not:** İnceleme sırasında tarayıcı paneli çoğu zaman gizli (arka plan sekmesi) olduğu için sayfadaki kare süresi ve simülasyon hızı ölçümleri (40–600 ms kare) güvenilir değildir. Araç adımı tarayıcıda ayrıca, rAF'tan bağımsız ölçüldü: **75 µs**.

## Performans ölçümleri

`npm run bench` (Node 24, Ryzen 7 2700X), World.step + araç, invariant denetimi dahil:

| Senaryo | p50 | p99 | 240 Hz bütçesinin p99 payı |
|---|---|---|---|
| Düz, 3. vites, sabit gaz | 57.4 µs | 134.7 µs | %3.2 |
| Viraj, ~0.8 g | 57.0 µs | 100.3 µs | %2.4 |
| Kalkış patinajı, 1. vites tam gaz | 60.2 µs | 93.3 µs | %2.2 |

**PGS yakınsaması** (10 s, n = 15):

| Senaryo | Ortalama yineleme | En çok | Sınıra (40) ulaşma |
|---|---|---|---|
| Düz | 10.8 | 15 | yok |
| Viraj | 9.1 | 15 | yok |
| Patinaj | 12.9 | 18 | yok |

Durgun oturmanın ilk saniyelerinde sınıra ulaşılıyor; kalan bağıl artık ≤ 2e-9 (tolerans 1e-10).

Önceki aşama ölçümleri değişmedi: Powertrain.step 7.0 µs p50.

## Bilinen sorunlar

- **Süspansiyon kinematiği doğrusal ve tek doğrultulu:** yuvarlanma merkezi göçü yok, kamber ve toe doğrusal kazançlı. Büyük yatma açılarında gerçek bağlantı geometrisinden sapar. Aşama 5'te E46 geometrisiyle sınanacak.
- **Direksiyon konum kontrollü:** kolon torku, scrub ve mekanik iz kuvveti yok. Direksiyon geri beslemesi Aşama 7'de.
- **Tekerleğin çapraz ataleti** ihmal edildi.
- **Tek noktalı temas:** lastik izinden kısa tümseklerde zarf etkisi yok.
- **Sapma hızı tek iz modelinin %5 altında; yuvarlanma gradyanı analitikten %8 yüksek.** Toleranslar içinde ve yönleri açıklanabilir, ama kaynaklar ayrıca ayrıştırılmadı.
- **Hıza bağlı terimler açık** (adım başı): O(dt) hata. Yakınsama testleri 240 Hz'de < %0.02 sapma gösteriyor.
- **Yüzey/hamur verileri tahmini;** gevşek zeminde kazıma ve sürüklenme kuvvetleri yok. Ralli lastiği yalnızca bir tutunma çarpanı.
- **Statik oturmada PGS yineleme sınırına ulaşılıyor** (artık ≤ 2e-9). Gerçek zamanlı bütçeyi etkilemiyor ama çözücü ön koşullaması değerlendirilebilir.
- **Tarayıcıda viz CSS'i ortak dosyaya taşındı;** `index.html` (Aşama 1) kendi stilini kullanmaya devam ediyor.

## Tamamlanmayan özellikler

- **Fren, ABS, TCS, aerodinamik:** Aşama 4. Frenler PGS'ye yere karşı sürtünme elemanı olarak girecek.
- **Lastik sıcaklığı ve aşınması:** Aşama 4 (ısınma) ve Aşama 9 (ayrıntılı termal).
- **Şasi burulma rijitliği** (R5): gövde rijit.
- **E46 M3 süspansiyon ve lastik verisi:** Aşama 5.
- **Pist örgüsünden zemin:** Aşama 7 (`Ground` arayüzü hazır).

## Aşama 4 hedefleri — Fren ve aerodinamik

1. **Hidrolik fren sistemi:** pedal → ana silindir → hat basıncı → kaliper pistonu → balata sürtünmesi → disk torku; ön/arka dağılım valfi. Fren torku PGS'de tekerlek dönüş satırında kapasiteli sürtünme elemanı (blokaj kararlı olmalı).
2. **El freni** (arka).
3. **Fren ısınması:** disk sıcaklığı (Kelvin), balata sürtünme katsayısının sıcaklıkla değişimi (fade); lastik sıcaklığı için başlangıç.
4. **ABS ve TCS:** kayma oranı tabanlı denetleyiciler, sensör örnekleme ve hidrolik gecikme ile.
5. **Aerodinamik:** sürüklenme (C_d·A), ön/arka kaldırma kuvveti (downforce), basınç merkezi, rüzgâr (sabit ve esintili), hava yoğunluğu ortamdan.
6. **Testler:**
   - 100–0 frenleme mesafesi ve analitik μ sınırı;
   - ABS'li/ABS'siz durma ve yönlendirilebilirlik;
   - blokajda titreşimsiz durma;
   - fren fade'i;
   - son hız = güç/sürüklenme dengesi;
   - downforce ile yanal ivme artışı;
   - yan rüzgârda sapma;
   - 240/480/960 Hz yakınsaması.
