# Fren, ABS, TCS, aerodinamik ve lastik ısısı (Aşama 4)

Bütün katsayılar test ve örnek araçlarda **sentetiktir / tahminidir**. Gerçek araç verisi Aşama 5'te gelir. Birimler SI, sıcaklık Kelvin.

## Hidrolik fren (`brakes/brakes.ts`)

```
F_p   = pedal · F_p,maks
F_s   = min(F_p · oran_pedal · kazanç, F_doyma)            vakum servosu doyması
P     = F_s / A_as                                          tandem ana silindir (ön = arka)
P_ön  = f·F_s/A_ön,  P_arka = (1 − f)·F_s/A_arka            çift ana silindir + denge çubuğu
P_arka = P_diz + e·(P − P_diz)   (P > P_diz)                oran valfi
τ dP/dt = P_as − P                                          hat gecikmesi (kesin üstel ayrıklaştırma)
T_fren = 2 · μ_balata(T_disk) · P · A_piston · r_etkin,  r_etkin = D/2 − h_balata/2
```

El freni arka tekerleklere sabit en büyük torkla (mekanik) eklenir.

Fren torku çözücüde tekerleğin gövdeye göre dönüş satırında kapasitesi `T_rr + T_fren` olan bir sürtünme elemanıdır. Satırın torku telemetride iki kapasiteye oranla fren ve yuvarlanma direnci olarak paylaştırılır.

**Isıl model** (disk başına toplu kütle):

```
m c dT/dt = P_sürtünme − h(v)·A·(T − T_ortam) − ε σ_SB A (T⁴ − T_ortam⁴),   h(v) = h₀ + h₁·v^0.8
Δkalınlık = k_aşınma · E_sürtünme
```

Sürtünme gücünün tamamı diske yazılır. Balata bitince fren torku sıfırdır.

## ABS (`control/abs.ts`)

Yalnızca tekerlek hızı algılayıcılarını kullanır.

- Referans hız: en hızlı tekerleğin çevresel hızı; bir örneklemede en çok `a_düş·T_s` düşer, ABS frenlemesinde en çok `a_yüksel·T_s` yükselir.
- Kayma `s = (v_ref − ωR)/v_ref`, tekerlek yavaşlaması `a_w = −d(ωR)/dt`.
- `s > s_üst` → boşalt (girişte basınç `P_kilit` saklanır); `a_w > a_eşik` → tut; `s < s_alt` → doldur (`P < k·P_kilit` iken hızlı, sonra yavaş); arada → tut.
- Modülatör basıncı sürücü basıncını aşmaz. `v_ref < v_min` iken devre dışı.

## TCS (`control/tcs.ts`)

- Referans: tahriksiz tekerleklerin ortalaması (dört çekerde en yavaş tekerlek).
- `e = max_i(s_i) − s_hedef`, gaz çarpanı `clamp(1 − k_p·e − k_i·∫e, 0, 1)`.
- Anti-windup: `0 ≤ ∫e ≤ 1/k_i`. Bu sınır olmadan büyük kalkış kaymasında integral sınırsız büyüyor ve kayma bittikten sonra gazı 10 s'den uzun kesik tutuyordu (Aşama 4 raporu).
- Aks içinde tek tekerlek patinajında hızlı dönen tekerleğe `P = k_fren·max(0, s_i − max(s_j, s_hedef))` fren basıncı.

## Aerodinamik (`aerodynamics/aero.ts`)

Her eleman kendi basınç merkezinde, gövde çerçevesinde:

```
a   = Rᵀ·(v_nokta − v_rüzgâr),   q = ½ρ|a|²,   q_x = ½ρ·max(a_x, 0)²,   β = atan2(a_y, a_x)
F_D = −q·C_xA·â                 sürüklenme
F_z = −q_x·C_zA(h)              bastırma (C_zA > 0 aşağı)
F_y = −q·C_yβA·β                yan kuvvet (|β| ≤ 0.5)
C_zA(h) = clamp(C_zA₀ + (dC_zA/dh)(h − h₀), 0, C_zA,maks)     yer etkisi
ρ = p/(R·T)
```

Aks bastırma payları moment dengesinden: `ΔFz_ön = Σ F_z·(x − x_arka)/L`. Rüzgâr: sabit hız + iki sinüslü esinti (ortalama sıfır).

## Lastik ısısı (`tires/tire-thermal.ts`)

```
C dT/dt = η_k·P_kayma + η_y·P_yuvarlanma − h(v)·A·(T − T_hava) − G_yol·(T − T_yol)
P_kayma = |Fx·V_sx| + |Fy·V_sy|,   P_yuvarlanma = F_rr·|Vx|
f(T) = 1 − (1 − f_taban)·min(1, ((T − T_opt)/ΔT)²),   μ_etkin = μ·f(T)
```

Tek düğüm: sırt ile karkas arasındaki fark ve sırt boyunca dağılım yok (Aşama 9).

## Lastik geçici modeline ek

Gevşeme boyu kaymaya bağlı hale getirildi: bkz. [suspension-tires.md](suspension-tires.md), "Aşama 4 değişikliği".
