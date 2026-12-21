# Custom Car Simulator

Kendi fizik motoruyla çalışan, gerçek araç verilerine dayalı araç dinamiği, modifiye ve sürüş simülasyonu. TypeScript, Three.js ve WebGL2 ile geliştiriliyor. Hazır fizik motoru kullanılmıyor.

**Durum:** Aşama 5'in çekirdeği (araç verisi ve modifiye sistemi) tamamlandı: BMW E46 M3 (AB coupe, manuel) kaynaklı verilerle modellendi, parça sistemi çalışıyor. Performans kalibrasyonu Aşama 6'da. Bkz. [Aşama 5 raporu](docs/test-reports/phase-5.md).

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
