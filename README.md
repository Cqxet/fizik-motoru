# Custom Car Simulator

Kendi fizik motoruyla çalışan, gerçek araç verilerine dayalı araç dinamiği, modifiye ve sürüş simülasyonu. TypeScript, Three.js ve WebGL2 ile geliştiriliyor. Hazır fizik motoru kullanılmıyor.

**Durum:** Aşama 8 (garaj ve oyun sistemleri) tamamlandı: `garage.html`'de parça satın alma ve takma, ayar profilleri (sürüş yüksekliği, kamber, toe, amortisör, viraj demiri, lastik basıncı), drag/pist/drift hazır ayarları ve ölçümleri, garajı kaydetme; kurulum `vehicle.html`'de sürülebiliyor. Bkz. [Aşama 8 raporu](docs/test-reports/phase-8.md).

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
