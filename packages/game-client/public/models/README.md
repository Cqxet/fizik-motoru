# Garaj modelleri

## `generic-coupe.glb`

- **Kaynak:** bu deponun kendi çıktısı. `tools/car-model/generate_coupe.py` betiği Blender'ı Python modülü olarak (PyPI `bpy` 5.3.1) kullanıp modeli baştan üretir. Dış model, doku, fotoğraf veya tarama kullanılmadı.
- **Lisans:** deponun kendisiyle aynı. Üçüncü taraf hakkı yok.
- **Ne olduğu:** genel bir iki kapılı coupe. BMW E46 M3 Coupé'nin BMW verisindeki ölçülerinde (uzunluk 4492, genişlik 1780, yükseklik 1372, dingil mesafesi 2731, iz 1508/1525 mm), ama bir E46'nın kopyası değil: amblem, ızgara ya da tescilli tasarım öğesi yok.
- **Neden hazır model değil:** araştırılan E46 modelleri ya oyunlardan çıkarılmış (yeniden dağıtılamaz), ya ücretli, ya da lisansı belirsizdi. Değiştirmeye ve yeniden dağıtmaya açıkça izin veren (CC0/CC-BY) bir E46 modeli bulunamadı. Ayrıntı: ADR-024.
- **Koordinatlar:** fizik referans çerçevesinde üretilir (ISO 8855; orijin arka aks altında zeminde, tasarım sürüş yüksekliğinde). glTF'nin +Y yukarı dönüşümü ADR-008 eşlemesiyle aynıdır, düğümlerde ek dönüşüm yoktur.
- **Düğümler:** `game-client/src/garage/model-contract.ts` (test edilir).

Yeniden üretmek için:

```
python3 -m venv .venv && .venv/bin/pip install bpy
.venv/bin/python tools/car-model/generate_coupe.py packages/game-client/public/models/generic-coupe.glb
```
