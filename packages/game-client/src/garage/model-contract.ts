/**
 * Garaj modelinin (public/models/generic-coupe.glb) düğüm sözleşmesi.
 * Üreten: tools/car-model/generate_coupe.py. Görünüm (garage-view.ts) ve
 * model testi aynı listeyi kullanır; three.js içermez.
 */
export const MODEL_URL_PATH = 'models/generic-coupe.glb';

/** Gövdeye bağlı, her zaman görünür düğümler. */
export const BODY_NODES = ['body', 'wheel-liners', 'interior', 'lights-front', 'lights-rear', 'mirrors'] as const;
/** Takılı parçaya göre açılıp kapanan düğümler. */
export const PART_NODES = ['rear-wing', 'front-splitter', 'roll-cage', 'seat-stock-left', 'seat-stock-right', 'seat-bucket-left'] as const;
/** Birim boyutlu tekerlek parçaları: dış yarıçap 1, genişlik 1, eksen fizik y (three −z), dış yüz fizik +y. */
export const WHEEL_NODES = ['tire', 'rim-stock', 'rim-forged', 'brake-disc', 'caliper'] as const;
export const REQUIRED_NODES: readonly string[] = [...BODY_NODES, ...PART_NODES, ...WHEEL_NODES];
/** Jant yatağının birim modeldeki yarıçapı (generate_coupe.py build_rim). */
export const UNIT_RIM_RADIUS = 0.69;
