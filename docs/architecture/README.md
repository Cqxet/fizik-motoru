# Mimari

Durum: **Aşama 1** (2026-12-21). Bu belge her aşamada güncellenir.

## 1. Paketler

Monorepo, npm workspaces ile yönetilir. Paketler derleme adımı olmadan doğrudan TypeScript kaynağını dışa aktarır (`"exports": { ".": "./src/index.ts" }`). Vite, Vitest ve Node 24 `.ts` dosyalarını doğrudan çalıştırır.

| Paket | Görev | Durum |
|---|---|---|
| `@ccs/physics-core` | Bağımsız fizik çekirdeği | Aşama 1: `math/`, `rigid-body/`, `integration/`, `simulation/`, `diagnostics/`. Aşama 2: `engine/` (MVEM + ECU), `drivetrain/` (PGS sürtünme çözücüsü, debriyaj, şanzıman, RWD/FWD/AWD), `differential/` |
| `@ccs/units` | Veri girişi ve arayüz için birim dönüşümleri | Aşama 0: tamamlandı ve test edildi |
| `@ccs/vehicle-data` | Araç/parça verileri, şemalar, veri kaynağı takibi | Aşama 0: yalnızca kaynak (provenance) şeması ve doğrulayıcısı. Araç verisi yok |
| `@ccs/physics-tests` | Paketler arası testler: mimari kuralları, ileride entegre fizik senaryoları | Mimari testleri, paketler arası sabit tutarlılığı |
| `@ccs/game-client` | Three.js / WebGL2 istemcisi | Aşama 1: rijit cisim doğrulama sahnesi (Dzhanibekov), koordinat eşlemesi, ortam bilgisi. Aşama 2: `dyno.html` motor dinamometresi ve hızlanma sayfası. Oyun değil |
| `@ccs/benchmark` (`tools/benchmark`) | Grafikten bağımsız performans ölçümü | NaN denetimi, rijit cisim, motor ve aktarma organı adımı ölçümleri |
| `@ccs/dyno` (`tools/dyno`) | Motor dinamometresi, kaymasız hızlanma düzeneği, sentetik test verisi | Aşama 2: `npm run dyno` |
| `@ccs/tuning-system` | Modifiye sistemi | Henüz oluşturulmadı (Aşama 5) |
| `@ccs/telemetry` | Telemetri kaydı ve akışı | Henüz oluşturulmadı (Aşama 6) |
| `tools/telemetry-viewer`, `tools/vehicle-validator` | Araçlar | Henüz oluşturulmadı (Aşama 5, 6) |

Boş klasör veya iskelet dosya bilerek oluşturulmadı. Bir paket, ilk gerçek ve test edilmiş içeriğiyle birlikte eklenecek. Böylece yapılmamış bir iş yapılmış gibi görünmez.

### physics-core içinde planlanan modüller

`math/`, `rigid-body/`, `integration/`, `simulation/` (Aşama 1, mevcut) · `engine/`, `drivetrain/`, `differential/` (Aşama 2) · `suspension/`, `tires/`, `collision/` zemin sorgusu (Aşama 3) · `brakes/`, `aerodynamics/` (Aşama 4) · `thermal/` (Aşama 2–4'e yayılır) · `diagnostics/` (mevcut).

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

### Açık kararlar (henüz verilmedi)
- **Fizik Web Worker'da mı çalışacak?** Aşama 7'de karar verilecek. Bunun için çekirdek API'si saf bir `step(state, input, dt)` biçiminde ve düz typed-array durumuyla tasarlanacak; böylece iki seçenek de açık kalır.
- **Lastik birleşik kayma modeli** (MF'nin kendi ağırlık fonksiyonları mı, sürtünme elipsi mi?): Aşama 3.
- **Şasi burulma rijitliği nasıl modellenecek?** Aşama 3/5. Bkz. R5.

## 4. Komutlar

| Komut | Ne yapar |
|---|---|
| `npm test` | Bütün testleri Node ortamında çalıştırır |
| `npm run typecheck` | Her paketi kendi `tsconfig.json`'u ile strict modda denetler |
| `npm run bench` | Fizik benchmark'larını çalıştırır |
| `npm run dev` | Oyun istemcisini başlatır (Vite, http://localhost:5173) |
| `npm run build` | Oyun istemcisinin production build'ini alır |
| `npm run check` | typecheck + test + build |
| `npm run dyno` | Sentetik motorun dyno tablosu ve kaymasız hızlanma koşusu |
