# MASTER PROMPT — CUSTOM CAR SIMULATOR

> Proje sahibinin verdiği ana gereksinim belgesi, 2026-12-21 itibarıyla. Değişmeden saklanır.
> Teknik değerlendirme ve kararlar: [architecture/requirements-review.md](architecture/requirements-review.md), [architecture/README.md](architecture/README.md).

Sıfırdan Geliştirilen Gerçekçi Araç Fiziği, Modifiye ve Sürüş Simülasyonu

- Proje türü: Gerçekçi araç simülasyonu ve modifiye oyunu
- Platform: Web
- Teknoloji: TypeScript, Three.js, WebGL2
- Fizik motoru: Tamamen özel geliştirilecek
- Birim sistemi: SI (m, kg, s, N, Nm, rad, Pa, °C)
- İlk referans araç: BMW E46 M3 (S54)
- Hedef: Gerçek mühendislik prensipleriyle çalışan, genişletilebilir ve yüksek gerçekçilik sunan bir araç simülasyonu.

## 1. ROLÜN VE SORUMLULUĞUN

Sen bu projenin baş mühendisliği, fizik motoru geliştirme, yazılım mimarisi, araç dinamiği, 3D entegrasyon ve kalite kontrol sorumluluğunu üstleniyorsun.

Senden basit bir araba oyunu veya hazır fizik kütüphanesiyle oluşturulmuş bir sürüş prototipi istemiyorum.

Senden istediğim, kendi fizik motoruna sahip, gerçek araç parametreleriyle çalışan, modifiye edilen parçaların araç dinamiklerini doğrudan değiştirdiği profesyonel bir simülasyon altyapısı geliştirmek.

Bütün sistemi sıfırdan ve kontrollü şekilde inşa et.

Aşağıdaki teknolojiler ve yöntemler kullanılabilir:

- TypeScript
- Three.js
- WebGL2
- Web Workers
- Vite
- Vitest
- Standart matematiksel ve sayısal hesaplama yöntemleri

Ancak hazır araç fiziği motorları kullanılmayacak.

Özellikle aşağıdakileri fizik motoru olarak kullanma:

- Cannon.js
- Rapier
- Ammo.js
- PhysX
- Jolt Physics
- VehicleController benzeri hazır araç kontrol sistemleri.

Three.js yalnızca görselleştirme, kamera, model, ışık ve grafik tarafında kullanılabilir.

Fizik hesapları tamamen bağımsız bir çekirdekte gerçekleştirilmeli.

## 2. DEĞİŞTİRİLEMEZ PROJE İLKELERİ

Aşağıdaki kurallar projenin tamamında geçerlidir.

### 2.1. Gerçek fizik

Hiçbir fiziksel özellik yalnızca görsel amaçla eklenemez.

Örneğin:

- Daha geniş lastik takıldığında lastik geometrisi ve fizik parametreleri değişmeli.
- Daha hafif jant takıldığında dönen kütle ataleti değişmeli.
- Turbo takıldığında motorun tork eğrisi, boost basıncı ve turbo gecikmesi değişmeli.
- Coilover takıldığında yay ve amortisör karakteristikleri değişmeli.
- Spoiler takıldığında aerodinamik kuvvetler değişmeli.
- Roll cage takıldığında kütle, ağırlık merkezi ve şasi rijitliği değişmeli.
- Diferansiyel değiştirildiğinde tekerleklere iletilen tork değişmeli.

Her parçanın fiziksel bir karşılığı olmalı.

Bir parçanın etkisi henüz modellenmemişse bu özellik tamamlanmış olarak sunulmamalı.

### 2.2. SI birim sistemi

Bütün fizik hesaplamaları SI birimleriyle gerçekleştirilecek.

Birim dönüşümleri yalnızca veri giriş ve kullanıcı arayüzü katmanında yapılacak.

İç sistemde kilometre/saat, beygir, bar veya santimetre gibi alternatif birimler doğrudan fizik hesaplarında kullanılmayacak.

### 2.3. Modüler mimari

Fizik motoru, araç verileri, modifiye sistemi, grafik motoru ve arayüz birbirinden bağımsız olacak.

Fizik motoru tarayıcı veya Three.js olmadan çalıştırılabilecek.

### 2.4. Gerçek veriler ve tahminler

Araç verilerini üç kategoriye ayır:

1. Ölçülmüş: Güvenilir gerçek test veya üretici verileri.
2. Kalibre edilmiş: Gerçek performans verilerine göre doğrulanmış parametreler.
3. Tahmini: Henüz doğrulanmamış mühendislik varsayımları.

Tahmini verileri gerçek veri gibi sunma.

Kaynağı belirsiz araç verileri uydurma.

## 3. TEKNİK MİMARİ

Projeyi aşağıdaki mimariye göre oluştur.

```
custom-car-simulator/
│
├── packages/
│   ├── physics-core/
│   │   ├── math/
│   │   ├── rigid-body/
│   │   ├── integration/
│   │   ├── suspension/
│   │   ├── tires/
│   │   ├── engine/
│   │   ├── drivetrain/
│   │   ├── differential/
│   │   ├── brakes/
│   │   ├── aerodynamics/
│   │   ├── collision/
│   │   └── thermal/
│   │
│   ├── vehicle-data/
│   │   ├── vehicles/
│   │   ├── parts/
│   │   └── schemas/
│   │
│   ├── tuning-system/
│   ├── telemetry/
│   ├── physics-tests/
│   │
│   └── game-client/
│       ├── rendering/
│       ├── vehicle-visuals/
│       ├── garage/
│       ├── tracks/
│       ├── camera/
│       └── interface/
│
├── tools/
│   ├── dyno/
│   ├── telemetry-viewer/
│   ├── vehicle-validator/
│   └── benchmark/
│
└── docs/
    ├── architecture/
    ├── physics/
    ├── vehicle-data/
    └── test-reports/
```

Gerekli gördüğün ek modülleri ekleyebilirsin. Ancak temel mimari ayrımı koru.

## 4. FİZİK MOTORU

### 4.1. Zaman yönetimi

Sabit zaman adımı kullan.

- Başlangıç frekansı: 240 Hz.
- Fizik zaman adımı: 1/240 saniye.
- Görsel FPS fizik frekansından bağımsız.
- Render interpolasyonu kullanılabilir.
- Gerekli durumlarda adaptif olmayan, kontrollü fizik alt adımları kullanılabilir.

Fizik zaman adımının değişmesi nedeniyle araç davranışı bozulmamalı.

### 4.2. Rigid Body

6 serbestlik dereceli rijit cisim sistemi oluştur.

Desteklenecek özellikler:

- Üç eksende doğrusal hareket.
- Üç eksende açısal hareket.
- Kütle.
- Kütle merkezi.
- 3x3 atalet tensörü.
- Dünya ve gövde koordinat sistemleri.
- Kuvvet ve moment uygulaması.
- Quaternion yönelim güncellemesi.
- Açısal momentum ve atalet dönüşümleri.

Parçaların kütlesini ve montaj konumlarını kullanarak toplam araç kütlesini, CoG ve atalet tensörünü hesapla.

Parçalar takıldığında ve söküldüğünde bu değerleri yeniden hesapla.

### 4.3. Motor sistemi

Gerçek motor karakteristiğine dayalı motor simülasyonu oluştur.

Desteklenecek özellikler:

- RPM.
- Tork eğrisi.
- Motor sürtünmesi.
- Motor freni.
- Volan ataleti.
- Rölanti kontrolü.
- Devir kesici.
- Gaz kelebeği.
- Motor sıcaklığı.
- Yağ sıcaklığı.
- Yağ basıncı.
- Soğutma sistemi.
- Yakıt tüketimi.
- Motor hasarı.

Motor torku yalnızca sabit bir hız çarpanı olmamalı.

Motorun dinamik davranışı RPM, gaz kelebeği, sıcaklık ve yükle ilişkili olmalı.

### 4.4. Turbo ve supercharger

Turbo sisteminde:

- Egzoz enerjisi.
- Turbo atalet momenti.
- Spool süresi.
- Boost basıncı.
- Wastegate.
- Blow-off valve.
- Intercooler.
- Emme havası sıcaklığı.
- Turbo verimi.

modellenmeli.

Turbo değiştirildiğinde motorun davranışı fiziksel olarak yeniden hesaplanmalı.

### 4.5. Şanzıman ve diferansiyel

Desteklenecek sistemler:

- Manuel şanzıman.
- Otomatik şanzıman için ileri geliştirmeye uygun altyapı.
- Debriyaj kayması.
- Debriyaj tork kapasitesi.
- Vites oranları.
- Final drive.
- Mekanik aktarma kayıpları.
- FWD, RWD ve AWD.
- Açık diferansiyel.
- Welded diferansiyel.
- 1-way LSD.
- 1.5-way LSD.
- 2-way LSD.

Diferansiyel davranışı yalnızca tekerlek hızlarını eşitlemekten ibaret olmamalı. Tork aktarımını ve kilitleme karakteristiğini modelle.

## 5. SÜSPANSİYON VE ARAÇ GEOMETRİSİ

Dört tekerleği birbirinden bağımsız hesapla.

Desteklenecek özellikler:

- Yay sertliği.
- Bump damping.
- Rebound damping.
- Bump stop.
- Süspansiyon hareket mesafesi.
- Anti-roll bar.
- Camber.
- Caster.
- Toe.
- Ride height.
- Ackermann steering.
- Direksiyon oranı.

Süspansiyon kuvvetlerini gerçek tekerlek temas noktalarına uygula.

Ağırlık transferi, gövde hareketleri ve lastik yükleri birbirleriyle tutarlı olmalı.

Virajda body roll, frenlemede dive ve hızlanmada squat ortaya çıkmalı.

## 6. LASTİK FİZİĞİ

Burası projenin en kritik modüllerinden biridir.

Pacejka Magic Formula tabanlı lastik modeli geliştir.

Desteklenecek özellikler:

- Longitudinal slip ratio.
- Lateral slip angle.
- Longitudinal force.
- Lateral force.
- Aligning moment.
- Combined slip.
- Load sensitivity.
- Camber thrust.
- Lastik basıncı.
- Lastik sıcaklığı.
- Lastik aşınması.
- Lastik yanak esnemesi.
- Farklı lastik hamurları.

Combined Slip için sürtünme elipsi veya uygun bir birleşik kuvvet modeli kullan.

Lastiğin üretebileceği kuvvetler dikey yük ve yüzey özellikleriyle ilişkili olmalı.

Yüzeyler:

- Kuru asfalt.
- Islak asfalt.
- Çakıl.
- Çim.
- Toprak.
- Kerb.

Lastik hamurları:

- Street.
- Sport.
- Semi-slick.
- Slick.
- Drift.
- Rally.

Farklı lastik tipleri yalnızca tutuş katsayısı değiştirilerek modellenmemeli. Mümkün olduğunca sıcaklık, yük duyarlılığı ve çalışma aralığı da farklılaştırılmalı.

## 7. AERODİNAMİK

Aerodinamik hesapları hız, hava yoğunluğu, araç geometrisi ve rüzgârla ilişkili olmalı.

Hava direnci:

F_drag = 0.5 × rho × Cd × A × v²

Desteklenecek özellikler:

- Drag coefficient.
- Ön ve arka downforce.
- Spoiler.
- Rear wing.
- Diffuser.
- Ground effect.
- Rüzgâr yönü.
- Rüzgâr hızı.
- Aerodinamik denge.

Aerodinamik kuvvetleri doğru konumlarda uygulayarak araç üzerinde oluşan momentleri de hesapla.

## 8. FREN SİSTEMİ

Fren sistemini pedal hareketinden tekerlek fren torkuna kadar modelle.

Desteklenecek özellikler:

- Fren pedal oranı.
- Hidrolik basınç.
- Kaliper pistonları.
- Disk çapı.
- Balata sürtünmesi.
- Brake bias.
- ABS.
- TCS.
- Fren sıcaklığı.
- Brake fade.
- Fren aşınması.

ABS ve TCS sistemleri ilk aşamada temel mekanik fren modelinden ayrı modüller olarak tasarlanmalı.

## 9. MODİFİYE SİSTEMİ

Oyunun temel özelliklerinden biri kapsamlı modifiye sistemi olacak.

Her modifiye parçası fizik motoruna veri sağlayan gerçek bir bileşen olmalı.

Kategoriler:

**Motor:** Piston. Krank mili. Eksantrik mili. Supap. Silindir kapağı. Turbo. Supercharger. Intercooler. Emme manifoldu. Egzoz manifoldu. ECU.

**Aktarma:** Debriyaj. Volan. Şanzıman. Diferansiyel. Aks. Final drive.

**Süspansiyon:** Coilover. Yay. Amortisör. Viraj demiri. Salıncak. Burç. Ayarlanabilir bağlantılar.

**Jant ve lastik:** Jant çapı. Jant genişliği. Jant ofseti. Lastik genişliği. Yanak oranı. Lastik çapı. Lastik hamuru. Lastik basıncı.

**Fren:** Disk. Kaliper. Balata. Fren merkezi. Fren hortumu.

**Aerodinamik:** Spoiler. Kanat. Splitter. Diffuser. Bodykit.

**Şasi ve ağırlık:** Koltuk. Roll cage. Kaput. Kapılar. Bagaj. Hafifletme parçaları.

Her parça için:

- Kütle.
- Montaj konumu.
- Atalet etkisi.
- Fiziksel özellikler.
- Uyumluluk.
- Fiyat.
- Teknik özellikler.

tanımlanmalı.

Parça takıldığında bütün bağımlı sistemler tutarlı şekilde güncellenmeli.

## 10. İLK REFERANS ARAÇ: BMW E46 M3

İlk araç olarak BMW E46 M3 S54 kullanılacak.

Araç konfigürasyonunda aşağıdakiler bulunmalı:

- Araç kütlesi.
- Dingil mesafesi.
- İz genişliği.
- Boyutlar.
- Kütle merkezi.
- Atalet tensörü.
- Motor deplasmanı.
- Motor tork eğrisi.
- Redline.
- Volan ataleti.
- Şanzıman oranları.
- Diferansiyel.
- Süspansiyon.
- Lastik ebatları.
- Fren sistemi.
- Aerodinamik değerler.

Gerçek ve doğrulanabilir verileri araştır.

Bütün bilinmeyen parametreleri belirsiz olarak işaretle.

Aracın performansını gerçek verilerle karşılaştır.

## 11. DOĞRULAMA VE TEST SİSTEMİ

Fizik motoru test edilmeden hiçbir modül tamamlanmış sayılmayacak.

Otomatik testler oluştur.

**Temel fizik testleri:** Newton hareket yasaları. Kuvvet ve ivme ilişkisi. Açısal hareket. Enerji korunumu. Atalet tensörü doğruluğu. Quaternion normalizasyonu. Sayısal kararlılık.

**Araç testleri:** 0–100 km/h. 100–200 km/h. 100–0 km/h. Maksimum hız. Skidpad. Fren mesafesi. Viraj davranışı. Hızlanma ve ağırlık transferi.

**Modifiye testleri:** Farklı lastiklerin karşılaştırılması. Turbo değişiminin etkisi. Farklı diferansiyeller. Farklı yay sertlikleri. Jant kütlesi değişimi. Aerodinamik modifikasyonlar.

Testlerde beklenen sonuçlar önceden tanımlanmalı.

Sadece testlerin çalışması değil, sonuçların fiziksel açıdan mantıklı olması da kontrol edilmeli.

## 12. TELEMETRİ

Gerçek zamanlı telemetri sistemi oluştur.

İzlenecek değerler: Motor RPM. Motor torku. Motor gücü. Boost. Araç hızı. Gaz kelebeği. Fren basıncı. Vites. Her tekerleğin hızı. Her tekerleğin Fz değeri. Slip ratio. Slip angle. Lastik sıcaklığı. Fren sıcaklığı. Süspansiyon sıkışması. Gövde roll, pitch ve yaw. Yanal G. Boylamasına G.

Dyno grafiği ve canlı telemetri ekranı geliştir.

## 13. GRAFİK VE OYUN TARAFI

Fizik motoru bağımsız olarak doğrulandıktan sonra Three.js entegrasyonunu gerçekleştir.

Görsel sistem: Gerçekçi araç modelleri. Doğru tekerlek animasyonları. Direksiyon hareketi. Süspansiyon hareketi. Fren kaliperleri. Egzoz efektleri. Lastik dumanı. Araç gövde hareketleri. Gerçekçi kamera sistemi. Garaj. Modifiye arayüzü. Test pistleri.

Önemli: Görsel tekerlek hareketleri fizik motorunun çıktılarından alınmalı. Görsel animasyon kendi başına fiziksel sonuç uydurmamalı.

## 14. GELİŞTİRME AŞAMALARI

Projeyi aşağıdaki sırayla geliştir.

- **AŞAMA 0 — Proje denetimi ve altyapı:** Mevcut dosyaları incele. Teknik mimariyi oluştur. Geliştirme ortamını doğrula. Temel test altyapısını hazırla.
- **AŞAMA 1 — Fizik çekirdeği:** SI matematiği. Rigid body. Kütle merkezi. Atalet tensörü. Quaternion. Sabit zaman adımı. Entegrasyon. Temel fizik testleri.
- **AŞAMA 2 — Güç aktarımı:** Motor. Tork eğrisi. Debriyaj. Şanzıman. Diferansiyel. Tekerlek torku.
- **AŞAMA 3 — Süspansiyon ve lastikler:** Dört tekerlek teması. Yay ve amortisör. Anti-roll bar. Lastik fiziği. Combined Slip. Ağırlık transferi.
- **AŞAMA 4 — Fren ve aerodinamik:** Hidrolik fren. ABS. TCS. Drag. Downforce. Rüzgâr.
- **AŞAMA 5 — Araç konfigürasyonu ve modifiye:** BMW E46 M3. Parça veri sistemi. Dinamik kütle. Parça uyumluluğu. Modifiye hesaplamaları.
- **AŞAMA 6 — Telemetri ve gerçekçilik testleri:** Dyno. Hızlanma. Frenleme. Skidpad. Regresyon testleri. Parametre kalibrasyonu.
- **AŞAMA 7 — Three.js entegrasyonu:** 3D araç. Test pisti. Kamera. Sürüş kontrolleri. Fizik ve görsel senkronizasyon.
- **AŞAMA 8 — Garaj ve oyun sistemleri:** Modifiye arayüzü. Parça satın alma. Araç kaydetme. Ayar profilleri. Farklı sürüş disiplinleri.
- **AŞAMA 9 — İleri simülasyon:** Node-beam deformasyonu. Mekanik hasar. Gelişmiş motor simülasyonu. Detaylı termal modeller. İleri elektronik sistemler.

## 15. KOD KALİTESİ VE GELİŞTİRME KURALLARI

1. Her modülü ayrı geliştir.
2. TypeScript strict mode kullan.
3. Gereksiz bağımlılık ekleme.
4. Fizik kodlarını grafik kodlarından ayır.
5. Her önemli fiziksel fonksiyon için test yaz.
6. Sayısal kararlılığı kontrol et.
7. NaN ve Infinity değerlerini tespit et.
8. Fiziksel olarak imkânsız durumları yakala.
9. Performans ölçümleri gerçekleştir.
10. Önceki çalışan sistemleri bozma.
11. Testleri çalıştırmadan tamamlandı deme.
12. Hataları gizleme.
13. TODO bıraktığın özellikleri tamamlanmış gibi gösterme.
14. Geçici çözümleri kalıcı mimari olarak sunma.
15. Kod tekrarını azalt.
16. Her aşamada teknik dokümantasyon oluştur.

Bir fiziksel sistem henüz tamamlanmadıysa açıkça belirt.

## 16. DONANIM VE PERFORMANS

Proje farklı donanımlarda çalışabilecek şekilde geliştirilmeli.

Özellikle: AMD GPU. NVIDIA GPU. Intel GPU. Farklı tarayıcılar. Düşük ve orta seviye bilgisayarlar.

Fizik hesaplamalarının grafik performansına gereksiz bağımlılığı olmamalı.

240 Hz fizik hedefi korunmalı ancak gerçek donanımda performans ölçülmeli.

Fizik hesaplamaları için ayrı benchmark oluştur.

Grafik kalitesi düşürüldüğünde fizik doğruluğu değişmemeli.

## 17. ÇALIŞMA VE TESLİMAT PROTOKOLÜ

Bu projeyi tek seferde ve kontrolsüz şekilde yazma.

Her aşamada şu prosedürü uygula:

1. Önce mevcut kodu incele.
2. Aşamanın teknik gereksinimlerini belirle.
3. Değiştirilecek dosyaları planla.
4. Uygulamayı gerçekleştir.
5. Otomatik testleri çalıştır.
6. Hataları düzelt.
7. Performans ölçümü yap.
8. Dokümantasyonu güncelle.
9. Aşama raporu oluştur.
10. Çalışan sürümü ve Git checkpoint'ini hazırla.

Her aşamanın sonunda şu raporu ver: Yapılan çalışmalar. Oluşturulan dosyalar. Değiştirilen dosyalar. Uygulanan fizik denklemleri. Gerçekleştirilen testler. Test sonuçları. Performans ölçümleri. Bilinen sorunlar. Tamamlanmayan özellikler. Bir sonraki aşamanın hedefleri.

Test edilmemiş bir özelliği doğrulanmış olarak raporlama.

Mevcut çalışan özellikleri gereksiz yere yeniden yazma.

Büyük değişikliklerden önce Git checkpoint oluştur.

## 18. ÖNEMLİ GELİŞTİRME TALİMATI

Projeyi geliştirirken sürekli daha kolay bir yol arayarak fiziksel doğruluğu azaltma.

Bir sistem karmaşıksa onu basitleştirmek yerine modüllere böl.

Bir fizik denklemi hesaplama açısından pahalıysa önce profil çıkar, ardından doğruluğu koruyan optimizasyonları araştır.

Gerektiğinde mühendislik kaynaklarını ve akademik çalışmaları incele.

Özellikle araç dinamiği, lastik mekaniği, motor simülasyonu, süspansiyon geometrisi ve aerodinamik konularında teknik kaynaklardan yararlan.

Kendi uyguladığın modellerin varsayımlarını belgele.

Gerçekçilik konusunda iddialı ol ama doğrulanmamış sonuçları gerçek simülasyon başarısı olarak gösterme.

## 19. İLK GÖREVİN

Şimdi projeye başla.

Ancak ilk mesajında doğrudan yüzlerce dosya oluşturma.

Öncelikle:

1. Çalışma ortamını ve mevcut proje dosyalarını incele.
2. Mevcut kod varsa analiz et.
3. Proje için en uygun teknik mimariyi belirle.
4. Yukarıdaki gereksinimlerin uygulanabilirliğini değerlendir.
5. Eksik veya teknik açıdan hatalı gördüğün noktaları tespit et.
6. Aşama 0 için uygulanabilir bir geliştirme planı hazırla.

Ardından Aşama 0'ı gerçekten uygula, test et ve raporla.

Benden her küçük işlem için onay bekleme. Güvenli ve geri alınabilir mühendislik kararlarını kendin ver.

Ancak temel mimariyi değiştirecek, fizik modelinin doğruluğunu etkileyecek veya proje hedeflerini değiştirecek önemli kararları gerekçelendir.

Nihai hedef: Kendi fizik motoruyla çalışan, gerçek araç verilerine dayalı, derin modifiye seçenekleri sunan ve fiziksel davranışları testlerle doğrulanabilen profesyonel bir araç simülasyonu geliştirmek.

Bu projede başarı ölçütü yalnızca oyunun güzel görünmesi değil, aracın gerçekten doğru davranmasıdır.
