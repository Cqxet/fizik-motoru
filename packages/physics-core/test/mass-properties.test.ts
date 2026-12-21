import { describe, expect, it } from 'vitest';
import {
  Mat3,
  Vec3,
  composeMassProperties,
  pointMassInertia,
  solidBoxInertia,
  solidCylinderYInertia,
  validateInertiaTensor,
  type MassElement,
} from '../src/index.ts';

// Bu testlerdeki kütle ve boyutlar yalnızca formülleri sınamak için seçilmiş
// yapay değerlerdir; herhangi bir aracın verisi değildir.

describe('temel şekil tensörleri (ders kitabı formülleri)', () => {
  it('dolu kutu: Ixx = m(ly² + lz²)/12', () => {
    const I = solidBoxInertia(12, 2, 1, 0.5);
    expect(I.get(0, 0)).toBeCloseTo((12 * (1 + 0.25)) / 12, 14);
    expect(I.get(1, 1)).toBeCloseTo((12 * (4 + 0.25)) / 12, 14);
    expect(I.get(2, 2)).toBeCloseTo((12 * (4 + 1)) / 12, 14);
  });

  it('dolu silindir (y ekseni): eksenel moment ½ m r²', () => {
    const I = solidCylinderYInertia(10, 0.3, 0.2);
    expect(I.get(1, 1)).toBeCloseTo(0.5 * 10 * 0.09, 14);
    expect(I.get(0, 0)).toBeCloseTo((10 * (3 * 0.09 + 0.04)) / 12, 14);
  });
});

describe('composeMassProperties (paralel eksen teoremi)', () => {
  it('iki yarım kutunun bileşimi tam kutuya eşittir', () => {
    // Bütün kutu: m=12, 2 × 1 × 0.5 m. x boyunca iki eşit parçaya bölünür.
    const half = (sign: number): MassElement => ({
      name: `half${sign}`,
      mass: 6,
      centerOfMass: new Vec3(0.5 * sign, 0, 0),
      inertia: solidBoxInertia(6, 1, 1, 0.5),
    });
    const p = composeMassProperties([half(1), half(-1)]);
    expect(p.mass).toBe(12);
    expect(p.centerOfMass.equals(new Vec3(), 1e-15)).toBe(true);
    expect(p.inertia.equals(solidBoxInertia(12, 2, 1, 0.5), 1e-13)).toBe(true);
  });

  it('kütle merkezi kütle ağırlıklı ortalamadır ve eksen dışı çarpımlar doğru işaretlidir', () => {
    const p = composeMassProperties([
      { name: 'a', mass: 1, centerOfMass: new Vec3(1, 1, 0), inertia: pointMassInertia() },
      { name: 'b', mass: 1, centerOfMass: new Vec3(-1, -1, 0), inertia: pointMassInertia() },
      { name: 'c', mass: 2, centerOfMass: new Vec3(0, 0, 0), inertia: pointMassInertia() },
    ]);
    expect(p.centerOfMass.equals(new Vec3(), 1e-15)).toBe(true);
    // Her nokta için m(|d|²E − ddᵀ); d=(1,1,0): [[1,−1,0],[−1,1,0],[0,0,2]]
    expect(p.inertia.equals(Mat3.fromRows([2, -2, 0], [-2, 2, 0], [0, 0, 4]), 1e-15)).toBe(true);
  });

  it('parça takılıp söküldüğünde başlangıç değerlerine tam olarak dönülür', () => {
    const base: MassElement[] = [
      { name: 'chassis', mass: 1000, centerOfMass: new Vec3(1.3, 0, 0.5), inertia: solidBoxInertia(1000, 4, 1.7, 1.2) },
      { name: 'engine', mass: 200, centerOfMass: new Vec3(2.4, 0, 0.45), inertia: solidBoxInertia(200, 0.7, 0.6, 0.6) },
    ];
    const cage: MassElement = { name: 'cage', mass: 40, centerOfMass: new Vec3(1.0, 0, 0.9), inertia: solidBoxInertia(40, 1.5, 1.3, 1.0) };
    const before = composeMassProperties(base);
    const withCage = composeMassProperties([...base, cage]);
    const after = composeMassProperties(base);
    // Kafes yüksekte ve arkada: CoG yükselir ve arkaya kayar.
    expect(withCage.centerOfMass.z).toBeGreaterThan(before.centerOfMass.z);
    expect(withCage.centerOfMass.x).toBeLessThan(before.centerOfMass.x);
    expect(withCage.inertia.get(0, 0)).toBeGreaterThan(before.inertia.get(0, 0));
    expect(after.mass).toBe(before.mass);
    expect(after.centerOfMass.equals(before.centerOfMass, 0)).toBe(true);
    expect(after.inertia.equals(before.inertia, 0)).toBe(true);
  });

  it('kütlesi pozitif olmayan parçayı reddeder', () => {
    expect(() =>
      composeMassProperties([{ name: 'bad', mass: 0, centerOfMass: new Vec3(), inertia: pointMassInertia() }]),
    ).toThrow(/bad/);
    expect(() => composeMassProperties([])).toThrow();
  });
});

describe('validateInertiaTensor (fiziksel olarak imkânsız cisimler)', () => {
  it('geçerli tensörü kabul eder', () => {
    expect(validateInertiaTensor(solidBoxInertia(10, 1, 2, 3))).toEqual([]);
  });

  it('üçgen eşitsizliğini ihlal eden tensörü reddeder (1 + 1 < 3)', () => {
    expect(validateInertiaTensor(Mat3.diagonal(1, 1, 3))[0]?.message).toMatch(/üçgen/);
  });

  it('sınır durumu (ince levha, I₁ + I₂ = I₃) geçerlidir', () => {
    expect(validateInertiaTensor(Mat3.diagonal(1, 2, 3))).toEqual([]);
  });

  it('negatif veya sıfır asal momenti reddeder', () => {
    expect(validateInertiaTensor(Mat3.diagonal(-1, 2, 2)).length).toBeGreaterThan(0);
    // Doğru üzerindeki noktasal kütleler: eksen etrafında sıfır moment.
    expect(validateInertiaTensor(Mat3.diagonal(0, 2, 2)).length).toBeGreaterThan(0);
  });

  it('simetrik olmayan ve NaN içeren tensörü reddeder', () => {
    expect(validateInertiaTensor(Mat3.fromRows([2, 0.5, 0], [0, 2, 0], [0, 0, 2])).map((i) => i.message)).toContain(
      'tensör simetrik değil',
    );
    expect(validateInertiaTensor(Mat3.diagonal(Number.NaN, 1, 1)).length).toBe(1);
  });
});
