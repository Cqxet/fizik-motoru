# Gereksinimlerin teknik değerlendirmesi

Kaynak: [MASTER_PROMPT.md](../MASTER_PROMPT.md). Tarih: 2026-12-21 (Aşama 0).

Gereksinimlerin büyük kısmı web platformunda uygulanabilir. Aşağıdaki maddeler ya eksik ya teknik açıdan sorunlu ya da ileride bir karar gerektiriyor. Her madde için bir öneri ve bu önerinin hangi aşamada ele alınacağı yazılı.

Öncelik: **Y** = fizik doğruluğunu veya mimariyi doğrudan etkiler; **O** = önemli ama yerel; **D** = not.

---

### R1 (Y) — 240 Hz'de tekerlek dönüş dinamiği kararsız olabilir

Tekerleğin açısal hız denklemi, lastiğin boylamasına kayma rijitliği yüzünden çok "sert" (stiff) bir denklemdir. Kayma oranı κ = (ωr − v)/v, lastik kuvveti Fx ≈ Cκ·κ olarak alınırsa tekerlek hızındaki küçük bir sapmanın sönümlenme zaman sabiti şöyle olur:

τ = I_w · v / (Cκ · r²)

Bu, yalnızca büyüklük mertebesini göstermek için seçilmiş tipik değerlerle hesaplanmıştır; E46 verisi değildir: I_w ≈ 1 kg·m², r ≈ 0.32 m, Cκ ≈ 1×10⁵ N, v = 10 m/s → τ ≈ 1 ms.

Açık (explicit) Euler için kararlılık sınırı Δt < 2τ ≈ 2 ms'dir. 240 Hz'de ise Δt = 4.17 ms. Yani **240 Hz'de, açık entegrasyonla, düşük hızlarda tekerlek hızı salınıma girer ve sayısal olarak patlar.** v → 0 iken τ → 0 olur; bu da bilinen düşük hız tekilliğidir.

**Öneri (Aşama 3):**
- Kayma oranı ve kayma açısını anlık hesaplamak yerine **gevşeme uzunluğu (relaxation length)** ile birinci dereceden geçici kayma modeli kullanılacak. Bu hem gerçek lastik davranışıdır hem de v → 0 tekilliğini fiziksel olarak ortadan kaldırır.
- Tekerlek açısal hızı yarı-örtük (semi-implicit) güncellenecek.
- Bunlar yetmezse yalnızca tekerlek ve aktarma organı alt sistemi için sabit sayıda alt adım kullanılacak (ör. 4×; gereksinim §4.1 buna izin veriyor).
- Kabul testi: araç duruştan kalkış, düşük hızda frenleme ve durma senaryolarında tekerlek hızı salınım yapmamalı. Sonuç 240/480/960 Hz'de tutarlı olmalı.

**Durum (Aşama 3): ÇÖZÜLDÜ.** Karkas sapması modeli (ADR-016), lastik kuvvetini PGS içinde örtük bir yumuşak eleman olarak çözer; tekerlek dönüşü, gövde ve aktarma organıyla aynı sistemdedir (ADR-014). Alt adım gerekmedi. Kabul testleri geçti:
- duruştan tam gaz kalkış (çimde patinaj, κ > 0.3);
- 2 m/s'den yuvarlanma direnciyle durma (en çok bir 5 mm/s'lik geri sallanma, 25 s sonra < 0.1 mm/s);
- %15 yan eğimde bekleme (10 s'de < 2 mm);
- 240/480/960 Hz virajda hız ve sapma hızı farkı < %0.02.

### R2 (Y) — Zaman adımından bağımsızlık testle tanımlanmalı

"Zaman adımının değişmesi davranışı bozmamalı" ifadesi ölçülebilir bir ölçüte çevrilmeli. **Öneri (Aşama 1'den itibaren):** Her entegre senaryo 240, 480 ve 960 Hz'de koşacak. Sonuçlar belirli bir toleransla yakınsamalı; örneğin 0–100 süresi farkı < %1. Bu bir regresyon testi olacak.

### R3 (Y) — Enerji korunumu testi "tam eşitlik" olarak yazılamaz

Ayrık entegratörler enerjiyi tam korumaz. Yarı-örtük (simplektik) Euler, korunumlu sistemlerde enerjiyi sınırlı bir bant içinde tutar; açık Euler ise enerji ekler. **Öneri (Aşama 1):** Test, "N periyot sonunda enerji sapması bandın içinde kalır ve büyümez" şeklinde yazılacak. Entegratör seçimi bu testle ve RK4 karşılaştırmasıyla gerekçelendirilecek.

### R4 (Y) — Sıcaklık birimi

Gereksinim °C diyor. Turbo, intercooler, emme havası yoğunluğu, fren ışınımı ve lastik iç basıncı mutlak sıcaklık (K) gerektiriyor. **Karar:** Fizik içinde Kelvin, arayüzde °C. Gerekçe için bkz. [mimari belgesi, ADR-004](README.md).

### R5 (Y) — Tek rijit gövde "şasi rijitliği"ni temsil edemez

Roll cage'in şasi rijitliğini değiştirmesi isteniyor. Ancak 6 serbestlik dereceli tek bir rijit gövdede burulma esnekliği yoktur. Seçenekler:

- **(a)** Ön ve arka gövdeyi burulma yayıyla bağlanmış iki ayrı rijit gövde olarak modellemek. Fiziksel olarak daha zengin ama çekirdeği değiştirir ve maliyetlidir.
- **(b)** Şasi burulma rijitliğini, ön ve arka süspansiyon roll rijitliklerine seri bağlı bir yay olarak eklemek (yarı-statik). Yanal yük transferi dağılımına etkisini, yani yol tutuşa en büyük etkisini, ucuza yakalar.

**Öneri:** Aşama 3'te (b) uygulanacak, varsayımları belgelenecek. Testler yetersiz kalırsa (a) değerlendirilecek. Bu fizik doğruluğunu etkileyen bir karar olduğu için uygulamadan önce tekrar gerekçelendirilecek.

### R6 (Y) — Motor iç parçaları tork tablosu modeliyle fiziksel anlam taşıyamaz

> **Durum (Aşama 2): çözüldü.** MVEM uygulandı (ADR-011, [powertrain.md](../physics/powertrain.md)). Termal model ve vuruntu sınırı hâlâ yok.

Piston, krank, eksantrik, supap, silindir kapağı ve manifoldların "fiziksel karşılığı olmalı" (§2.1). Bir RPM–tork tablosu bu parçalara bağlanamaz; sonuç keyfi çarpanlara döner ve bu §2.1'i ihlal eder.

**Öneri (Aşama 2):** Ortalama değerli motor modeli (mean-value engine model):

- Hava kütle akışı ṁ_air = ρ_emme · V_d · η_v(ω, gaz) · ω / (4π), dört zamanlı motor için.
- Endike tork, yakıt enerjisi × endike verim (sıkıştırma oranına bağlı) üzerinden hesaplanır.
- Net tork = endike tork − sürtünme (FMEP(ω)) − pompalama kayıpları.

Parçaların karşılıkları:
- Eksantrik, silindir kapağı ve manifoldlar hacimsel verim η_v(ω) eğrisini değiştirir.
- Pistonlar sıkıştırma oranını ve vuruntu sınırını değiştirir.
- Krank ve volan dönen ataleti değiştirir.
- Supaplar devir sınırını (valf yüzmesi) değiştirir.
- ECU ateşleme, yakıt ve devir sınırını değiştirir.
- Turbo: kompresör ve türbin haritası ile mil ataleti için ODE. Boost ρ_emme'yi değiştirir.

Seri araç için η_v(ω) eğrisi, ölçülmüş tork eğrisini yeniden üretecek şekilde **kalibre** edilir. Parça etkileri η_v üzerindeki **tahmini** değişikliklerdir ve öyle işaretlenir. Bu model hem gerçekçi hem de modifiye sistemine fiziksel temel sağlayan tek makul yol.

### R7 (O) — Pacejka katsayıları kamuya açık değil

Belirli bir lastiğin (ör. E46 M3 orijinal lastiği) Magic Formula katsayıları üreticiler tarafından yayımlanmaz. **Öneri:** Yayımlanmış genel binek lastik katsayı setleri başlangıç olarak kullanılacak (kaynak gösterilerek, **tahmini**). Ardından skidpad, frenleme ve hızlanma verilerine karşı **kalibre** edilecek. Birleşik kayma için MF'nin kendi ağırlık fonksiyonları (G_xα, G_yκ) tercih edilecek; sürtünme elipsi yalnızca karşılaştırma için tutulacak. Karar Aşama 3'te testle verilecek.

**Durum (Aşama 3):** Birleşik kayma için MF G fonksiyonları seçildi (ADR-015). Sürtünme elipsi ayrıca uygulanmadı; testler birleşik kuvvetin sürtünme çemberini aşmadığını (≤ 1.02·D) doğruluyor. Katsayı seti hâlâ SENTETİK; E46 lastiği için tahmini set ve kalibrasyon Aşama 5–6'da.

### R8 (O) — E46 M3 verisi: neler bulunabilir, neler bulunamaz

- Üretici veya güvenilir kaynaktan **bulunması muhtemel:** kütle, boyutlar, dingil mesafesi, iz genişliği, maksimum güç ve tork, devir sınırı, vites ve diferansiyel oranları, lastik ebatları, fren disk ölçüleri.
- **Muhtemelen bulunamayacak:** tam tork eğrisi (yalnızca dyno grafiklerinden okunabilir), atalet tensörü, CoG yüksekliği, volan ataleti, amortisör eğrileri, lastik katsayıları. Bunlar tahmini veya kalibre olarak işaretlenecek.
- **Pazar farkı:** S54 motorun güç değerleri ve bazı donanımlar pazara göre (AB / ABD) farklıdır. Hangi pazar sürümünün referans alınacağı Aşama 5'te açıkça seçilmeli ve kaynaklar o sürüme göre toplanmalı.

Bu belgede bilinçli olarak hiçbir sayısal araç verisi yazılmadı. Veriler Aşama 5'te kaynaklarıyla birlikte girilecek.

### R9 (O) — Performans testlerinin "beklenen sonucu" sürücüye ve koşullara bağlı

0–100, 100–200 ve fren mesafesi gibi değerler kalkış devri, debriyaj tekniği, vites değiştirme noktası, sıcaklık, rakım, zemin, yakıt seviyesi ve sürücü kütlesine bağlıdır. Dergi ölçümleri de birbirinden saniyenin onda birkaçı kadar farklıdır. **Öneri (Aşama 6):**
- Programlanmış bir test sürücüsü yazılacak (deterministik girdiler).
- Her testin koşulları belgelenecek.
- Beklenen değerler tek sayı yerine kaynaklı bir **aralık** olarak, test yazılmadan önce tanımlanacak.

### R10 (O) — Çarpışma modülü için gereksinim yok

`collision/` mimaride var ama kapsamı tanımlanmamış. **Öneri:**
- Aşama 3'te lastik teması için zemin sorgusu: yükseklik, normal ve yüzey tipi.
- Aşama 7'de gövde ile statik dünya arasında dışbükey çarpışma.
- Araç–araç çarpışması kapsam dışı; ayrı bir karar gerektirir.

Kerb yalnızca bir sürtünme değeri değil; geometri ve yüzey tipinin birleşimi olarak modellenecek.

### R11 (O) — Tarayıcılar arası belirlenimcilik (determinism) garanti değil

JavaScript'te +, −, ×, ÷ ve `sqrt` IEEE-754 ile belirlenimcidir. Ancak `Math.sin`, `cos`, `exp`, `pow` ve `atan2` motorlar arasında bit düzeyinde farklı sonuç verebilir. **Sonuç:** Regresyon testleri Node'da, toleransla çalışacak. Bit düzeyinde aynı tekrar oynatma veya çok oyunculu mod gerekirse bu fonksiyonların kendi uygulamalarımız yazılmalı. Bu ileride verilecek bir karar.

### R12 (O) — Web Worker ve SharedArrayBuffer

Fiziği bir Worker'da çalıştırmak render'dan bağımsızlık sağlar, ama yaklaşık bir karelik girdi gecikmesi ekler. SharedArrayBuffer kullanmak için sunucunun COOP/COEP başlıkları göndermesi gerekir; bu da barındırma tarafında bir kısıt. Karar Aşama 7'de verilecek; çekirdek API'si iki seçeneğe de uygun tasarlanacak.

### R13 (D) — Node-beam deformasyonu farklı bir paradigma

Gerçek zamanlı yumuşak gövde simülasyonları binlerce düğümü kHz mertebesinde entegre eder. Bu, rijit gövde temelli bir araç modelinin yerine geçer; üstüne eklenen bir özellik değildir. **Öneri (Aşama 9'da yeniden değerlendirilecek):** Araç dinamiği rijit gövde olarak kalır. Deformasyon ayrı bir katman olur: görsel deformasyon, kütle ve atalet değişimi, bileşen hasarı. Gerekirse WebAssembly veya Worker kullanılır. Aşama 0 benchmark'ına göre 10 000 elemanlı bir durumun yalnızca sonluluk denetimi bile ~17 µs sürüyor (adım bütçesinin ~%0.5'i). Bu ucuz; asıl maliyet kuvvet hesabı ve entegrasyon olacak ve Aşama 9'da ölçülecek.

### R14 (D) — Fiyat fiziksel bir özellik değil

Parça şemasında fiyat ve uyumluluk gibi oyun verileri, fiziksel özelliklerden ayrı alanlarda tutulacak. Fizik çekirdeği bu alanları hiç görmeyecek.

### R15 (D) — Aşama sırası: lastik teması zemin sorgusu gerektirir

Aşama 3, Aşama 7'deki pist geometrisinden önce geliyor. Bu yüzden Aşama 3'te test için analitik zeminler kullanılacak: düz, eğimli ve tümsekli.

**Durum (Aşama 3): ÇÖZÜLDÜ.** `Ground` arayüzü (düz, eğimli düzlem, analitik fonksiyon, yükseklik alanı) eklendi. Aşama 7'de pist örgüsü aynı arayüzün bir uygulaması olacak.
