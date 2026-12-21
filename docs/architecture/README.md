# Mimari

Durum: **Aşama 10** (2026-12-21). Bu belge her aşamada güncellenir.

## 1. Paketler

Monorepo, npm workspaces ile yönetilir. Paketler derleme adımı olmadan doğrudan TypeScript kaynağını dışa aktarır (`"exports": { ".": "./src/index.ts" }`). Vite, Vitest ve Node 24 `.ts` dosyalarını doğrudan çalıştırır.

| Paket | Görev | Durum |
|---|---|---|
| `@ccs/physics-core` | Bağımsız fizik çekirdeği | Aşama 1: `math/`, `rigid-body/`, `integration/`, `simulation/`, `diagnostics/`. Aşama 2: `engine/` (MVEM + ECU), `drivetrain/` (PGS sürtünme çözücüsü, debriyaj, şanzıman, RWD/FWD/AWD), `differential/`. Aşama 3: `collision/` (zemin sorgusu), `tires/` (MF 6.1, karkas geçici modeli, yüzeyler, hamurlar), `suspension/` (köşe, direksiyon), `vehicle/` (birleşik araç çözücüsü). Aşama 4: `brakes/`, `aerodynamics/`, `control/` (ABS, TCS). Aşama 9: `control/` ESC ve hız sınırlayıcı, `engine/engine-thermal.ts` (su/yağ ısısı, hasar), üç düğümlü lastik ısısı, `softbody/` (node-beam deformasyon katmanı, araca bağlı değil) |
| `@ccs/units` | Veri girişi ve arayüz için birim dönüşümleri | Aşama 0: tamamlandı ve test edildi |
| `@ccs/vehicle-data` | Araç/parça verileri, şemalar, veri kaynağı takibi | Aşama 0: kaynak (provenance) şeması. Aşama 5: parça şeması (`schemas/part.ts`), BMW E46 M3 AB coupe manuel verisi (`vehicles/e46-m3-eu/`: kaynaklar, ölçülmüş değerler, tahmini değerler, fizik modeli). Aşama 8: ayar olanakları şeması (`schemas/adjustability.ts`), E46 parça kataloğu (`parts/e46-m3-catalog.ts`, 21 genel parça, hepsi tahmini) |
| `@ccs/physics-tests` | Paketler arası testler: mimari kuralları, ileride entegre fizik senaryoları | Mimari testleri, paketler arası sabit tutarlılığı |
| `@ccs/game-client` | Three.js / WebGL2 istemcisi | Aşama 1: rijit cisim doğrulama sahnesi (Dzhanibekov), koordinat eşlemesi, ortam bilgisi. Aşama 2: `dyno.html` motor dinamometresi ve hızlanma sayfası. Aşama 3: `vehicle.html` araç dinamiği sahnesi (senaryolar, canlı telemetri). Aşama 7: araç seçimi (E46 M3 / sentetik), klavye sürüş girdisi modülü (`input/driver-input.ts`), test pisti (`scenes/test-track.ts`), telemetri CSV indirme. Aşama 8: garaj mantığı (`garage/`: bütçe, envanter, tak/sök, sürümlü JSON kayıt, disiplin ölçütleri) ve `garage.html`. Aşama 10: garajda canlı 3B görünüm (`garage/static-pose.ts` fizikten statik duruş, `garage/visual-state.ts` parça/ayar → görünür durum ve göstergeler, `garage/garage-view.ts` three.js çizimi, `public/models/generic-coupe.glb`) |
| `@ccs/benchmark` (`tools/benchmark`) | Grafikten bağımsız performans ölçümü | NaN denetimi, rijit cisim, motor ve aktarma organı, bütün araç adımı ölçümleri |
| `@ccs/dyno` (`tools/dyno`) | Motor dinamometresi, kaymasız hızlanma düzeneği, sentetik test verisi, test pisti | Aşama 2: `npm run dyno`. Aşama 3: sentetik lastik ve araç. Aşama 6: `proving-ground.ts` (programlanmış sürücüyle hızlanma, ara hızlanma, fren, en yüksek hız, skidpad). Aşama 8: mesafe işaretleri (402 m), skidpad aks kayma açıları |
| `@ccs/tuning-system` | Modifiye sistemi ve ayar profilleri | Aşama 5: `buildVehicle` (temel araç + parçalar → VehicleParams, dinamik kütle, sürüş yüksekliği, parça etkileri), `checkCompatibility`. Aşama 8: ayar olanaklarının birleştirilmesi, `applySetup`/`validateSetup`/`currentSetup`, disiplin hazır ayarları |
| `@ccs/telemetry` | Telemetri kaydı ve akışı | Aşama 6: `TelemetryRecorder` (fizik adımından bağımsız sabit frekanslı kanallar, istatistik, eşik geçişi, CSV), standart araç kanalları |
| `tools/car-model` (npm paketi değil) | Garaj modelinin üreticisi | Aşama 10: `generate_coupe.py` (Blender `bpy` modülüyle genel coupe gövdesi ve değiştirilebilir parçalar, GLB çıktısı) |
| `tools/telemetry-viewer`, `tools/vehicle-validator` | Araçlar | Henüz oluşturulmadı (Aşama 5, 6) |

Boş klasör veya iskelet dosya bilerek oluşturulmadı. Bir paket, ilk gerçek ve test edilmiş içeriğiyle birlikte eklenecek. Böylece yapılmamış bir iş yapılmış gibi görünmez.

### physics-core içinde planlanan modüller

`math/`, `rigid-body/`, `integration/`, `simulation/` (Aşama 1, mevcut) · `engine/`, `drivetrain/`, `differential/` (Aşama 2, mevcut) · `suspension/`, `tires/`, `collision/` zemin sorgusu, `vehicle/` (Aşama 3, mevcut) · `brakes/`, `aerodynamics/` (Aşama 4) · `thermal/` (Aşama 2–4'e yayılır) · `diagnostics/` (mevcut).

## 2. Bağımlılık kuralları

Bu kurallar `packages/physics-tests/test/architecture.test.ts` ile otomatik olarak denetlenir. İhlal eden değişiklikte test başarısız olur.

```
units ─────────────┐
physics-core ──────┼──► vehicle-data ──► tuning-system
   │               │                          │
   └──► telemetry ◄┘                          │
            │                                 ▼
            └──────────────────────────► game-client  (Three.js yalnızca burada)
```

1. Hiçbir pakette hazır fizik veya araç motoru bağımlılığı olamaz: cannon, rapier, ammo, physx, jolt, oimo, matter-js ve benzerleri.
2. `physics-core` hiçbir pakete bağımlı olamaz. Kaynak kodu yalnızca kendi `src/` klasöründeki dosyaları göreli yolla içe aktarabilir.
3. `physics-core` DOM veya WebWorker tip kütüphanelerini yüklemez. Tarayıcı API'si kullanılırsa tip denetimi başarısız olur.
4. İç bağımlılıklar `ALLOWED_INTERNAL_DEPS` tablosundaki yönde olmak zorundadır. Yeni bir kenar eklemek mimari bir karar sayılır ve bu belgeye ADR olarak yazılır.
5. `three` paketine yalnızca `game-client` bağımlı olabilir.

Bu testlerin gerçekten çalıştığı doğrulandı: `physics-core`'a geçici olarak `import 'three'` ve `import … from '@ccs/units'` eklendiğinde test iki ihlali de yakaladı (bkz. test raporu).

## 3. Mimari kararlar (ADR)

### ADR-001 — npm workspaces ve kaynak-öncelikli paketler
Makinede pnpm yok; npm workspaces ek bir araç gerektirmeden yeterli. İç paketler derlenmeden `.ts` kaynağını dışa aktarır. Böylece paket değişikliği anında her yerde görünür ve derleme sırası sorunu çıkmaz. Yayınlanabilir bir paket gerekirse o paket için ayrı bir derleme adımı eklenir.

### ADR-002 — Birim dönüşümleri ayrı pakette (`@ccs/units`)
MASTER_PROMPT §2.2 dönüşümleri veri girişi ve arayüz katmanıyla sınırlıyor. Dönüşümleri fizik çekirdeğinden ayrı bir pakete koymak ve çekirdeğin bu paketi içe aktarmasını yasaklamak, kuralı yalnızca belgede bırakmak yerine makineyle denetlenebilir hale getiriyor.

### ADR-003 — Fizik çekirdeği tarayıcısız ve bağımlılıksız
`physics-core` DOM tiplerini yüklemiyor ve hiçbir pakete bağımlı değil. Bütün testler Node ortamında koşuyor. Her test koşusu, çekirdeğin tarayıcı olmadan çalıştığını yeniden kanıtlıyor.

### ADR-004 — İç sıcaklık birimi Kelvin (gereksinimden sapma)
MASTER_PROMPT birim listesinde °C yazıyor. Fizik içinde **Kelvin** kullanılacak, arayüz °C gösterecek. Gerekçe: projenin ihtiyaç duyduğu denklemlerin bir kısmı mutlak sıcaklık gerektiriyor:
- emme havası yoğunluğu, ρ = p / (R·T): turbo, intercooler ve motor hava kütlesi;
- ışınım, q = εσT⁴: fren diski soğuması;
- ideal gaz ilişkisi: lastik iç basıncının sıcaklıkla değişimi.

Bu denklemlere °C girilirse kod hata vermeden yanlış sonuç üretir. Sıcaklık farkı kullanan denklemler (konveksiyon, ısı kapasitesi) iki birimde de aynı sonucu verir. Kelvin, SI temel birimidir.

### ADR-005 — Açısal hız rad/s, devir yalnızca arayüzde
Motor ve tekerlek hızları fizik içinde rad/s olarak tutulur. "RPM" yalnızca `@ccs/units` ile gösterim ve veri girişinde kullanılır.

### ADR-006 — Kendi benchmark aracımız
Vitest 5'te `bench` API'si değişti. Ayrıca fizik adımı için ortalama süre yetmez: 240 Hz'de takılmayı kuyruk gecikmesi (p99, en kötü değer) belirler. `tools/benchmark` örnek başına ölçüm yapar ve 240 Hz bütçesine (4.167 ms) oranla raporlar. Benchmark'lar Node içinde, GPU'dan bağımsız çalışır (`npm run bench`).

### ADR-007 — TypeScript 7 (native derleyici)
Kurulumda güncel TypeScript sürümü 7.1.2'ydi. Strict ayarlar (`noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` dahil) sorunsuz çalışıyor. Yeni bir ana sürüm olduğu için bir derleyici hatasıyla karşılaşılırsa 5.x/6.x sürümüne dönmek tek satırlık bir değişikliktir.

### ADR-008 — Koordinat sistemleri
Fizik dünyası sağ el ve z yukarı; araç gövdesi ISO 8855 (x ileri, y sola, z yukarı). Araç dinamiği literatürü ve ölçüm verilerinin çoğu bu kuralı kullanır, bu yüzden veri girişinde eksen dönüştürme hatası riski azalır. Three.js y-yukarı kullanır. Eşleme (three = (x, z, −y)) bir dönüştür, yansıma değildir; yalnızca `game-client/src/rendering/coords.ts` içinde yapılır ve test edilir. Ayrıntı: [docs/physics/rigid-body.md](../physics/rigid-body.md).

### ADR-009 — Rijit cisim durumu ve entegratör
Açısal durum ω yerine dünya çerçevesinde açısal momentum L olarak tutulur. Öteleme simplektik Euler ile, yönelim midpoint üstel harita ile entegre edilir. Gerekçe ve ölçümler: [docs/physics/rigid-body.md](../physics/rigid-body.md) §4. Özetle Euler yönelimi 60 s'de enerjiyi %18 büyütürken midpoint sapmayı ~1e-7'de tutuyor; ek maliyet adım başına ~0.2 µs.

### ADR-010 — Değişmez ihlalinde 'halt' politikası
Oyun içinde NaN/Inf oluşursa simülasyon son geçerli duruma döner, durur ve hatayı gösterir. Bozuk durumla devam etmek veya hatayı sessizce düzeltmek yerine bu yol seçildi (MASTER_PROMPT §15.12, "hataları gizleme").

### ADR-011 — Motor: ortalama değerli motor modeli (MVEM)
Tork tablosu yerine hava yolu + yanma + pompalama + sürtünmeden oluşan bir model seçildi (R6). Gerekçe: motor parçaları (eksantrik, manifold, piston, gaz kelebeği) modelde fiziksel bir parametreye karşılık gelmeli (MASTER_PROMPT §2.1). Ayrıca rakım, sıcaklık, kısmi gaz ve motor freni tablo olmadan doğru yönde çıkar. Yayımlanmış tam gaz tork eğrisi, η_v kalibrasyonuyla (provenance: calibrated) modele bağlanır. Manifold yarı-statiktir; turbo eklendiğinde dinamik duruma geçilecek. Ayrıntı: [docs/physics/powertrain.md](../physics/powertrain.md).

### ADR-012 — Aktarma organı: hız düzeyinde PGS sürtünme çözücüsü
Debriyaj, LSD, motor iç sürtünmesi ve dişli kayıpları, açık tork formülü (T = C·sign Δω) yerine, kapasitesi sınırlı itmeler olarak projected Gauss–Seidel ile çözülür. Gerekçe: yapışma/kayma geçişi sert bir problemdir; açık formül kilit noktasında titrer ve 240 Hz'de kararsızdır. PGS her dt'de kararlıdır ve momentum korur. Vitesteyken giriş mili ayrı serbestlik derecesi değildir (rijit dişli); sistem 5–6 serbestlik derecelidir. Ölçülen maliyet: Powertrain.step ~7 µs. Aşama 3–4'te lastik ve fren aynı çözücüye eklenecek (fren = yere karşı sürtünme elemanı).

### ADR-013 — Yeni bağımlılık kenarları: `@ccs/dyno`
`tools/dyno` → physics-core; `game-client` → dyno (inceleme sayfası); `benchmark` → dyno (sentetik test verisi). Sentetik motor/aktarma verisi dyno paketinde durur; physics-core testleri kendi kopyasını kullanır, çünkü physics-core başka pakete bağımlı olamaz. Bu küçük tekrar bilinçli bir tercihtir.

### ADR-014 — Araç: tek birleşik genelleştirilmiş hız sistemi
Gövde (6), dört süspansiyon sıkışması (4) ve aktarma organı (5–6) tek bir hız düzeyi sisteminde çözülür (n = 15–16). Kütle matrisi Lagrange'dan kesin olarak kurulur: `M = diag(m_s, I_s) + Σ m_u J_hᵀJ_h + Σ J_k j jᵀ`. Lastik kuvvetleri, amortisörler, yuvarlanma direnci ve aktarma organı sürtünmeleri aynı PGS çözücüsünde (ADR-012) çözülür. Lastik ve amortisör "yumuşak eleman"dır (sönüm + sapma + kapasite).

Gerekçe:
- Askısız kütle ile gövde arasında gecikmeli (lagged) kuvvet alışverişi 240 Hz'de sert tekerlek zıplaması modunda kararsızlık yaratır.
- Tekerlek dönüşü ile lastik kuvveti ayrı çözülürse R1 sertliği geri gelir.
- Birleşik sistemde tepki torkları (motor yuvarlanma torku, tekerlek ivmelenmesinin yunuslama momenti) ve jiroskopik bağlaşımlar ayrıca kodlanmadan çıkar.

Gövde World'de kalır: çözülen hızlar World'ün entegratörüne eşdeğer kuvvet ve moment olarak verilir. World açısal momentumu sakladığı için gövde jiroskopik terimi momente geri eklenir (bkz. [suspension-tires.md §4.3](../physics/suspension-tires.md)). Ölçülen maliyet: World.step + araç ≈ 60 µs (Node, Ryzen 7 2700X), 240 Hz bütçesinin ~%1.5'i. Aşama 4'te frenler aynı sisteme yere karşı sürtünme elemanı olarak eklenecek.

### ADR-015 — Lastik: MF 6.1 alt kümesi, MF'nin birleşik kayma fonksiyonları
Lastik modeli Pacejka MF 6.1 alt kümesidir; katsayı adları TIR dosyasıyla aynıdır. Birleşik kayma, sürtünme elipsi yerine MF'nin kendi G ağırlık fonksiyonlarıyla hesaplanır: TIR verisiyle tutarlıdır ve yayımlanmış katsayıları doğrudan kullanır. Bu, "açık kararlar" listesindeki birleşik kayma sorusunu kapatır.

İşaret kuralı (ISO lastik çerçevesi):
- `κ = −V_sx/|Vx|`;
- `tan α = −V_cy/|Vx|`;
- Ky > 0;
- lastik kamberi `γ = −asin(a·n)`.

Kullanılmayanlar: sıcaklık, aşınma, şişme hızı, sıfır hız Mz düzeltmeleri.

### ADR-016 — Lastik geçici davranışı: karkas sapması modeli, PGS içinde örtük
Kayma, karkasın boylamasına ve yanal sapmasından (u, v) hesaplanır. Gevşeme boyu `σ = K/C_karkas` yük ve basınçla değişir. Bir adımda `u⁺ = A + B·V_s` örtük olarak doğrusallaştırılır ve lastik kuvveti PGS'ye yumuşak eleman olarak girer.

Bu yaklaşım R1'i kapatır:
- v → 0'da tanımsızlık yoktur;
- duran lastik yay gibi davranır (eğimde tutar);
- tekerlek dönüşünün sertliği örtük çözümle aşılır.

Karkas sönümü hızla söner (`carcassDampingFadeSpeed`): düşük hızdaki salınımı söndürür, yüksek hızdaki gevşeme tepkisini değiştirmez.

**Aşama 4 eki:** `σ` sabit `K/C` değil, o anki kayma noktasındaki eğimden hesaplanır (`σ = max(∂F/∂κ', 0.05·K)/C`); `κ'` sürekli tutulur. Sabit `σ` ile kayan lastikte fiziksel olmayan büyük sapma birikiyor ve araç durunca geri boşalıyordu. Ayrıntı: [suspension-tires.md](../physics/suspension-tires.md).

### ADR-017 — Yüzeyler ve hamurlar: ölçek faktörü, tahmini veri
Zemin türü ve lastik hamuru, MF ölçek faktörleri (μ, K, yük hassasiyeti, eğrilik) ve yuvarlanma direnci eki olarak etkir. Gevşek zeminlerde (çakıl, çim, toprak) hamura özgü bir tutunma çarpanı (`looseSurfaceGrip`) eklenir. Bütün değerler `estimated`'dır ve yalnızca göreceli karşılaştırma içindir. Gerçek ralli veya çakıl lastiği davranışı (kar/çamur kazıma kuvveti, sürükleme) modelde yoktur. Sıcaklık pencereleri Aşama 4 (fren/lastik ısınması) ve Aşama 9'a bırakıldı.

### ADR-018 — Fren, ABS/TCS ve aerodinamik
- Fren torku, tekerleğin gövdeye göre dönüş satırında yuvarlanma direnciyle aynı Coulomb sürtünme elemanına eklenen kapasitedir (ADR-012): kilitlenme ve kayma geçişi titreşimsizdir. Hidrolik zincir pedal → servo → ana silindir → oran valfi → hat gecikmesi → kaliper; disk ısısı toplu kütle, balata μ(T) tablosu (fade) ve enerjiyle orantılı aşınma.
- ABS ve TCS fren modelinden ayrı modüllerdir; yalnızca tekerlek hızlarını görür, sabit örnekleme frekansında çalışır, çıktıları örneklemeler arasında tutulur. TCS integrali `[0, 1/k_i]` aralığında sınırlıdır (anti-windup).
- Aerodinamik, basınç merkezli elemanlar listesidir; kuvvetler her elemanın noktasında uygulandığı için yunuslama/yalpa/sapma momentleri kendiliğinden oluşur. Rüzgâr sabit + esinti; hava yoğunluğu ortamdan.
- Lastik sıcaklığı tek düğümlü toplu modeldir; hamurun sıcaklık penceresi tepe μ'yü ölçekler. Ayrıntılı termal model Aşama 9'da.
Denklemler: [brakes-aero.md](../physics/brakes-aero.md).

### ADR-019 — Araç verisi üç katmanlı; modifiye sistemi tam yeniden hesap
- Araç verisi üç dosyadır: **kaynaklar** (`SourceRef`), **ölçülmüş değerler** (yalnızca kaynakta doğrudan yazanlar) ve **tahmini değerler** (yayımlanmayan her model parametresi, notlu). Fizik modeli (`model.ts`) bu ikisinden VehicleParams kurar; modelde kaynağı olmayan sayı yoktur. Araca özgü olmayan genel değerler (yakıt ısıl değeri, karkas katsayıları, ABS ayarı…) alt sistem başına tek bir `estimated` kayıtta toplanır.
- Motorun hacimsel verim eğrisi üreticinin tepe tork ve tepe güç noktalarına ve tahmini ara noktalara **kalibre** edilir (ADR-011 yöntemi).
- Pazar: AB coupe, 6 vites manuel (kullanıcı kararı, 2026-12-21). ABD kaynakları yalnızca AB sayfasında olmayan, pazardan bağımsız değerler için kullanılır ve notla belirtilir.
- `tuning-system` her kurulumda kütle özelliklerini bütün elemanlardan yeniden hesaplar. Yayı değişmeyen aksta yay ön yükü sabit kalır (eklenen kütle aracı alçaltır); yayı değişen aksta ön yük istenen sürüş yüksekliğine göre ayarlanır. Parça yalnızca modellenmiş etki türleriyle fiziği değiştirir; diğerleri `notModeled` olarak raporlanır (§2.1). Fiyat ve uyumluluk fiziğe girmez (R14).
- Yeni bağımlılık kenarları (izinli tabloda zaten vardı): `vehicle-data → physics-core` (model kurmak için), `physics-tests → vehicle-data, tuning-system, dyno` (entegrasyon testleri).

### ADR-020 — Test pisti, kaynaklı hedef aralıkları ve kalibrasyon kaydı
- Performans testleri programlanmış, deterministik bir sürücüyle yapılır (`tools/dyno/src/proving-ground.ts`). Kalkışta debriyaj motor devrini tutacak biçimde kaydırılır; araçta DSC bulunduğundan kalkış TCS açık yapılır. Vites değiştirme devri ve süresi parametredir.
- Hedefler test yazılmadan önce kaynağıyla ve aralık olarak tanımlanır (R9). Kalibrasyonda hedef olarak kullanılan ölçümler testlerde yalnızca "kalibrasyon korunuyor mu" diye dar toleransla sınanır; bağımsız ölçümler doğrulama sayılır.
- Kalibre edilen her parametre `calibrated` olarak, önceki değeri, yöntemi ve referans kaynağıyla kaydedilir. Kalibrasyon için model kurucusu geçici değer alır (`E46M3ModelOverrides`); yayımlanan model her zaman veri dosyasındaki değerlerle kurulur.
- Regresyon testleri aşama sonundaki değerleri ±%1.5 ile kilitler.

### ADR-021 — Sahne: girdi ve zemin modülleri saf ve test edilebilir
- Klavye girdisi (`DriverInput`) tarayıcıdan bağımsız bir modüldür: ikili tuşları zaman tabanlı rampalarla pedal ve direksiyona çevirir; direksiyon hızı ve sınırı araç hızıyla azalır; vites değişiminde otomatik debriyaj. Fizik frekansından bağımsızdır ve Node testlerinde sınanır.
- Test pisti zemini tek bir analitik fonksiyondur (yükseklik + analitik gradyan + yüzey türü); fizik ve görsel örgü aynı fonksiyonu kullanır. Yokuş yüksekliği eğim profilinin kesin integralidir (sayısal integral, adım sayısı değiştikçe süreksizlik yaratıyordu).
- Fizik–görsel senkronizasyonu Aşama 1'deki gibi kalır: sabit 240 Hz adım, render `World.interpolatedReferencePose(alpha)` ile ara değer.
- Web Worker kararı (R12) hâlâ açık: tek iş parçacığında E46 adımı tarayıcı dışında ölçüldüğü gibi bütçenin ≈ %3–4'ü.

### ADR-022 — Garaj: ayar parça değildir; donanım ayar olanağını belirler
- Ayar (setup) kütleyi değiştirmez; takılı donanımın izin verdiği sınırlar içinde parametre seçer. Hangi ayarın hangi aralıkta yapılabileceğini seri araç (`BaseVehicle.adjustability`) ve parçalar (`PartDefinition.adjustments`) belirler. Parçanın verdiği olanak aynı aks ve büyüklük için seri aracınkinin yerini alır; aynı olanağı iki parça veremez.
- Geçersiz ayar sessizce kırpılmaz, hata verir. Parça değişince artık geçersiz olan ayar alanları ayıklanır ve kullanıcıya bildirilir.
- Aynı fizik parametresini iki parça değiştiremez (uyumsuzluk); sonuç takılma sırasına bağlı olmamalı.
- Ekonomi (bütçe, envanter, fiyat) ve kayıt biçimi `game-client/src/garage/` içinde saf işlevlerdir; fizik paketleri fiyatı görmez (R14). Kayıt `schemaVersion` taşır; okuyucu bir dönüştürücü tablosuyla eski sürümleri yükseltir, daha yeni sürümü reddeder, katalogda olmayan parça ve geçersiz ayarı atıp uyarır. Okunamayan kayıt silinmez.
- Disiplin hazır ayarları genel kurallardır ve gerekçeleriyle döner; kalibre değildir. Ölçütler test pistindeki deneylerden gelir; uydurma puan yoktur.

### ADR-023 — İleri simülasyon: elektronikler ayrı modül, deformasyon ayrı katman
- ESC ve hız sınırlayıcı, ABS ve TCS gibi yalnızca algılayıcıları (tekerlek hızları, yalpa hızı, direksiyon açısı) gören ayrı modüllerdir (MASTER_PROMPT §8). ESC'nin fren isteği ABS'nin girişine verilir; ESC frenlemesi de kilitlenmeden korunur. ESC FMVSS 126 sinüs + bekleme ölçütleriyle doğrulanır.
- Motor ısısı ve hasarı motor modelinden ayrı bir modüldür; motor modeline yalnızca iki çarpan (yanma ve sürtünme) üzerinden etki eder. Bütün katsayılar tahminidir.
- Lastik ısıl modeli tek düğümlü (varsayılan) veya üç düğümlüdür (`thermal.layered`); üç düğümlüde etkin şişirme basıncı iç hava sıcaklığından hesaplanır ve Magic Formula'ya girer.
- Node-beam deformasyonu R5 kararı gereği araç dinamiğinden ayrı bir katmandır (`softbody/`): kendi alt adımlı entegratörü ve enerji muhasebesi vardır, araç gövdesine henüz bağlı değildir. Açık entegrasyon 180 düğümde bile 240 Hz bütçesini aşıyor (Aşama 9 raporu); gerçek zamanlı kullanım için örtük entegrasyon, kaba kafes veya Worker/WASM kararı açıktır.

### ADR-024 — Garajın 3B görünümü fizik duruşunu gösterir; model betikle üretilir
- Görünüm hiçbir duruşu kendisi hesaplamaz. Kurulumun çözülmüş parametreleriyle araç düz zemine konur, el freni çekili oturtulur ve boşta 3 m/s yuvarlanır (`static-pose.ts`, test pistinin `startSession`/`setRolling` işlevleri). Gövde yüksekliği, yunuslama, yalpa, göbek konumları, tekerlek ekseni (kamber, toe), köşe yükleri ve kütle merkezi bu fizik durumundan okunur. Yuvarlanma, duran lastikte toe ve kamberin kilitlediği yanal kuvvetleri boşaltır.
- Geometrisi olmayan her değer (diferansiyel, son çevrim, yay, amortisör tıkı, viraj demiri deliği, lastik basıncı, aero yükü) çözülmüş fizik parametrelerinden okunan bir göstergedir; ayrı bir "gösterim değeri" tutulmaz. Önce/sonra karşılaştırması gösterge kimlikleri üzerinden yapılır.
- Görünür parçalar parça kimliğinden değil, takılı parçanın yuvasından ve etkisinden seçilir (ör. `rear-wing` yuvası, `wheel` ve `tireCompound` etkileri); yeni bir katalog parçası aynı yuvayı kullanıyorsa görünüm değişmeden çalışır.
- Gövde modeli depoda, `tools/car-model/generate_coupe.py` ile betikten üretilir. Neden: araştırılan hazır E46 modelleri ya oyunlardan çıkarılmış (yeniden dağıtılamaz), ya ücretli, ya da lisansı belirsizdi; değiştirmeye ve yeniden dağıtmaya açıkça izin veren (CC0/CC-BY) bir E46 modeli bulunamadı. Betikle üretilen model genel bir coupe'tur (E46'nın BMW ölçülerinde, kopyası değil), deponun kendi çıktısıdır ve her zaman yeniden üretilebilir.
- Model fizik referans çerçevesinde üretilir (orijin arka aks altında zeminde, tasarım sürüş yüksekliğinde). glTF'nin +Y yukarı dönüşümü ADR-008 eşlemesiyle aynı olduğu için gövde düğümleri dönüşümsüz kullanılır. Tekerlek parçaları birim boyuttadır ve fizik parametresinden (yarıçap) ve BMW verisinden (ETRTO genişliği, jant çapı) ölçeklenir. Düğüm adları `garage/model-contract.ts`'te sözleşmedir ve test edilir.

### Açık kararlar (henüz verilmedi)
- **Fizik Web Worker'da mı çalışacak?** Araç adımı tek iş parçacığında bütçenin ≈ %4'ü; node-beam katmanı ve garajdaki ölçümler (birkaç saniye) Worker gerektirebilir.
- **Node-beam gerçek zamanlı nasıl olacak?** Örtük entegrasyon, kaba kafes (≈ 50–100 düğüm) veya WebAssembly. Aşama 9'da ölçüldü, karar verilmedi.
- **Şasi burulma rijitliği nasıl modellenecek?** Gövde rijit. Aşama 9'da node-beam katmanı kuruldu ama gövdeye bağlanmadı; roll cage gibi parçaların rijitlik etkisi bu bağlantıyı bekliyor. Bkz. R5.
- **Kinematik süspansiyon (ani merkez göçü, gerçek bağlantı geometrisi):** Aşama 5'te E46 geometrisi verisi gelince, tek doğrultulu modelin yetip yetmediği o verilerle sınanacak.

## 4. Yol haritası

Aşama 0–9 ana gereksinim belgesindeki (`MASTER_PROMPT.md`) plandır. Sonrası kullanıcının isteğiyle eklendi:

- **Aşama 10 — Garajda canlı 3B görünüm (tamamlandı):** garaj sayfasında parça ve ayar değişikliklerini anında gösteren 3B araç; duruş fizikten, gövde Blender betiğiyle üretilmiş genel coupe. Bkz. ADR-024 ve [Aşama 10 raporu](../test-reports/phase-10.md).

## 5. Komutlar

| Komut | Ne yapar |
|---|---|
| `npm test` | Bütün testleri Node ortamında çalıştırır |
| `npm run typecheck` | Her paketi kendi `tsconfig.json`'u ile strict modda denetler |
| `npm run bench` | Fizik benchmark'larını çalıştırır |
| `npm run dev` | Oyun istemcisini başlatır (Vite, http://localhost:5173) |
| `npm run build` | Oyun istemcisinin production build'ini alır |
| `npm run check` | typecheck + test + build |
| `npm run dyno` | Sentetik motorun dyno tablosu ve kaymasız hızlanma koşusu |
