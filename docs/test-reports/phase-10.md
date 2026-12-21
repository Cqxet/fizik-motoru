# Aşama 10 raporu — Garajda canlı 3B görünüm

Tarih: 2026-12-21 · Dal: `phase-10/garage-3d` (`phase-9/advanced` üzerinden) · Ortam: Ubuntu 24.04, Node 22.24.

Ana gereksinim belgesinde Aşama 9'dan sonrası yok; bu aşama kullanıcının isteğiyle eklendi. İstek: garajda araç modifiyesini canlı görmek; her parça ve her ayar değeri anında görünmeli; duruş süs değil, fizikten gelmeli.

## Model yolu ve nedeni

**Seçilen yol: Blender betiğiyle üretilmiş genel coupe** (`tools/car-model/generate_coupe.py`).

- Önce yeniden dağıtıma ve değiştirmeye izin veren (CC0/CC-BY) bir E46 GLB'si arandı. Bulunanlar ya oyunlardan çıkarılmış modellerdi (yeniden dağıtılamaz), ya ücretliydi, ya da lisansı belirsizdi. Hiçbiri depoya konamazdı.
- Betik, Blender'ı Python modülü olarak (PyPI `bpy` 5.3.1) kullanıp modeli baştan üretiyor. Dış model, doku ya da fotoğraf kullanılmadı; model deponun kendi çıktısı.
- Gövde, BMW verisindeki E46 M3 Coupé ölçülerinde: uzunluk 4492, genişlik 1780, yükseklik 1372, dingil mesafesi 2731, iz 1508/1525 mm. Biçim genel: amblem, ızgara ya da tescilli tasarım öğesi yok.
- Çıktı belirlenimci: betik iki kez çalıştırıldığında GLB bayt bayt aynı.
- Kaynak ve lisans: `packages/game-client/public/models/README.md`, karar: ADR-024.

## Yapılan çalışmalar

1. **Model üreticisi** (`tools/car-model/generate_coupe.py`):
   - gövde, kesitlerden örülen bir yüzey; Catmull-Clark yumuşatma, boolean çamurluk boşlukları;
   - ayrı düğümler: gövde, çamurluk içleri, iç döşeme, farlar, stoplar, aynalar;
   - parçaya bağlı düğümler: arka kanat, ön splitter, roll cage, seri koltuklar (sol, sağ), kabuk koltuk;
   - birim boyutlu tekerlek parçaları: lastik, seri jant (5 kollu), dövme jant (10 kollu), disk, kaliper;
   - fizik referans çerçevesinde üretiliyor (orijin arka aks altında zeminde). glTF'nin +Y yukarı dönüşümü ADR-008 eşlemesiyle aynı, bu yüzden düğümler dönüşümsüz.
2. **Fizikten statik duruş** (`game-client/src/garage/static-pose.ts`):
   - kurulumun çözülmüş parametreleriyle araç düz zemine konuyor, el freni çekili 1.5 s oturtuluyor, sonra boşta 3 m/s'de 1.5 s yuvarlanıyor;
   - yuvarlanma, duran lastikte toe ve kamberin kilitlediği yanal kuvvetleri boşaltıyor;
   - ölçülenler: gövde yüksekliği (ön ve arka aks hizasında), yunuslama, yalpa, her köşenin göbek konumu, tekerlek ekseni (kamber, toe), köşe yükleri, kütle merkezi ve yüksekliği.
3. **Parça ve ayar → görünür durum ve göstergeler** (`garage/visual-state.ts`):
   - görünür parçalar parça kimliğinden değil, takılı parçanın yuvasından ve etkisinden seçiliyor;
   - lastik genişliği BMW'nin ETRTO ölçüsünden (225/45 ZR18, 255/40 ZR18), yarıçap fizik parametresinden, jant çapı BMW verisinden;
   - geometrisi olmayan her değer, çözülmüş fizik parametrelerinden okunan bir gösterge: diferansiyel (tür, ön yük, kilit oranları), son çevrim, tekerlekte yay oranı, amortisör tıkı, viraj demiri deliği ve rijitliği, lastik basıncı, hamur, jant, statik kamber ve toe ayarı, 200 km/h'de ön/arka bastırma ve sürükleme;
   - önce/sonra karşılaştırması gösterge kimlikleri üzerinden.
4. **three.js görünümü** (`garage/garage-view.ts`):
   - gövde grubu fizik duruşuyla yerleşiyor; tekerlekler göbek konumunda, fizikten gelen eksen yönünde (kamber, toe görünür);
   - jant tipi, kanat, splitter, roll cage, kabuk/seri koltuk, sökülmüş yolcu koltuğu;
   - hamur, lastik yanağında renkli halkayla (lejantlı gösterge; sırt deseni değişmiyor);
   - sarı nokta ve zemine kesikli çizgi: toplam kütle merkezi ve yüksekliği;
   - köşe yükü çubukları (1 m = 10 kN) ve kN etiketleri;
   - önceki duruşun mavi kabuğu (son değişiklikten önceki hâl);
   - saydam gövde seçeneği (kafes, koltuklar ve kütle merkezi görünür);
   - kamera: 3/4, yan, ön, arka, üst; fareyle döndürme ve yakınlaştırma.
5. **Garaj sayfası** (`garage.html`, `garage-page.ts`):
   - parça satın alma, takma, sökme, kurulum değiştirme, hazır ayar uygulama ve kaydırıcıların her hareketi görünümü günceller;
   - kaydedilmemiş ayar (kaydırıcı taslağı) da hemen gösterilir; hesap 60 ms beklemeyle birleştirilir, aynı kurulum önbellekten gelir;
   - "Canlı değerler" tablosu: son değişiklikte değişen satırlar vurgulu, fark son sütunda.
6. **Aşama 9'dan kalan düzeltme:** `vehicle-page.ts`'deki sıcaklık ve basınç gösterimleri `@ccs/units` dönüşümlerine geçirildi (kural: birim dönüşümü yalnızca bu paketle).
7. **Dokümantasyon:** ADR-024, mimari tablo, yol haritası, README, model kaynağı, bu rapor.

## Ek: sürüş sayfasında aynı model

Kullanıcı, süspansiyon ve sürüş sayfasında (`vehicle.html`) modeli göremediğini bildirdi; o sayfa Aşama 3'ün kutu gövdesini kullanıyordu. Düzeltme:
- model kurulumu ortak bir düzeneğe taşındı (`scenes/car-rig.ts`); garaj görünümü ve sürüş sahnesi aynı düzeneği kullanıyor;
- sürüş sahnesinde gövde fizikten interpolasyonla, tekerlekler göbek konumu, ekseni (direksiyon, kamber, toe) ve dönüş açısıyla canlı çiziliyor; "Garajdaki etkin kurulum" seçilince takılı parçalar görünüyor;
- "Saydam gövde" seçeneği orada da var; model yüklenemezse kutu gövde kalıyor;
- aynı denetimde bulunan bir hata: ilk karede rAF zaman damgası `performance.now()`'dan önce olabildiği için kare süresi negatif çıkıyor ve fizik "negatif süre" hatasıyla duruyordu (`vehicle.html` ve `index.html`). Süre sıfırın altına inmeyecek biçimde kırpıldı;
- 3 yeni test (`car-rig.test.ts`): gerçek GLB Node'da ayrıştırılıp parça görünürlüğü, sol ve sağ tekerleğin dış yüzünün fizik eksenine dönmesi (yansıtma dahil) ve dönüş yönü denetleniyor.

## Oluşturulan dosyalar

- `tools/car-model/generate_coupe.py`
- `packages/game-client/public/models/{generic-coupe.glb,README.md}`
- `packages/game-client/src/garage/{static-pose,visual-state,garage-view,model-contract}.ts`
- `packages/game-client/test/{garage-3d,car-rig}.test.ts`, `src/scenes/car-rig.ts`
- `docs/test-reports/phase-10.md`

## Değiştirilen dosyalar

- `packages/game-client/garage.html`, `src/garage-page.ts`, `src/garage/context.ts` (`defaultWheelSpec`), `src/vehicle-page.ts`, `vehicle.html`, `src/scenes/vehicle-scene.ts`, `src/main.ts`
- `docs/architecture/README.md`, `README.md`

## Uygulanan denklemler

- **Göbek konumu (gövde çerçevesi):** `h = h₀ + q·s` (s: süspansiyon hareket ekseni, q: sıkışma).
- **Toe (gövde çerçevesi, dışa bakan eksen a):** `toe = atan2(a_x, |a_y|)`; pozitif: önü içe, iki tarafta da.
- **Kamber:** lastiğin zemine göre eğimi, fizik durumundan (`CornerState.gamma`).
- **Gövde yüksekliği farkı:** referans noktası `(x_aks, 0, 0)`'ın dünya z'si; referans orijini tasarım duruşunda zeminde olduğu için bu doğrudan tasarıma göre fark.
- **Tekerlekte yay oranı:** `k_t = k·MR²`.
- **Aero aks yükü:** `F_z = ½ρv²·C_zA`, aks paylarına moment dengesiyle (`pay_ön = (x − x_arka)/L`); ρ ISA deniz seviyesi.

## Testler ve sonuçlar

`npm run check`: typecheck, test ve build başarılı. **42 test dosyası, 384 test, hepsi geçti.** Aşama 9'a göre 17 yeni test (`game-client/test/garage-3d.test.ts`, `car-rig.test.ts`).

| Test | Neyi doğruluyor |
|---|---|
| Seri duruş | Kalan dikey hız < 1 mm/s; gövde tasarım yüksekliğinden < 5 mm; yalpa yok; sol/sağ yükler eşit; yükler toplamı ağırlığın ±%0.5'i; ön pay kütle merkezinden hesaplananla aynı; tekerlek eksenleri dışa |
| Belirlenimcilik | Aynı kurulum aynı duruş (bit düzeyinde) |
| Yükseklik ayarı | Coilover'da −40 mm ayar gövdeyi −40 mm ±3 mm alçaltıyor (ön ve arka); kütle merkezi > 30 mm iniyor; yalnız ön alçalınca burun aşağı |
| Kamber ayarı | Yerdeki kamber farkı ayar farkına eşit (0.1° içinde); sağ ayna; tekerlek ekseninin z bileşeni kamberi taşıyor (görsel bu ekseni kullanıyor) |
| Toe ayarı | Ölçülen toe ayar değerine eşit, iki arka tekerlekte |
| Koltuklar | Kabuk koltuk ve yolcu koltuğu sökümü sol/sağ yükü ve toplamı değiştiriyor |
| ETRTO | 225/45 ZR18 → 0.225 m; tanınmayan biçimde hata |
| Seri görünüm | Seri jant ve lastik, parça düğümleri kapalı, BMW ölçüleri; birim jant modeli seri jant/lastik oranına uyuyor |
| Parça eşlemesi | Kanat, splitter, kafes, kabuk koltuk, yolcu koltuğu sökümü, dövme ön jant, ön yarı slick, arka drift doğru düğümlere |
| Göstergeler | Son çevrim 3.91, LSD metni, amortisör tıkı, ARB deliği ve rijitliği, basınç, yay oranı fizik parametresinin kendisi; kanat 200 km/h'de arka bastırmayı > 300 N artırıyor |
| Önce/sonra | Alçaltma yaylarında ön yükseklik farkı −25…−35 mm, yay değişti, son çevrim ve hamur değişmedi |
| Model dosyası | glTF başlığı; sözleşmedeki 17 düğümün hepsi, hiçbirinde dönüşüm yok |
| Model ölçüleri | Gövde uzunluğu ve yüksekliği BMW verisi (cm içinde), genişlik ≤ 1780 mm ve > 1740 mm, yerden yükseklik var, ön çıkıntı arka çıkıntıdan kısa |
| Tekerlek parçaları | Birim boyut (yarıçap 1, genişlik ≤ 1) |

### Ölçülen duruşlar

| Kurulum | Gövde ön / arka | Kütle merkezi | Ön pay | Kamber ön / arka (yerde) | Köşe yükü ön / arka |
|---|---|---|---|---|---|
| Seri | +1 / +3 mm | 472 mm | %50.5 | −1.28° / −1.61° | 3701 / 3629 N |
| Coilover −40 mm, kanat, splitter, yarı slick, kabuk koltuk, kafes, yolcu koltuğu sökülü | −39 / −37 mm | 441 mm | %50.1 | −2.42° / −3.71° | 3674 / 3667 N |

- Alçalınca kamberin büyümesi, modeldeki kamber kazancından geliyor (statik ayar değişmedi). Görünümde tekerlekler belirgin biçimde içe yatıyor.
- Kanat 200 km/h'de arkaya +687 N, splitter öne +69 N bastırma ekliyor; sürükleme +151 N.

### Tarayıcıda denetim

Görünüm başsız Chromium'da (SwiftShader yazılım WebGL) `vite preview` üzerinden açılıp ekran görüntüleri alındı:
- seri araç (3/4, yan, ön, üst);
- parça satın alıp takma ve kaydırıcıları oynatma, sayfanın kendi düğmeleri ve kaydırıcılarıyla;
- saydam gövde.

Model yükleniyor, parçalar görünüp kayboluyor, alçaltma ve kamber görünüyor, önceki duruşun kabuğu çiziliyor, etiketler doğru yerde. Bu denetim elle yapıldı; depoda otomatik tarayıcı testi yok.

Denetimde bulunup düzeltilen hatalar:
1. Hamur halkası tekerleğin 0.5 m dışında çiziliyordu (konum ölçekten etkilenmiyor). Konum lastik genişliğiyle çarpıldı.
2. Gösterge tablosunun yazı hizası, paylaşılan stil dosyası nedeniyle sağa yaslanıyordu. Tabloya özel kurallar eklendi.
3. Ön ve arka satırları grup içinde karışıyordu. Gruplara göre sıralandı.

## Performans ölçümleri

| Durum | Süre |
|---|---|
| Statik duruş hesabı, Node (ısınmış) | 67–83 ms (ilk çağrı 200 ms) |
| Statik duruş hesabı, başsız Chromium (yazılım WebGL ile aynı iş parçacığında) | 103–176 ms |
| GLB boyutu | 1.17 MB |

Hesap ana iş parçacığında çalışıyor: kaydırıcı sürüklenirken 60 ms bekleme ve önbellek var, yine de yavaş makinede kısa takılma olabilir (R12, Worker kararı açık).

## Bilinen sorunlar

- **Model genel ve basit:** burun yuvarlak, kapı çizgisi, ızgara ve ayrıntı yok. Koltuklar ve kafes, tavan nedeniyle en iyi "Saydam gövde" seçeneğinde görünüyor.
- **Hamur yalnızca renkli halkayla gösteriliyor;** sırt deseni (slick, drift) modelde yok.
- **Yay ve amortisörün geometrisi yok;** yalnızca göstergede. Viraj demiri, LSD ve son çevrim de öyle.
- **Direksiyon ve tekerlek dönüşü yok:** görünüm statik duruş.
- **Lastik ölçüsünü değiştiren parça katalogda yok.** Görünüm yarıçap ve genişliği ölçekleyebiliyor ama gerçek bir parçayla sınanmadı.
- **Tarayıcı denetimi elle yapıldı** (yukarıda); WebGL çizimi için otomatik test yok.
- **Ön yüklü paket büyük** (three.js dahil > 500 kB); build uyarısı Aşama 3'ten beri var.

## Tamamlanmayan özellikler

- Çizim tarafında otomatik görsel test (ör. ekran görüntüsü karşılaştırması).
- Daha ayrıntılı gövde (yüz bölümleri, kapı ayrımı), sırt desenli lastikler.
- Duruşu Web Worker'da hesaplamak.
- Hareket hâlinde görünüm (fren, viraj, kalkışta gövde hareketi) garajda değil, `vehicle.html`'de.
