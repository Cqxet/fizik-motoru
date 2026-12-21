import { describe, expect, it } from 'vitest';
import { Mat3, Quat, Vec3, symmetricEigen } from '../src/index.ts';
import { randomUnitQuat, randomVec, rng } from './helpers.ts';

const EPS = 1e-12;

describe('Vec3', () => {
  it('sağ el kuralı: x × y = z, y × z = x, z × x = y', () => {
    const x = new Vec3(1, 0, 0), y = new Vec3(0, 1, 0), z = new Vec3(0, 0, 1);
    expect(new Vec3().crossVectors(x, y).equals(z)).toBe(true);
    expect(new Vec3().crossVectors(y, z).equals(x)).toBe(true);
    expect(new Vec3().crossVectors(z, x).equals(y)).toBe(true);
  });

  it('çapraz çarpım takma ad güvenli (a = a × b)', () => {
    const a = new Vec3(1, 2, 3), b = new Vec3(-4, 5, 0.5);
    const expected = new Vec3().crossVectors(a.clone(), b);
    a.crossVectors(a, b);
    expect(a.equals(expected, EPS)).toBe(true);
  });

  it('sıfır vektör normalize edilemez ve değişmez', () => {
    const v = new Vec3();
    expect(v.normalize()).toBe(false);
    expect(v.isFinite()).toBe(true);
  });
});

describe('Quat', () => {
  it('z ekseni etrafında +90° x eksenini y eksenine döndürür', () => {
    const q = new Quat().setFromAxisAngle(new Vec3(0, 0, 1), Math.PI / 2);
    const v = q.rotateVector(new Vec3(1, 0, 0), new Vec3());
    expect(v.equals(new Vec3(0, 1, 0), EPS)).toBe(true);
  });

  it('dönüş matrisi ile quaternion aynı dönüşü verir; matris ortonormal ve det = +1', () => {
    const r = rng(1);
    for (let i = 0; i < 200; i++) {
      const q = randomUnitQuat(r);
      const v = randomVec(r, 10);
      const R = new Mat3().setFromQuat(q);
      expect(R.transformVector(v, new Vec3()).equals(q.rotateVector(v, new Vec3()), 1e-12)).toBe(true);
      expect(R.determinant()).toBeCloseTo(1, 12);
      const RtR = R.clone().transpose().multiply(R);
      expect(RtR.equals(new Mat3(), 1e-14)).toBe(true);
    }
  });

  it('inverseRotateVector, rotateVector işleminin tersidir', () => {
    const r = rng(2);
    for (let i = 0; i < 100; i++) {
      const q = randomUnitQuat(r), v = randomVec(r, 5);
      const back = q.inverseRotateVector(q.rotateVector(v, new Vec3()), new Vec3());
      expect(back.equals(v, 1e-12)).toBe(true);
    }
  });

  it('bileşim: (a ⊗ b)·v = a·(b·v)', () => {
    const r = rng(3);
    for (let i = 0; i < 100; i++) {
      const a = randomUnitQuat(r), b = randomUnitQuat(r), v = randomVec(r);
      const lhs = new Quat().multiplyQuats(a, b).rotateVector(v, new Vec3());
      const rhs = a.rotateVector(b.rotateVector(v, new Vec3()), new Vec3());
      expect(lhs.equals(rhs, 1e-12)).toBe(true);
    }
  });

  it('dönüş vektörü üstel haritası eksen-açı ile aynıdır; küçük açıda süreklidir', () => {
    const axis = new Vec3(1, -2, 0.5);
    axis.normalize();
    for (const angle of [2.5, 0.3, 1e-3, 1e-5, 1e-8, 0]) {
      const a = new Quat().setFromAxisAngle(axis, angle);
      const b = new Quat().setFromRotationVector(axis.x * angle, axis.y * angle, axis.z * angle);
      expect(Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + Math.abs(a.z - b.z) + Math.abs(a.w - b.w)).toBeLessThan(1e-15 + 1e-14 * angle);
      expect(b.length()).toBeCloseTo(1, 14);
    }
  });

  it('angleTo küçük açılarda doğru (acos hassasiyet kaybı yok)', () => {
    const a = new Quat().setFromAxisAngle(new Vec3(0.6, 0.8, 0), 0.3);
    expect(a.angleTo(a.clone())).toBe(0);
    for (const d of [1e-3, 1e-7, 1e-10]) {
      const b = new Quat().setFromAxisAngle(new Vec3(0, 0, 1), d).multiply(a);
      expect(Math.abs(a.angleTo(b) - d) / d).toBeLessThan(1e-6);
    }
  });

  it('slerp uç noktaları, yarı açı ve kısa yol', () => {
    const z = new Vec3(0, 0, 1);
    const a = new Quat();
    const b = new Quat().setFromAxisAngle(z, 2);
    expect(new Quat().slerpQuats(a, b, 0).angleTo(a)).toBeLessThan(1e-7);
    expect(new Quat().slerpQuats(a, b, 1).angleTo(b)).toBeLessThan(1e-7);
    expect(new Quat().slerpQuats(a, b, 0.5).angleTo(a)).toBeCloseTo(1, 12);
    // −b aynı dönüş: slerp yine 1 radyanlık ara yönelimi vermeli (uzun yol değil).
    const negB = new Quat(-b.x, -b.y, -b.z, -b.w);
    expect(new Quat().slerpQuats(a, negB, 0.5).angleTo(a)).toBeCloseTo(1, 12);
  });
});

describe('Mat3', () => {
  it('ters · matris = birim', () => {
    const m = Mat3.fromRows([4, 1, 0.5], [1, 3, -0.2], [0.5, -0.2, 2]);
    const inv = m.clone();
    expect(inv.invert()).toBe(true);
    expect(inv.multiply(m).equals(new Mat3(), 1e-14)).toBe(true);
  });

  it('tekil matris ters çevrilmez ve değeri değişmez', () => {
    const m = Mat3.fromRows([1, 2, 3], [2, 4, 6], [0, 1, 1]);
    const copy = m.clone();
    expect(m.invert()).toBe(false);
    expect(m.equals(copy)).toBe(true);
  });

  it('setRotatedTensor = R·A·Rᵀ ve sonuç simetrik', () => {
    const r = rng(4);
    const A = Mat3.fromRows([3, 0.2, -0.1], [0.2, 2, 0.05], [-0.1, 0.05, 1.5]);
    for (let i = 0; i < 50; i++) {
      const R = new Mat3().setFromQuat(randomUnitQuat(r));
      const expected = R.clone().multiply(A).multiply(R.clone().transpose());
      const got = new Mat3().setRotatedTensor(R, A);
      expect(got.equals(expected, 1e-13)).toBe(true);
      expect(got.isSymmetric(0)).toBe(true);
    }
  });
});

describe('symmetricEigen', () => {
  it('döndürülmüş köşegen tensörün özdeğerlerini ve eksenlerini bulur', () => {
    const r = rng(5);
    for (let i = 0; i < 100; i++) {
      const R = new Mat3().setFromQuat(randomUnitQuat(r));
      const M = new Mat3().setRotatedTensor(R, Mat3.diagonal(3, 1, 2));
      const { values, vectors } = symmetricEigen(M);
      expect(values[0]).toBeCloseTo(1, 12);
      expect(values[1]).toBeCloseTo(2, 12);
      expect(values[2]).toBeCloseTo(3, 12);
      // Vᵀ V = E ve V·Λ·Vᵀ = M
      expect(vectors.clone().transpose().multiply(vectors).equals(new Mat3(), 1e-12)).toBe(true);
      const rebuilt = new Mat3().setRotatedTensor(vectors, Mat3.diagonal(values[0], values[1], values[2]));
      expect(rebuilt.equals(M, 1e-12)).toBe(true);
    }
  });

  it('eşit özdeğerli (simetrik cisim) durumda da çalışır', () => {
    const { values } = symmetricEigen(Mat3.diagonal(2, 2, 5));
    expect(values).toEqual([2, 2, 5]);
  });
});
