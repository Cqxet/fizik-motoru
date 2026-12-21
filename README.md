# Custom Car Simulator

Kendi fizik motoruyla çalışan, gerçek araç verilerine dayalı araç dinamiği, modifiye ve sürüş simülasyonu. TypeScript, Three.js ve WebGL2 ile geliştiriliyor. Hazır fizik motoru kullanılmıyor.

**Durum:** Aşama 10 (garajda canlı 3B görünüm) tamamlandı: parça takınca, sökünce ya da ayar kaydırıcısını oynatınca 3B araç anında değişiyor; duruş (sürüş yüksekliği, yunuslama, kamber, toe, köşe yükleri, kütle merkezi) fizik modelinden hesaplanıyor, geometrisi olmayan değerler canlı göstergelerde, önceki duruşla karşılaştırmalı. Gövde Blender betiğiyle üretilmiş genel bir coupe. Bkz. [Aşama 10 raporu](docs/test-reports/phase-10.md). Önceki: [Aşama 9 raporu](docs/test-reports/phase-9.md) (ESC, hız sınırlayıcı, motor ve lastik ısısı, node-beam).

## Başlangıç

Gereksinim: Node ≥ 20 (geliştirme Node 24 ile yapılıyor).

```
npm install
npm run check      # tip denetimi + testler + build
npm run bench      # fizik benchmark'ları
npm run dev        # rijit cisim doğrulama sahnesi: http://localhost:5173
```

## Belgeler

- [Ana gereksinimler](docs/MASTER_PROMPT.md)
- [Mimari ve kararlar](docs/architecture/README.md)
- [Gereksinimlerin teknik değerlendirmesi](docs/architecture/requirements-review.md)
- [Rijit cisim modeli](docs/physics/rigid-body.md)
- [Araç verisi kaynak politikası](docs/vehicle-data/provenance.md)
- [Test raporları](docs/test-reports/)
