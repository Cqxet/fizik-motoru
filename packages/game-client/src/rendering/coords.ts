/**
 * Fizik ↔ Three.js koordinat dönüşümü (ADR-008).
 *
 * Fizik (dünya): sağ el, z yukarı. Araç gövdesi ISO 8855: x ileri, y sola, z yukarı.
 * Three.js:      sağ el, y yukarı, kamera varsayılan olarak −z'ye bakar.
 *
 * Eşleme: three = (fizik.x, fizik.z, −fizik.y)
 * Bu bir dönüştür (det = +1; x ekseni etrafında −90°), yansıma değildir;
 * dolayısıyla quaternion'lar da aynı dönüşle eşlenir:
 *   q_three = (q.x, q.z, −q.y, q.w)
 *
 * Bu dosya bilerek Three.js'i içe aktarmaz: saf fonksiyonlardır ve Node'da
 * test edilir. Görsel katman fizik sonucunu yalnızca bu eşlemeyle okur.
 */
export interface XYZ {
  x: number;
  y: number;
  z: number;
}
export interface XYZW extends XYZ {
  w: number;
}

export function physicsToThreePosition(p: Readonly<XYZ>, out: XYZ): XYZ {
  const x = p.x, y = p.y, z = p.z;
  out.x = x;
  out.y = z;
  out.z = -y;
  return out;
}

export function physicsToThreeQuaternion(q: Readonly<XYZW>, out: XYZW): XYZW {
  const x = q.x, y = q.y, z = q.z, w = q.w;
  out.x = x;
  out.y = z;
  out.z = -y;
  out.w = w;
  return out;
}
