/**
 * Node-beam deformasyon katmanı (Aşama 9). Beklenen değerler kapalı
 * biçimde: iki kütle–yay salınımı ω = √(k/μ), momentum korunumu, rijit
 * hareket altında kiriş uzunluklarının değişmemesi, ideal plastik kalıcı
 * uzama, enerji dengesi.
 */
import { describe, expect, it } from 'vitest';
import { NodeBeamBody, Vec3, boxLattice, type BeamMaterial } from '../src/index.ts';

const ELASTIC: BeamMaterial = { stiffness: 1e4, damping: 0, yieldStrain: Infinity, breakStrain: Infinity };

function totalEnergy(b: NodeBeamBody): number {
  const s = b.stats;
  return s.kinetic + s.elastic + s.gravityPotential + s.dampingLoss + s.plasticWork + s.fractureLoss + s.contactLoss;
}

describe('node-beam: temel', () => {
  it('iki kütle–yay: salınım periyodu 2π/√(k/μ) (±%0.5), sönümsüz enerji korunur (±%0.5)', () => {
    const b = new NodeBeamBody([new Vec3(0, 0, 0), new Vec3(1, 0, 0)], [2, 3]);
    b.gravity.set(0, 0, 0);
    b.setBeams([[0, 1]], ELASTIC);
    b.x[3] = 1.05; // 5 cm ön germe
    b.updateEnergies();
    const E0 = totalEnergy(b);
    const mu = (2 * 3) / 5, w = Math.sqrt(1e4 / mu), T = (2 * Math.PI) / w;
    const dt = 1e-4;
    let prev = b.length(0, 1), t = 0;
    const crossings: number[] = [];
    let prevSign = Math.sign(prev - 1);
    for (let i = 0; i < Math.round((3 * T) / dt); i++) {
      b.step(dt); t += dt;
      const s = Math.sign(b.length(0, 1) - 1);
      if (s !== prevSign && s > 0) crossings.push(t);
      prevSign = s;
      expect(Math.abs(totalEnergy(b) / E0 - 1)).toBeLessThan(0.005);
    }
    expect(crossings.length).toBeGreaterThanOrEqual(2);
    expect(Math.abs((crossings[1]! - crossings[0]!) / T - 1)).toBeLessThan(0.005);
  });

  it('serbest uçuşta iç kuvvetler momentumu değiştirmez; rijit öteleme + dönmede kirişler uzamaz', () => {
    const b = boxLattice(4, 3, 3, new Vec3(0.2, 0.2, 0.2), new Vec3(0, 0, 0), 30, { ...ELASTIC, stiffness: 5e4, damping: 5 });
    b.gravity.set(0, 0, 0);
    // Rijit hareket: v = v0 + ω × r (küçük ω, kısa süre: dönme yayları hafif zorlar)
    const w = new Vec3(0, 0, 0.5), v0 = new Vec3(3, -1, 0.5);
    for (let i = 0; i < b.n; i++) {
      const r = new Vec3(b.x[3 * i]! - 0.3, b.x[3 * i + 1]! - 0.2, b.x[3 * i + 2]! - 0.2);
      const v = new Vec3().crossVectors(w, r).add(v0);
      b.v[3 * i] = v.x; b.v[3 * i + 1] = v.y; b.v[3 * i + 2] = v.z;
    }
    const p0 = b.momentum();
    for (let i = 0; i < 2000; i++) b.step(1e-3);
    const p1 = b.momentum();
    expect(p1.distanceTo(p0)).toBeLessThan(1e-9 * Math.max(1, p0.length()));
    let maxStrain = 0;
    for (let k = 0; k < b.beamI.length; k++) maxStrain = Math.max(maxStrain, Math.abs(b.length(b.beamI[k]!, b.beamJ[k]!) / b.restLength[k]! - 1));
    expect(maxStrain).toBeLessThan(0.002); // merkezcil etki ω²r/(k/m) mertebesinde
    expect(b.maxPermanentSet()).toBe(0);
  });

  it('ideal plastik: akma sınırını aşan uzama kalıcıdır; bırakınca kalıcı uzama ≈ çekme − akma payı', () => {
    const b = new NodeBeamBody([new Vec3(0, 0, 0), new Vec3(1, 0, 0)], [1, 1]);
    b.gravity.set(0, 0, 0);
    b.setBeams([[0, 1]], { stiffness: 1e4, damping: 50, yieldStrain: 0.01, breakStrain: 0.5 });
    b.fixed[0] = 1;
    // 1 → 1.10 m yavaşça çek (konum zorlamalı), sonra bırak ve sönümle durmasını bekle.
    for (let i = 0; i <= 1000; i++) { b.x[3] = 1 + 0.1 * (i / 1000); b.v[3] = 0; b.step(1e-3); }
    b.x[3] = 1.1; b.v.fill(0);
    for (let i = 0; i < 20000; i++) b.step(1e-3);
    const L0 = b.restLength[0]!;
    expect(L0).toBeCloseTo(1.1 / 1.01, 3);
    expect(b.length(0, 1)).toBeCloseTo(L0, 3); // yay serbest
    expect(b.stats.plasticWork).toBeGreaterThan(0);
  });

  it('kırılma gerinimi aşılınca kiriş kalıcı olarak devreden çıkar', () => {
    const b = new NodeBeamBody([new Vec3(0, 0, 0), new Vec3(1, 0, 0)], [1, 1]);
    b.gravity.set(0, 0, 0);
    b.setBeams([[0, 1]], { stiffness: 1e4, damping: 0, yieldStrain: 0.05, breakStrain: 0.2 });
    b.v[3] = 50; // hızla ayrılır
    for (let i = 0; i < 2000; i++) b.step(1e-4);
    expect(b.broken[0]).toBe(1);
    expect(b.stats.brokenBeams).toBe(1);
  });
});

describe('node-beam: duvara çarpma', () => {
  /** 2.0 × 1.0 × 0.6 m, 9×5×4 düğüm, 300 kg kafes; 15 m/s'de rijit duvara. */
  function crash(): NodeBeamBody {
    const b = boxLattice(9, 5, 4, new Vec3(0.25, 0.25, 0.2), new Vec3(-2, -0.5, 0), 300, { stiffness: 8e5, damping: 100, yieldStrain: 0.01, breakStrain: 0.3 });
    b.gravity.set(0, 0, 0);
    b.addContact({ point: new Vec3(0.02, 0, 0), normal: new Vec3(-1, 0, 0), stiffness: 2e6, damping: 1000, friction: 0.3 });
    b.setVelocity(new Vec3(15, 0, 0));
    b.updateEnergies();
    return b;
  }

  it('enerji dengesi: ilk kinetik = kinetik + elastik + sönüm + plastik + kırılma + temas; hata alt adımla birinci dereceden küçülür', () => {
    const worst = (safety: number): number => {
      const b = crash();
      b.safety = safety;
      b.updateStableStep();
      const E0 = totalEnergy(b);
      let w = 0;
      for (let i = 0; i < 300; i++) { b.step(1e-3); w = Math.max(w, Math.abs(totalEnergy(b) / E0 - 1)); }
      return w;
    };
    const e03 = worst(0.3), e01 = worst(0.1);
    expect(e03).toBeLessThan(0.04); // varsayılan güvenlik katsayısı
    expect(e01).toBeLessThan(0.015);
    expect(e01 / e03).toBeLessThan(0.45); // ≈ 1/3: birinci derece
  });

  it('çarpma kalıcı ezilme bırakır, enerjinin çoğu plastik işe gider, geri sekme hızı çarpma hızından çok küçük', () => {
    const b = crash();
    const lengthX = () => { let mn = Infinity, mx = -Infinity; for (let i = 0; i < b.n; i++) { mn = Math.min(mn, b.x[3 * i]!); mx = Math.max(mx, b.x[3 * i]!); } return mx - mn; };
    for (let i = 0; i < 300; i++) b.step(1e-3);
    expect(2 - lengthX()).toBeGreaterThan(0.05); // boyca ezilme
    expect(b.maxPermanentSet()).toBeGreaterThan(0.02);
    expect(b.stats.plasticWork).toBeGreaterThan(0.5 * 0.5 * 300 * 15 ** 2);
    const vx = b.momentum().x / 300;
    expect(vx).toBeLessThan(0);
    expect(-vx).toBeLessThan(0.3 * 15);
    expect(b.x.every((v) => Number.isFinite(v))).toBe(true);
  });
});
