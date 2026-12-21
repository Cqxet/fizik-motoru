# Rijit cisim modeli

Uygulama: `packages/physics-core/src/rigid-body/`, `src/integration/`, `src/simulation/`.
Testler: `packages/physics-core/test/`.

## 1. Koordinat sistemleri

| Çerçeve | Eksenler | Not |
|---|---|---|
| Dünya | sağ el, **z yukarı** | Yerçekimi varsayılan olarak (0, 0, −9.80665) m/s² |
| Araç referans çerçevesi | ISO 8855: **x ileri, y sola, z yukarı** | Parça montaj konumları bu çerçevede; orijin araç verisinde tanımlanır |
| Gövde (kütle merkezi) | Referans çerçevesiyle aynı eksenler, orijin kütle merkezinde | Kütle merkezi parça takıldıkça/söküldükçe kayar |
| Three.js | sağ el, y yukarı | Eşleme yalnızca `game-client/src/rendering/coords.ts` içinde: (x, y, z)_three = (x, z, −y)_fizik |

Yönelim q, gövde → dünya dönüşümünü temsil eden birim quaternion'dur: v_dünya = q ⊗ v_gövde ⊗ q*.

## 2. Durum ve denklemler

Durum 13 sayıdır: **x** (kütle merkezinin dünya konumu), **q** (yönelim), **v** (kütle merkezinin hızı), **L** (kütle merkezi etrafında açısal momentum, dünya çerçevesinde).

```
dx/dt = v
dv/dt = F / m
dL/dt = τ                         (τ: kütle merkezine göre toplam moment, dünya)
ω     = I_w⁻¹ L,  I_w⁻¹ = R I_b⁻¹ Rᵀ
dq/dt = ½ (0, ω) ⊗ q
```

Kuvvet bir noktaya uygulandığında: τ += (p − x) × F. Cisme bağlı bir noktanın hızı: v_p = v + ω × (p − x).

**Neden ω yerine L tutuluyor:** Gövde çerçevesindeki Euler denklemi I ω̇ + ω × (I ω) = τ, jiroskopik terimi açıkça içerir ve ayrık hâli enerji ile momentum hatası biriktirir. Dünya çerçevesinde dL/dt = τ ise jiroskopik terimi içermez; bu terim ω = I_w⁻¹ L hesabında yönelim üzerinden kendiliğinden ortaya çıkar. Moment yokken L, adım hatası olmadan (bit düzeyinde) korunur.

## 3. Kütle özellikleri

```
m   = Σ mᵢ
c   = Σ mᵢ cᵢ / m
I_c = Σ [ Iᵢ + mᵢ ( |dᵢ|² E − dᵢ dᵢᵀ ) ],   dᵢ = cᵢ − c      (Huygens–Steiner)
```

Parça takıldığında veya söküldüğünde toplam, parça listesinden baştan hesaplanır. Artımlı çıkarma yapılmaz, böylece hata birikmez; parça sayısı küçük olduğu için maliyet önemsizdir.

**Geçerlilik denetimi** (`validateInertiaTensor`): Tensör sonlu ve simetrik olmalı. Asal momentler kesin pozitif olmalı. Asal momentler üçgen eşitsizliğini sağlamalı (I₁ + I₂ ≥ I₃); bunu ihlal eden bir kütle dağılımı fiziksel olarak var olamaz. Asal momentler simetrik Jacobi özdeğer yöntemiyle bulunur.

**Garajda kütle değişimi** (`setMassProperties`, `preserveMotion = true`): Referans çerçevesinin konumu, yönelimi, açısal hızı ve cisme bağlı her noktanın hızı aynen korunur; L = I_yeni · ω yeniden hesaplanır. Bu işlem momentumu korumaz ve bilinçli olarak fiziksel olmayan bir işlemdir: garajda parça değiştirmek. Sürüş sırasındaki kütle değişimi (yakıt, hasar) ayrı modellenecek.

## 4. Entegrasyon

Varsayılan: **yarı-örtük (simplektik) Euler** öteleme için, **midpoint üstel harita** yönelim için.

```
v ← v + (F/m)·dt
x ← x + v·dt
L ← L + τ·dt
ω₀  = ω(q, L)
q½  = exp(ω₀·dt/2) ⊗ q
ω½  = ω(q½, L)
q   ← exp(ω½·dt) ⊗ q,  normalize
```

exp(r), r dönüş vektörünün quaternion'udur. θ = |r| < 1e-4 iken sin(θ/2)/θ Taylor serisiyle hesaplanır, böylece 0/0 oluşmaz.

### Seçimin gerekçesi (ölçülen)

Senaryo: kuvvetsiz asimetrik cisim, I = diag(1, 2, 3) kg·m², ω₀ = (0.3, 2.0, 0.1) rad/s, 240 Hz. Referans çözüm 15 360 Hz'de midpoint ile alındı.

| Yöntem | Enerji bağıl sapması 5 s / 20 s / 60 s | Yönelim hatası, 2 s sonunda: 240 / 480 / 960 Hz | Yakınsama oranı |
|---|---|---|---|
| euler | 9.5e-3 / 4.1e-2 / **1.8e-1** (sürekli büyüyor) | 2.5e-3 / 1.3e-3 / 6.4e-4 rad | 2.00 (1. derece) |
| midpoint | −2.9e-7 / −6.2e-8 / 5.6e-7 (sınırlı) | 1.4e-6 / 3.5e-7 / 8.7e-8 rad | 4.00 (2. derece) |

Euler yönteminde enerji 60 s'de %18 büyüyor; uzun bir sürüşte bu, gövdeye yapay enerji pompalanması demek. Midpoint adım başına ~1.5 kat daha pahalı (0.63 µs'ye karşı 0.42 µs). Bu fark 240 Hz bütçesinin %0.01'inden az. Seçim: midpoint.

Öteleme için simplektik Euler'in sabit kuvvet altındaki ayrık çözümü x_n = ½at² + ½a·dt·t'dir. Bu, O(dt) mertebesinde bir zaman kaymasıdır ve testte birebir doğrulanır (10 s, 240 Hz, a = 3 m/s² → 6.25 cm). Asıl doğruluk sorunu yaylı ve sönümlü sistemlerde (süspansiyon, lastik) ortaya çıkacak; orada simplektik Euler'in enerji davranışı ve gerekirse alt adımlar Aşama 3'te ayrıca test edilecek (bkz. requirements-review R1).

## 5. Sabit zaman adımı

`FixedStepClock`, birikimli zaman yöntemini kullanır. Görsel kare süresi ne olursa olsun fizik sabit `dt` ile ilerler. Render, önceki ve şimdiki fizik durumu arasında `alpha` katsayısıyla interpolasyon yapar: konumda doğrusal, yönelimde slerp.

- Kayan nokta birikimiyle 4·(1/240) değerinin 3.999… çıkıp bir adımın kaybolmaması için dt'nin 1e-9'u kadar tolerans kullanılır.
- Bir karede `maxStepsPerFrame`'den fazla adım gerekirse fazlası atılır. Atılan süre `droppedTime` sayacında görünür kalır, gizlenmez.
- **Test:** Aynı 2 saniye, 30 FPS ile ve düzensiz kare süreleriyle simüle edildiğinde son durum **bit düzeyinde aynı**.

## 6. Değişmezler ve hata politikası

Her adımın sonunda her cismin durumu NaN/Inf'e karşı denetlenir; quaternion normu |1 − |q|| ≤ 1e-9 olmalı. İhlal olursa iki politikadan biri uygulanır:
- `'throw'`: hata yukarı iletilir. Testlerin varsayılanı.
- `'halt'`: bütün cisimler adımdan önceki son geçerli duruma döndürülür, simülasyon durur ve hata `lastError` içinde saklanır. Oyun istemcisi bu modu kullanır ve hatayı ekranda gösterir.

## 7. Varsayımlar ve sınırlar

- Tek rijit gövde: burulma esnekliği yok (bkz. requirements-review R5).
- Kuvvetler adım boyunca sabit kabul edilir (sıfırıncı derece tutma). Kuvvetleri durumdan hesaplayan alt sistemler (yay, lastik) sonraki aşamalarda kendi kararlılık testleriyle eklenecek.
- Kütle değişimi yalnızca garaj işlemi olarak ele alınıyor.
- Henüz zemin, temas veya çarpışma yok.
