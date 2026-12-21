# Aşama 1 raporu — Fizik çekirdeği

Tarih: 2026-12-21 · Dal: `phase-1/physics-core` (`phase-0/infrastructure` üzerinden) · Ortam: Aşama 0 raporundakiyle aynı.

## Yapılan çalışmalar

1. **Matematik** (`physics-core/src/math/`): Vec3, Quat, Mat3 ve simetrik 3x3 özdeğer çözücü (Jacobi). İşlemler bellek ayırmaz, sonucu yerinde yazar ve takma ad güvenlidir.
2. **Kütle özellikleri** (`rigid-body/mass-properties.ts`):
   - parça listesinden kütle, kütle merkezi ve atalet tensörü (Huygens–Steiner);
   - temel şekil tensörleri: kutu, silindir, ince halka;
   - fiziksel geçerlilik denetimi: simetri, pozitif tanımlılık, üçgen eşitsizliği.
3. **Rijit cisim** (`rigid-body/rigid-body.ts`):
   - 6 serbestlik derecesi; açısal durum dünya çerçevesinde açısal momentum L olarak tutuluyor;
   - kuvvet ve moment uygulama, nokta hızı;
   - referans ↔ dünya dönüşümleri;
   - garajda kütle değişimi (kinematik olarak yerinde kalır);
   - NaN ve quaternion normu denetimi.
4. **Entegrasyon** (`integration/`): sabit adım saati (birikimli zaman, interpolasyon katsayısı, aşırı yük koruması) ve genel ADD entegratörleri (açık Euler, simplektik Euler, RK4).
5. **Simülasyon dünyası** (`simulation/world.ts`):
   - adım sırası, yerçekimi, kuvvet üreticileri;
   - değişmez ihlalinde 'throw' / 'halt' politikası (Aşama 0'daki açık soru kapatıldı);
   - render interpolasyonu.
6. **Görsel doğrulama sahnesi** (`game-client`): üç kutu ile Dzhanibekov etkisi, canlı enerji ve momentum sapması, entegratör / frekans / hız seçimi.
7. **Fizik → Three.js koordinat eşlemesi** (ADR-008) ve testi.
8. **Benchmark:** rijit cisim adımı ölçümleri.
9. **Dokümantasyon:** [docs/physics/rigid-body.md](../physics/rigid-body.md); ADR-008, ADR-009 ve ADR-010.

## Oluşturulan dosyalar

- `packages/physics-core/src/`: `constants.ts`, `math/{vec3,quat,mat3,eigen}.ts`, `rigid-body/{mass-properties,rigid-body}.ts`, `integration/{fixed-step-clock,ode}.ts`, `simulation/world.ts`
- `packages/physics-core/test/`: `helpers.ts`, `math`, `mass-properties`, `rigid-body`, `integration` ve `world` testleri
- `packages/physics-tests/test/constants.test.ts`
- `packages/game-client/src/`: `env-info.ts`, `rendering/coords.ts`, `scenes/rigid-body-demo.ts`; `packages/game-client/test/coords.test.ts`
- `tools/benchmark/bench/rigid-body.bench.ts`
- `docs/physics/rigid-body.md`, bu rapor

## Değiştirilen dosyalar

- `physics-core/src/index.ts` (dışa aktarımlar)
- `game-client/src/main.ts`, `game-client/index.html`, `game-client/tsconfig.json` (Aşama 0 kontrol sayfası doğrulama sahnesine dönüştü; ortam bilgisi alt panelde korunuyor)
- `tools/benchmark/src/run.ts`
- `physics-tests/package.json`
- `tsconfig.base.json` (`erasableSyntaxOnly` eklendi: Node'un tip silme modunun desteklemediği sözdizimini derleme anında yakalar)
- `docs/architecture/README.md`

## Uygulanan fizik denklemleri

Ayrıntı ve gerekçeler: [rigid-body.md](../physics/rigid-body.md).

- Öteleme: dv/dt = F/m, dx/dt = v.
- Dönme: dL/dt = τ (dünya çerçevesinde), ω = R I_b⁻¹ Rᵀ L, dq/dt = ½(0, ω) ⊗ q.
- Moment: τ = Σ (pᵢ − x) × Fᵢ. Nokta hızı: v + ω × r.
- Kütle bileşimi: m = Σmᵢ, c = Σmᵢcᵢ/m, I = Σ[Iᵢ + mᵢ(|d|²E − ddᵀ)].
- Entegratör: simplektik Euler (öteleme) ve midpoint üstel harita (yönelim).

## Testler ve sonuçlar

`npm run check` (typecheck + test + build): **başarılı**. **12 dosya, 113 test, hepsi geçti** (Aşama 0'da 50 testti).

| Dosya | Test | Neyi doğruluyor |
|---|---|---|
| `math.test.ts` | 15 | Sağ el kuralı; quaternion ↔ matris tutarlılığı (200 rastgele yönelim); ortonormallik; bileşim; üstel harita (açı 0'a kadar); slerp; küçük açı ölçümü; matris tersi; R·A·Rᵀ; özdeğer ayrışımı |
| `mass-properties.test.ts` | 11 | Ders kitabı formülleri; iki yarım kutu = tam kutu; çarpım terimlerinin işareti; parça takma/sökme sonrası tam dönüş; imkânsız tensörlerin reddi |
| `rigid-body.test.ts` | 20 | Aşağıdaki tabloya bakın |
| `integration.test.ts` | 8 | Sabit adım saati; açık Euler'in analitik enerji büyümesi; simplektik Euler'de sınırlı enerji; RK4; yakınsama dereceleri (1 ve 4) |
| `world.test.ts` | 6 | Serbest düşme; kare hızından bağımsızlık (bit düzeyinde); 'throw' ve 'halt' politikaları; render interpolasyonu |
| Diğerleri | 53 | Aşama 0 testleri, koordinat eşlemesi, g₀ tutarlılığı |

**Rijit cisim testlerinin bazı sonuçları** (beklenen değer → sonuç):

| Test | Beklenen | Sonuç |
|---|---|---|
| Sabit kuvvet, 10 s, 240 Hz | v = at (kesin), x = ½at² + ½a·dt·t (ayrık kesin çözüm) | 1e-9 içinde |
| Asal eksende sabit moment | ω = (τ/I)t; açı ayrık çözüm | 1e-11 içinde |
| Kuvvetsiz cisimde açısal momentum | Bit düzeyinde sabit | Geçti |
| Dönme enerjisi, 20 s, midpoint | Bağıl sapma < 1e-5 | 6.2e-8 |
| Quaternion normu, 100 000 adım | < 1e-12 | Geçti |
| Dzhanibekov: küçük ve büyük eksen | Eksen hizası > 0.999 | Geçti |
| Dzhanibekov: ara eksen | Eksen ters döner (< −0.99) | Geçti |
| Yönelim yakınsaması | Euler oranı ~2, midpoint oranı ~4 | 2.00 ve 4.00 |
| 240 / 480 / 960 Hz uyumu, 2 s | < 1e-4 rad | 1.4e-6 / 3.5e-7 / 8.7e-8 rad |
| Garajda kütle değişimi | Nokta konumu, nokta hızı ve ω değişmez | 1e-12 içinde |

### Testlerin ortaya çıkardığı sorunlar (gizlenmedi)

1. **Euler yönelim entegratörünün enerji sapmasını yanlış tahmin ettim.** Beklentim 20 s'de < %1 idi; ölçülen değer %4.1. Ek ölçümlerde 60 s'de %18'e çıktı ve sürekli büyüdüğü görüldü. Testin eşiği ölçülen gerçeğe göre düzeltildi ("midpoint en az 100 kat daha iyi") ve test içine not düşüldü. Bu bulgu, varsayılanın midpoint olmasının gerekçesi oldu (ADR-009).
2. **`Quat.angleTo` küçük açılarda yanlıştı.** 2·acos formülü aynı iki yönelim için 4e-8 rad veriyordu. Bu, yakınsama ölçümlerini bozabilirdi. Fonksiyon atan2 tabanlı formüle çevrildi ve 1e-10 rad'a kadar doğruluğu test edildi.

## Görsel doğrulama (tarayıcı)

`npm run dev` → http://localhost:5173. Dahili tarayıcıda gözlemlenen:
- Ara eksen etrafında dönen kutunun ekseni ~3.8 s'de +1.000'dan −0.853'e döndü; 7.5 s'de −1.000 oldu (takla).
- Diğer iki kutu ≥ +0.999'da kaldı.
- |L| sapması 0 (tam).
- Midpoint ile enerji sapması 1e-10 ile 7e-7 arasında.
- Konsolda hata yok.

## Performans ölçümleri

`npm run bench` (Node 24, Ryzen 7 2700X):

| Durum | p50 | p99 | 240 Hz bütçesinin p99 payı |
|---|---|---|---|
| Entegrasyon (euler) | 410 ns | 590 ns | %0.014 |
| Entegrasyon (midpoint) | 610 ns | 795 ns | %0.019 |
| 4 temas kuvveti + midpoint adım | 1.24 µs | 1.63 µs | %0.039 |
| World.step (1 cisim, 4 kuvvet, denetim ve kayıt dahil) | 1.50 µs | 2.00 µs | %0.048 |

Tarayıcıda ölçülen fizik adımı süresi, ısınmadan sonra ~7.5 µs/adım (3 cisim, zamanlayıcı yükü dahil). Bu değer dahili panelde ölçüldü; panel kısıtlı olduğu için tarayıcı FPS'i (7–41) gerçek performans olarak **kabul edilmiyor**.

## Bilinen sorunlar

- Vite build 500 kB uyarısı (three.js); kod bölme Aşama 7'de.
- Doğrulama sahnesinde, dar pencerelerde sol panel soldaki kutunun bir kısmını örtebiliyor; küçük bir arayüz sorunu.
- Kuvvetler adım boyunca sabit kabul ediliyor. Durumdan hesaplanan sert kuvvetler (yay, lastik) için kararlılık henüz test edilmedi; bu Aşama 3'ün işi (requirements-review R1).

## Tamamlanmayan özellikler

- Zemin, temas ve çarpışma: Aşama 3 ve 7.
- Tek rijit gövdenin şasi burulma esnekliği yok (R5, karar Aşama 3/5).
- Sürüş sırasında kütle değişimi (yakıt tüketimi, hasar) henüz yok; yalnızca garaj işlemi var.
- Fiziğin Web Worker'da çalışması değerlendirilmedi (Aşama 7).

## Aşama 2 hedefleri — Güç aktarımı

1. **Motor modeli kararı** (R6): ortalama değerli motor modeli ve tork tablosu karşılaştırması. Seri motor için η_v eğrisi kalibrasyonu yaklaşımı. Krank ve volan ataleti ile ω dinamiği; motor sürtünmesi ve motor freni; rölanti kontrolü; devir kesici.
2. **Debriyaj:** sürtünme kapasitesi, kayma ve kilitlenme. Kilitli/kayan geçişi sert bir sistem olduğu için örtük veya kısıt tabanlı çözüm gerekecek.
3. **Şanzıman ve final drive:** oranlar, verim kayıpları, yansıyan atalet.
4. **Diferansiyel:** açık, kaynaklı, 1 / 1.5 / 2-way LSD. Tork aktarımı ve kilitleme karakteristiği.
5. **Tekerlek torku çıktısı.** Lastik henüz olmadığından testler dinamometre (sabit yük ve atalet) senaryolarıyla yapılacak; `tools/dyno` ilk sürüm.
6. **Testler:** enerji dengesi (giren iş = kinetik enerji + kayıplar), debriyaj kilitlenmesinde açısal momentum korunumu, diferansiyel tork bölüşüm oranları, 240/480/960 Hz yakınsaması.
