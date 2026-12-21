# Custom Car Simulator

Kendi fizik motoruyla çalışan, gerçek araç verilerine dayalı araç dinamiği, modifiye ve sürüş simülasyonu. TypeScript, Three.js ve WebGL2 ile geliştiriliyor. Hazır fizik motoru kullanılmıyor.

**Durum:** Aşama 1 (fizik çekirdeği: rijit cisim, kütle özellikleri, sabit adım) tamamlandı. Henüz araç alt sistemi (motor, lastik, süspansiyon) yok. Bkz. [Aşama 1 raporu](docs/test-reports/phase-1.md).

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
