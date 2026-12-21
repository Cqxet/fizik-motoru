# Süspansiyon, lastikler ve araç dinamiği (Aşama 3)

Kaynak kod: `packages/physics-core/src/{collision/ground.ts, tires/, suspension/, vehicle/vehicle.ts}`.
Testler: `test/tire.test.ts`, `test/vehicle.test.ts`. İlgili kararlar: ADR-014…017.

Bütün büyüklükler SI'dır. Dünya z yukarı; araç ISO 8855 (x ileri, y sol, z yukarı). İleri yuvarlanan tekerlek, +y ekseni etrafında pozitif döner.

---

## 1. Zemin sorgusu (`collision/ground.ts`)

`Ground.sample(x, y) → { height, normal, surface }`. Lastik teması zeminin **yerel düzlemi** üzerinden hesaplanır (R15). Türler:

| Tür | Kullanım |
|---|---|
| `FlatGround` | düz zemin |
| `PlaneGround(gx, gy)` | sabit eğimli düzlem (eğim = gradyan) |
| `FunctionGround(h(x, y), yüzey(x, y))` | analitik tümsek, dalga vb.; gradyanı fonksiyon verir |
| `HeightfieldGround` | ızgara yükseklik alanı, çift doğrusal (bilinear) ara değer, analitik gradyan, kenarda kıskaç |

Normal: `n = (−∂h/∂x, −∂h/∂y, 1)/|…|`.

## 2. Lastik modeli

### 2.1 Magic Formula (`tires/magic-formula.ts`)

Pacejka MF 6.1'in alt kümesi (Pacejka, *Tire and Vehicle Dynamics*, 3. bs., 2012, bölüm 4.3). Katsayı adları TIR dosyalarıyla aynıdır; böylece Aşama 5'te bir TIR dosyası doğrudan okunabilir.

- **Saf boylamasına kuvvet (Fx):** `Fx0 = D·sin(C·atan(B·κx − E(B·κx − atan B·κx))) + SVx`. D yük ve basınçla değişir (PDX1–2, PPX3–4). Kayma rijitliği `Kx = Fz(PKX1 + PKX2·dfz)·exp(PKX3·dfz)·(1 + PPX1·dp + PPX2·dp²)`.
- **Saf yanal kuvvet (Fy):** Ky en çok `PKY2·Fz0` yükünde zirve yapar ve kamberle azalır (PKY3). Kamber itmesi Kyγ (PKY6–7) ve sürtünmenin kamberle değişimi (PDY3) dahildir.
- **Geri döndürme momenti (Mz):** pnömatik iz `t = Dt·cos(Ct·atan(Bt·αt − Et(…)))·cos α` ve artık moment Mzr. Birleşik kaymada eşdeğer kayma açısı `αeq = atan(√(tan²α + (Kx/Ky)²κ²))` kullanılır.
- **Birleşik kayma:** MF'nin kendi ağırlık fonksiyonları kullanılır (`Gxα`, `Gyκ`, RBX/RCX/RBY…). Sürtünme elipsi kullanılmaz (bkz. ADR-015).
- **Ölçek faktörleri:** `MagicFormulaScaling { mu, slipStiffness, loadSensitivity, curvature }`. Yüzey ve lastik hamuru bunlarla etkiler (§2.4).

**İşaret kuralı** (ADR-015). Lastik çerçevesi t_x ileri, t_y sol, n zemin normali.
- `κ = −V_sx/|V_x|`, burada V_sx temas noktası kayma hızıdır. Tekerlek araçtan hızlı dönüyorsa κ > 0 (çekiş).
- `tan α = −V_cy/|V_x|`. Sola doğru kayan lastikte α < 0 ve Fy > 0 olur (geri çağırıcı). Ky pozitif tanımlıdır.
- Lastik kamberi `γ = −asin(a·n)`; a tekerlek dönme ekseni (+y'ye yakın). Sağ tekerleğin negatif kamberi lastik çerçevesinde γ > 0 demektir.

### 2.2 Dikey kuvvet

```
δ   = R0·cos γ − H                 (H: göbeğin yerel düzleme uzaklığı)
Fz  = max(0, Cz(p)·δ + c_z·δ̇)       Cz(p) = Cz·(1 + k_p·(p − p_nom)/p_nom)
Re  = R0 − δ/3                       (etkin yuvarlanma yarıçapı)
```

Temas noktası: `c = p_h + (H/cos γ)·d`, burada `d = −(n − (n·a)a)/|…|` jant düzlemi içinde aşağı yöndür. Zemin iki geçişte örneklenir: önce göbeğin altında, sonra bulunan temas noktasının altında. Böylece tümsek kenarlarında doğru düzlem kullanılır.

### 2.3 Geçici davranış: karkas sapması modeli (R1)

Kayma hesabında anlık kinematik kayma yerine karkasın boylamasına ve yanal sapması (u, v) kullanılır (Pacejka bölüm 7, "gevşeme uzunluğu" modeli):

```
u̇ = V_sx − |V_x|·u/σ_x ,   σ_x = Kx/C_Fx   (gevşeme uzunluğu = kayma rijitliği / karkas rijitliği)
κ' = u/σ_x  →  Fx = MF(κ', α', …)
```

Yanal yön aynı biçimdedir (v, σ_y = Ky/C_Fy). σ, MF'nin o anki yük ve basınçtaki rijitliğinden hesaplanır.

**Aşama 4 değişikliği — kaymaya bağlı gevşeme boyu.** σ artık sıfır kaymadaki K ile değil, o anki kayma noktasındaki eğimle hesaplanır (Pacejka 2006 §7.2, doğrusal olmayan biçim):

```
σ_x = max(∂Fx/∂κ', 0.05·Kx) / C_Fx ,   σ_y = max(∂Fy/∂tan α', 0.05·Ky) / C_Fy
```

Eğim bir önceki adımın doğrusallaştırmasından gelir. σ değiştiğinde κ' = u/σ ve tan α' = v/σ sürekli tutulur (u, v yeniden ölçeklenir). Doğrusal bölgede davranış eskisiyle aynıdır. Neden: sabit σ ile kilitli tekerlekte κ' = −1 için u = −σ (sentetik lastikte ≈ 18 cm) birikiyordu; araç durunca bu sapma yay gibi boşalıp aracı ≈ 0.9 m/s ile geri itiyordu. Yeni biçimde duran lastiğin yay rijitliği her kayma düzeyinde C olur ve depolanan enerji F²/(2C) ile sınırlıdır.

Adım içinde örtük doğrusallaştırma yapılır:

```
u⁺ = A + B·V_s,   A = u/(1 + dt|Vx|/σ),   B = dt/(1 + dt|Vx|/σ)
F(V_s) ≈ f0 − D·V_s
```

Bu kuvvet PGS çözücüsüne **yumuşak eleman** olarak verilir:
- **sönüm** `D = B·(∂F/∂u_eşd) + c_karkas/dt`;
- **sapma** −f0;
- **kapasite** MF tepe kuvveti.

Böylece:
1. `|Vx| → 0` iken kayma tanımsızlığı (1/|Vx|) yoktur. Duran lastik `F ≈ C_F·u` karkas yayıdır, yani araç eğimde kaymadan durur (test: %15 yan eğimde 10 s'de < 2 mm).
2. Tekerlek dönüşünün sertliği (R1) örtük çözümle aşılır. 240 Hz'de kalkış, patinaj ve durma kararlıdır.
3. Karkas sönümü `c·max(0, 1 − |Vx|/v_fade)` ile hız arttıkça söner. Düşük hızda salınımı sönümler; yüksek hızda gevşeme tepkisini bozmaz (test: σ/V anında adım yanıtı 0.58–0.68, teorik 1 − e⁻¹ = 0.632).

### 2.4 Yüzeyler ve lastik hamurları (`tires/surface.ts`, `tires/compounds.ts`)

Ölçek faktörleri çarpılarak birleşir:

```
μ_ölçek = μ_hamur · μ_yüzey · (gevşek zeminse looseSurfaceGrip)
K_ölçek = K_hamur · K_yüzey
```

Yuvarlanma direncine yüzey katkısı eklenir: `f = QSY1 + QSY3·|Vx|/V_ref + f_yüzey`.

Bütün yüzey ve hamur katsayıları **tahminidir** (provenance: estimated). Ölçülmüş bir veri değildir. Göreli büyüklükleri genel lastik mühendisliği bilgisine dayanır ve göreceli karşılaştırma içindir. Sıcaklık penceresi Aşama 4 ve 9'a bırakıldı.

## 3. Süspansiyon (`suspension/suspension.ts`)

Her köşe tek serbestlik derecelidir: sıkışma q (pozitif = sıkışma).

```
göbek (gövde çerçevesinde) = h₀ + q·s
s ∝ (tan φ, ±h_rc/t, 1)
```

- `h_rc`: yuvarlanma merkezi yüksekliği; t: yarım iz genişliği.
- φ: yan görünüş salıncak açısı (anti-dive / anti-squat).
- s, temas noktasından yuvarlanma merkezine çizilen doğruya dik bir ani-merkez yaklaşımıdır. Bu yüzden yanal kuvvetin s bileşeni doğal olarak "jacking" kuvvetini, boyuna kuvvetinki ise anti-pitch etkisini verir.
- Ani merkezlerin hareketle yer değiştirmesi (yuvarlanma merkezi göçü) modelde yoktur.

| Eleman | Denklem |
|---|---|
| Yay | `F = max(0, F_ön + k·MR²·q)`; yay boşta kalırsa yuvasından ayrılır |
| Sıkışma tamponu | `+ k_b(q − g) + k_b2(q − g)²`, q > g iken |
| Sarkma sınırı | `+ k_r(q + d)`, q < −d iken |
| Amortisör | Parçalı doğrusal: bump/rebound ayrı, düşük/yüksek hız ayrı, diz hızıyla. Mil hızı `v·MR`, tekerlekteki kuvvet `F_mil·MR` |
| Viraj demiri | `F = k_arb·(q_sol − q_sağ)`; sola +, sağa − |
| Kamber / toe | `γ = γ₀ + G_γ·q`, `toe = toe₀ + G_toe·q` (doğrusal kazanç) |
| Direksiyon | King-pin ekseni etrafında dönme. Eksen caster ve KPI'dan hesaplanır, göbekten geçtiği kabul edilir (scrub ve mekanik iz kuvvette yok) |

**Statik ön yük:** `staticPreloads` aks yüklerini iki akslı statikten bulur. Askısız ağırlığı çıkarır ve s'nin dikey bileşenine böler; bu, sürüş yüksekliği ayarının karşılığıdır.

**Direksiyon** (`suspension/steering.ts`):
- `δ_ort = θ_simit/oran`.
- Ackermann oranı p ile: `δ = (1−p)·δ_ort + p·δ_Ackermann`, burada `cot δ_dış − cot δ_iç = T/L` (p = 1).

## 4. Birleşik araç çözücüsü (`vehicle/vehicle.ts`, ADR-014)

### 4.1 Genelleştirilmiş koordinatlar

```
u = [ v_G (3), ω (3), q̇₁…q̇₄ (4), aktarma organı (5 vites içinde / 6 boşta) ]    n = 15–16
```

Gövde değişkenleri (v_G, ω) asılı kütlenindir. Aktarma organı hızları gövdeye görelidir: motor, giriş mili, tekerlek dönüşleri.

### 4.2 Kütle matrisi

Lagrange denklemlerinden kesin olarak elde edilir:

```
M = diag(m_s·E, I_s,dünya) + Σ_köşe m_u·J_hᵀJ_h + Σ_rotor J_k·j_k j_kᵀ
J_h = [E, −[r_h]×, s·e_qi]               göbek hızı = v_G + ω×r_h + q̇·s
j_k = [0, eksen_k, satır_k]              rotor mutlak açısal hızı = ω·eksen + bağıl hız
```

Rotorların eksenleri:
- motor, giriş mili, çıkış mili: krank ekseni (boyuna);
- diferansiyel taşıyıcısı: aks ekseni;
- tekerlekler: kendi (yönlendirilmiş, kamberli) eksenleri.

Bu yapıyla motor ve tekerlek ivmelenmesinin gövdeye tepki torkları ve askısız kütlelerin gövdeyle bağlaşımı **kendiliğinden** ortaya çıkar; ayrıca kodlanmaz.

Asılı kütle özellikleri (`sprungMassProperties`): toplam kütle özelliklerinden askısız kütleler çıkarılır (paralel eksen teoremi) ve rotorların eksenel ataletleri ayrıca düşülür. Böylece toplam atalet iki kez sayılmaz.

### 4.3 Hıza bağlı terimler (açık, adım başı durumla)

| Terim | Genelleştirilmiş kuvvet |
|---|---|
| Asılı gövde jiroskopik | `−ω × (I_s ω)` |
| Askısız kütle merkezcil/Coriolis | `−J_hᵀ m_u (ω×(ω×r_h) + 2ω×(q̇ s))` |
| Rotor jiroskopik | `−ω × (h_k·eksen_k)`, `h_k = J_k(ω·eksen + bağıl)` |
| Tekerlek ekseninin gövdeye göre dönmesi | gövdeye `−h·(∂a/∂q·q̇ + ∂a/∂δ·δ̇)`; q satırına `+h·(ω·∂a/∂q)` (∂T/∂q). Türevler merkezi farkla hesaplanır |

**World ile tutarlılık.** World açısal momentumu L olarak saklar ve ω'yı her adımda yeni yönelimle `ω = I_w⁻¹L` olarak türetir. Bu, `ω×(Iω)` etkisini zaten içerir. Bu yüzden World'e verilen moment `τ = (I_w ω⁺ − L)/dt + ω×(I_s ω)` olarak yazılır, yani çözümdeki jiroskopik terim geri eklenir. Aksi hâlde terim iki kez sayılır. Bu hata havada açısal momentum testinin yakınsamamasıyla bulundu (§6).

### 4.4 Dış kuvvetler

**Açık (adım başı durumla) hesaplananlar:**
- yerçekimi;
- yay, tampon ve viraj demiri (yalnızca q satırlarına; gövde ile tekerlek arasında iç kuvvettir);
- lastik dikey kuvveti `Fz·n` (temas noktası Jacobian'ı `J_c = [E, −[r_c]×, s]` üzerinden);
- `Mz·n`;
- motor torku.

**PGS içinde (örtük) çözülenler:**

| Eleman | Satır | Tür |
|---|---|---|
| Lastik boylamasına | `[t_x, r_c×t_x, s·t_x, (a×d)·t_x·Re]` | yumuşak, kapasite = tepe Fx |
| Lastik yanal | aynı, t_y ile | yumuşak, kapasite = tepe Fy |
| Yuvarlanma direnci | tekerlek dönüş satırı | kapasite `f·Fz·Re` |
| Amortisör | q satırı | yumuşak (eğim D, sapma), kapasite ∞ |
| Debriyaj, diferansiyel, kayıplar | Aşama 2'deki gibi | — |

Yumuşak eleman güncellemesi şöyledir; ardından ±C·dt ile kırpılır:

```
λ ← λ − (λ + dt(D·v + b))/(1 + dt·D·m_eff)
```

### 4.5 Adım sırası

1. Direksiyon açıları, köşe pozları, zemin teması, lastik doğrusallaştırması.
2. M kurulur; `setMassMatrix` (Cholesky ile tersi).
3. τ ile hızlar ilerletilir ve PGS çözümü yapılır (en çok 40 yineleme, bağıl tolerans 1e-10).
4. Gövdeye World'ün entegratörünün tam `v⁺` ve `L⁺` vereceği kuvvet ve moment yazılır.
5. q, q̇ güncellenir; lastikler son kayma hızlarıyla karkas durumunu işler; aktarma organı hızları okunur.

## 5. Bilinen yaklaşımlar

- **Sabit ani merkezler:** süspansiyon tek doğrultulu, yuvarlanma merkezi göçü yok. Kamber ve toe doğrusal.
- **Direksiyon konum kontrollü:** direksiyon kolonu torku, scrub yarıçapı ve mekanik iz kuvvet hesabında yok. Direksiyon hissi (Mz geri beslemesi) Aşama 7'de.
- **Tekerleğin çapraz ataleti** (çap etrafında) ihmal edildi; dönüş ataleti tam.
- **Zemin teması** tek nokta ve yerel düzlemdir. Tümsek dalga boyu lastik izinden kısaysa "zarf" etkisi yoktur.
- **Hıza bağlı terimler açıktır** (adım başı); bu birinci dereceden ayrıklaştırma hatası verir. Havada momentum hatası 240 Hz'de 0.5 s'de 9e-6 (doğrusal) ve 9e-5 (açısal), dt ile doğrusal küçülür.
- **Durgun oturmada çözücü sınırı:** sert yumuşak elemanlar yüzünden PGS 40 yineleme sınırına ulaşır ama kalan bağıl artık ≤ 2e-9'dur. Sürüşte ortalama 9–13, en çok 18 yineleme.

## 6. Doğrulama özeti

Testlerin tam listesi ve ölçülen değerler: [Aşama 3 raporu](../test-reports/phase-3.md).
