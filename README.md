# Custom Car Simulator

Kendi fizik motoruyla çalışan, gerçek araç verilerine dayalı araç dinamiği, modifiye ve sürüş simülasyonu. TypeScript, Three.js ve WebGL2 ile geliştiriliyor. Hazır fizik motoru kullanılmıyor.

**Durum:** Aşama 7 (Three.js entegrasyonu) tamamlandı: `vehicle.html` sahnesinde BMW E46 M3 test pistinde klavyeyle sürülebiliyor (fren, el freni, vites, telemetri CSV). Bkz. [Aşama 7 raporu](docs/test-reports/phase-7.md).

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
