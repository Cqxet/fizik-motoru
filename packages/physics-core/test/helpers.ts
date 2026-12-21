import { Quat } from '../src/math/quat.ts';
import { Vec3 } from '../src/math/vec3.ts';

/** Tekrarlanabilir sözde rastgele sayı üreteci (mulberry32). Testler deterministik olmalı. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function randomUnitQuat(r: () => number): Quat {
  // Shoemake yöntemi: SO(3) üzerinde düzgün dağılım.
  const u1 = r(), u2 = r() * 2 * Math.PI, u3 = r() * 2 * Math.PI;
  const s1 = Math.sqrt(1 - u1), s2 = Math.sqrt(u1);
  return new Quat(s1 * Math.sin(u2), s1 * Math.cos(u2), s2 * Math.sin(u3), s2 * Math.cos(u3));
}

export function randomVec(r: () => number, scale = 1): Vec3 {
  return new Vec3((r() * 2 - 1) * scale, (r() * 2 - 1) * scale, (r() * 2 - 1) * scale);
}
