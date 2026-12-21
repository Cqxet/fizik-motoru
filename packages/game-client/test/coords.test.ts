import { describe, expect, it } from 'vitest';
import { Quat, Vec3 } from '@ccs/physics-core';
import { physicsToThreePosition, physicsToThreeQuaternion } from '../src/rendering/coords.ts';

describe('fizik → Three.js koordinat eşlemesi', () => {
  it('eksenler: ileri(x)→x, sola(y)→−z, yukarı(z)→y', () => {
    expect(physicsToThreePosition({ x: 1, y: 0, z: 0 }, { x: 0, y: 0, z: 0 })).toEqual({ x: 1, y: 0, z: -0 });
    expect(physicsToThreePosition({ x: 0, y: 1, z: 0 }, { x: 0, y: 0, z: 0 })).toEqual({ x: 0, y: 0, z: -1 });
    expect(physicsToThreePosition({ x: 0, y: 0, z: 1 }, { x: 0, y: 0, z: 0 })).toEqual({ x: 0, y: 1, z: -0 });
  });

  it('quaternion eşlemesi konum eşlemesiyle tutarlı: map(q·v) = map(q)·map(v)', () => {
    const q = new Quat().setFromAxisAngle(new Vec3(0.48, -0.6, 0.64), 1.234);
    const v = new Vec3(0.3, -1.7, 2.2);
    const lhs = physicsToThreePosition(q.rotateVector(v, new Vec3()), new Vec3());
    const qT = physicsToThreeQuaternion(q, new Quat());
    const vT = physicsToThreePosition(v, new Vec3());
    const rhs = (qT as Quat).rotateVector(vT as Vec3, new Vec3());
    expect(Math.abs(lhs.x - rhs.x) + Math.abs(lhs.y - rhs.y) + Math.abs(lhs.z - rhs.z)).toBeLessThan(1e-14);
  });
});
