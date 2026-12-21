/**
 * Aşama 9 ölçümü: node-beam deformasyon katmanının bir 240 Hz adımı
 * (alt adımlar dahil). R5: maliyetin rijit araç adımına eklenip
 * eklenemeyeceğini görmek için. Kafes boyutları ~180 ve ~1000 düğüm (2000 düğüm ≈ 0.5 s/adım ölçüldü; çalıştırma süresi için listeden çıkarıldı).
 */
import { Vec3, boxLattice } from '@ccs/physics-core';
import type { BenchCase } from '../src/harness.ts';

function lattice(name: string, nx: number, ny: number, nz: number): BenchCase {
  const mat = { stiffness: 8e5, damping: 100, yieldStrain: 0.01, breakStrain: 0.3 };
  const make = () => {
    const b = boxLattice(nx, ny, nz, new Vec3(0.25, 0.25, 0.2), new Vec3(-0.25 * (nx - 1), -0.5, 0.3), 300, mat);
    b.addContact({ point: new Vec3(0, 0, 0), normal: new Vec3(0, 0, 1), stiffness: 2e6, damping: 1000, friction: 0.8 });
    b.setVelocity(new Vec3(5, 0, 0));
    return b;
  };
  let b = make(), n = 0;
  return {
    name: `${name} (${b.n} düğüm, ${b.beamI.length} kiriş, ${Math.ceil((1 / 240) / b.stableStep)} alt adım)`,
    fn: () => {
      if (++n % 480 === 0) b = make();
      b.step(1 / 240);
    },
  };
}

export function nodeBeamCases(): BenchCase[] {
  return [lattice('Kafes küçük', 9, 5, 4), lattice('Kafes orta', 20, 10, 5)];
}
