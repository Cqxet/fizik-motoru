# Güç aktarımı: motor, debriyaj, şanzıman, diferansiyel

Kod: `packages/physics-core/src/engine/`, `src/drivetrain/`, `src/differential/`. Testler: `test/engine.test.ts`, `test/drivetrain.test.ts`, `tools/dyno/test/dyno.test.ts`.

Bütün büyüklükler SI: açısal hız rad/s, basınç Pa, sıcaklık K, kütle akışı kg/s. Devir (rpm) yalnızca arayüzde ve test verisi girişinde kullanılır.

## 1. Motor modeli — ortalama değerli motor modeli (MVEM)

Neden tork tablosu değil: [requirements-review.md](../architecture/requirements-review.md) R6 ve ADR-011. Model bir motor çevrimi (4π rad) üzerinden ortalanmıştır. Silindir başına olaylar modellenmez.

### 1.1 Hava yolu (yarı-statik emme manifoldu)

Gaz kelebeği bir orifis gibi davranır (sıkıştırılabilir izentropik akış):

```
ṁ_gaz = C_d · A_gaz · p₀ / √(R·T₀) · Ψ(p_m/p₀)
Ψ(π) = √(2γ/(γ−1) · (π^(2/γ) − π^((γ+1)/γ)))      π > π* = (2/(γ+1))^(γ/(γ−1)) ≈ 0.528
Ψ(π) = √γ · (2/(γ+1))^((γ+1)/(2(γ−1))) ≈ 0.6847   π ≤ π*  (boğulmuş akış)
A_gaz = A_kaçak + A_maks · (1 − cos(α·π/2)) + A_bypass · u_rölanti
```

Silindire giren hava (dört zamanlı):

```
ṁ_sil = η_v(ω) · f_art · p_m/(R·T_m) · V_d · ω/(4π)
f_art = (r_c − (p_eg/p_m)^(1/γ_c)) / (r_c − 1)      artık gaz düzeltmesi
p_eg  = p₀ + k_eg · ṁ²                               egzoz karşı basıncı
```

p_m, `ṁ_gaz(p_m) = ṁ_sil(p_m)` denkleminin (0, p₀] aralığındaki tek kökü olarak ikiye bölme yöntemiyle bulunur (48 yineleme). Sol taraf p_m arttıkça azalır, sağ taraf artar; bu yüzden kök tektir. Testte kütle korunumu hatası < 1e-9.

`A_kaçak > 0` zorunludur. Tamamen kapalı bir kelebek, ω → 0'da pompalama torkunu süreksiz yapar ve statik sürtünmeye rağmen motoru geri döndürebilir. Bu sorun Aşama 2 geliştirmesi sırasında bulunup düzeltildi.

**Yarı-statik varsayım:** Manifoldun doluş zaman sabitinin fizik adımından kısa olduğu kabul edilir. Turbo veya büyük plenum eklendiğinde (Aşama 5) dinamik manifold durumu (dp_m/dt) gerekecek.

### 1.2 Tork

```
η_i     = k_yanma · (1 − r_c^(1−γ_c))                  Otto çevrimi verimi × kayıp faktörü
λ       = λ_kısmi                    (α ≤ α_zengin)
        → λ_tam doğrusal geçiş       (α → 1)           tam gazda zengin karışım
ṁ_yakıt = ṁ_hava / (λ · AFR_st)
ṁ_yanan = min(ṁ_yakıt, ṁ_hava/AFR_st)                  zengin karışımda fazla yakıt yanmaz
T_end   = η_i · Q_AID · ṁ_yanan / ω
T_pomp  = −V_d · (p_eg − p_m) / (4π)
T_sürt  = V_d · FMEP / (4π),  FMEP = c₀ + c₁·S_p + c₂·S_p²,  S_p = s·|ω|/π
T_fren  = T_end + T_pomp − T_sürt
```

ṁ_hava ∝ ω olduğundan T_end, ω → 0'da sonludur. ω = 0'da akış ve tork sıfırdır.

**Sürtünme bir kapasite olarak uygulanır.** Motorun iç sürtünmesi, aktarma organı çözücüsünde yere karşı bir sürtünme elemanıdır (§3). Duran motor titremez ve kontak kapatıldığında tam olarak durur (test: |ω| < 1e-12).

### 1.3 Parçaların fiziksel karşılığı

| Parça | Modeldeki parametre |
|---|---|
| Silindir hacmi, strok | V_d, s (pompalama, sürtünme, hava akışı) |
| Pistonlar | r_c → η_i ve artık gaz; ileride vuruntu sınırı |
| Eksantrik, silindir kapağı, emme/egzoz manifoldu | η_v(ω) eğrisi; egzoz için k_eg |
| Gaz kelebeği | A_maks, C_d |
| Yağ, yataklar, segmanlar | FMEP katsayıları |
| Krank, volan | Motor ataleti J_m |
| ECU | λ haritası, rölanti kontrolü, devir kesici, yakıt kesme |

### 1.4 Hacimsel verim kalibrasyonu

η_v(ω) eğrisi genellikle yayımlanmaz, tam gaz tork eğrisi ise yayımlanır. `calibrateVolumetricEfficiency`, her hız düğümünde hedef fren torkunu veren η_v değerini ikiye bölme yöntemiyle bulur (T_fren, η_v ile artandır). Sonucun kaynağı (provenance) **calibrated** olur. Fiziksel olarak elde edilemeyen hedef (η_v ∉ [0.2, 1.4]) bir hatayla reddedilir.

### 1.5 ECU (`Engine` sınıfı)

| İşlev | Davranış |
|---|---|
| Rölanti | Bypass havası için PI kontrolü; doygunlukta integral büyümez (anti-windup). Pedal kapalıyken çalışır, açıkken son değeri korur (dashpot etkisi) |
| Devir kesici | ω > ω_sınır: yakıt kesilir; ω < ω_sınır − histerezis: yakıt geri gelir |
| Yavaşlamada yakıt kesme | Pedal kapalı ve ω > ω_kes: kesilir; ω < ω_dön veya pedal açılınca geri gelir |
| Stop | ω < ω_min_yanma: yanma yok |
| Marş | ω < ω_ayrılma iken sabit tork |
| Yakıt tüketimi | ∫ṁ_yakıt dt |

## 2. Aktarma organı kinematiği

Genelleştirilmiş hızlar:

- vitesteyken: `u = [ω_m, ω_FL, ω_FR, ω_RL, ω_RR]`
- boştayken: `u = [ω_m, ω_giriş, ω_FL, ω_FR, ω_RL, ω_RR]`

Vitesteyken giriş mili, tekerleklere rijit dişliyle bağlıdır:

```
taşıyıcı_ön = (ω_FL + ω_FR)/2               taşıyıcı_arka = (ω_RL + ω_RR)/2
şaft_ön     = i_f,ön · taşıyıcı_ön          şaft_arka     = i_f,arka · taşıyıcı_arka
çıkış       = RWD: şaft_arka · FWD: şaft_ön · AWD: α·şaft_ön + (1−α)·şaft_arka
giriş       = i_vites · çıkış
```

AWD'deki ağırlıklı ortalama güç dengesinden gelir: açık bir orta diferansiyel torku α : (1−α) böler ve `T·ω_çıkış = αT·ω_ön + (1−α)T·ω_arka`.

Her dönen parça, hızı `g·u` olan doğrusal bir satıra sahiptir. Kütle matrisi bu satırlardan kurulur: `M = Σ J_k · g_kᵀ g_k`. Atalet listesi: motor, giriş mili + debriyaj diski, çıkış mili + kardan, taşıyıcılar ve dört tekerlek. İndirgenmiş atalet testleri bunu doğrular, örneğin anlık kilitlenmede motor hızı `J_m·ω₀/(J_m + J_ind)` olmalıdır.

Vites değişiminde senkromeç giriş milini yeni hıza getirir. Tekerlek hızları korunur. Bağlı debriyajla vites değişirse debriyaj, hızlar eşitlenene kadar kayar.

## 3. Sürtünme elemanları — hız düzeyinde PGS çözücüsü (ADR-012)

Her sürtünmeli bağlantı k bir bağıl hız `v_k = g_k·u` tanımlar ve |λ_k| ≤ C_k·dt sınırlı bir itme uygular:

```
u⁺ = u + M⁻¹ τ_dış dt                                  (dış torklar: motor, lastik/yük, viskoz kayıp)
tekrarla:  λ_k ← clamp(λ_k − v_k / (g_k M⁻¹ g_kᵀ), −C_k dt, C_k dt),  u ← u + M⁻¹ g_kᵀ Δλ_k
```

Bu döngü projected Gauss–Seidel'dir. Kapasite yetiyorsa eleman kilitlenir (yapışma), yetmiyorsa kapasite kadar tork iletir (kayma). Önceki adımın itmeleriyle başlanır (warm start). Ölçüm: tipik adımda 8, en fazla 11 yineleme; bağıl kalıntı ≤ 1e-13.

Neden: Açık `T = C·sign(Δω)` modeli kilitlenme noktasında titrer ve 240 Hz'de kararsızdır. Hız düzeyinde çözüm her dt'de kararlıdır, tek elemanı tek adımda kilitler ve açısal momentumu korur.

| Eleman | Satır | Kapasite |
|---|---|---|
| Motor iç sürtünmesi | ω_m | T_sürt(ω) |
| Debriyaj | ω_m − ω_giriş | T_maks · e(pedal), e doğrusal (bağlı → ayrık) |
| Aktarma kaybı | ω_giriş | T_sürüklenme + f·\|T_debriyaj\| ; çekişte f = 1−η, motor freninde f = 1/η − 1 |
| Viskoz kayıp | ω_giriş | (dış tork olarak) −c_v·ω_giriş |
| Eksen diferansiyeli | ½(ω_sol − ω_sağ) | diferansiyel tipine göre (§4) |
| Orta diferansiyel (AWD) | ½(şaft_ön − şaft_arka) | diferansiyel tipine göre |

Verim yöne bağlıdır. Motor freninde, motora T ulaşması için tekerleğin T/η vermesi gerekir. Testler iki yönde de sabit hız dengesini 1e-9 hassasiyetle doğrular.

Diferansiyel satırındaki ½ çarpanı, kapasitenin doğrudan `T_yavaş − T_hızlı` sınırı olmasını sağlar. ½ olmadan λ itmesi tekerlekler arasında 2λ fark yaratır. Bu hata testlerle bulundu ve düzeltildi.

Kapasiteler, güncel itmelere bağlı olabilir: LSD kilidi giriş torkuyla, yani debriyaj itmesiyle orantılıdır. Kapasite her yinelemede yeniden değerlendirilir.

## 4. Diferansiyel tipleri

```
T_yavaş − T_hızlı = T_kilit,   |T_kilit| ≤ C_kilit
open        C_kilit = 0
welded      C_kilit = ∞
clutch-lsd  C_kilit = T_ön_yük + k · |T_giriş|
            k = k_çekiş (güç motordan tekerleğe) veya k_fren (motor freni)
            1-way: k_fren = 0 · 1.5-way: k_fren ≈ k_çekiş/2 · 2-way: k_fren = k_çekiş
            TBR (ön yüksüz) = (1 + k)/(1 − k)
```

Henüz yok: viskoz LSD, Torsen, elektronik kontrollü kilit.

## 5. Bağlantı ve adım sırası (`Powertrain`)

1. `Engine.update(ω_m(adım başı))`: tork, sürtünme kapasitesi ve ECU durumları hesaplanır.
2. `Drivetrain.step`: dış torklar uygulanır ve PGS çalışır; bütün dönen ataletler birlikte ilerletilir.

Motor torku adım içinde sabit kabul edilir. Zaman adımı bağımsızlığı testlerle ölçüldü:

- 3 s tam gazda 240, 480 ve 960 Hz arasındaki hız farkı < %0.1
- 0–100 km/h süresinde 240 ile 960 Hz arasındaki fark < %1

## 6. Kaymasız hızlanma düzeneği (`tools/dyno`)

**Bir test düzeneğidir, performans modeli değildir.** Lastik modeli olmadığı için (Aşama 3) araç ataleti tahrikli tekerleklere `m·r²` olarak eklenir. Yol yükü `F = ½ρ·CdA·v² + C_rr·m·g`'dir. Çekiş sınırı, patinaj ve ağırlık aktarımı yoktur.

Doğrulama: en yüksek vitesteki son hız, bağımsız kuvvet dengesine eşittir (±%0.5):

```
i·(η·T_fren(ω) − T_sürüklenme − c_v·ω)/r = F_yol(v)
```
