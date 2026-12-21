/**
 * Rijit cisim dinamiği testleri.
 *
 * Beklenen değerler analitik çözümden veya kullanılan ayrık entegratörün
 * kesin ayrık çözümünden gelir. Toleranslar yalnızca kayan nokta yuvarlaması
 * içindir; aksi belirtilmedikçe "yaklaşık doğru" kabul edilmez.
 */
import { describe, expect, it } from 'vitest';
import {
  Mat3,
  Quat,
  RigidBody,
  Vec3,
  type MassProperties,
  type RotationIntegrator,
} from '../src/index.ts';

function props(mass: number, inertia: Mat3, com = new Vec3()): MassProperties {
  return { mass, centerOfMass: com, inertia };
}

function freeBody(I = Mat3.diagonal(1, 2, 3), mass = 1): RigidBody {
  return new RigidBody('test', props(mass, I));
}

describe('doğrusal hareket (Newton 2. yasa)', () => {
  it('sabit kuvvet: v = (F/m)t kesin; x yarı-örtük Euler ayrık çözümüyle birebir', () => {
    const m = 1500, F = new Vec3(4500, 0, 0), a = 3, dt = 1 / 240, n = 2400;
    const b = freeBody(Mat3.diagonal(400, 2000, 2200), m);
    for (let i = 0; i < n; i++) {
      b.clearForces();
      b.applyCentralForce(F);
      b.integrate(dt);
    }
    const t = n * dt;
    expect(b.linearVelocity.x).toBeCloseTo(a * t, 10);
    // x_n = a·dt²·n(n+1)/2 = ½at² + ½a·dt·t  (yöntemin bilinen O(dt) kayması)
    expect(b.position.x).toBeCloseTo(0.5 * a * t * t + 0.5 * a * dt * t, 9);
    // Sapma, dt küçüldükçe sıfıra gider: ½a·dt·t = 0.0625 m (10 s, 240 Hz)
    expect(b.position.x - 0.5 * a * t * t).toBeCloseTo(0.0625, 9);
  });

  it('kütle merkezinden geçen kuvvet dönme üretmez', () => {
    const b = freeBody();
    b.applyForceAtPoint(new Vec3(0, 100, 50), b.position.clone());
    expect(b.torque.length()).toBe(0);
  });

  it('kütle merkezi dışındaki kuvvet τ = r × F momenti üretir', () => {
    const b = freeBody();
    b.applyForceAtPoint(new Vec3(0, 10, 0), new Vec3(1, 0, 0));
    expect(b.force.equals(new Vec3(0, 10, 0))).toBe(true);
    expect(b.torque.equals(new Vec3(0, 0, 10))).toBe(true);
  });
});

describe('açısal hareket', () => {
  it('asal eksende sabit moment: ω = (τ/I)t, açı ayrık çözümle birebir', () => {
    const dt = 1 / 240, n = 240, Izz = 4, tau = 8;
    const b = freeBody(Mat3.diagonal(2, 3, Izz));
    for (let i = 0; i < n; i++) {
      b.clearForces();
      b.applyTorque(new Vec3(0, 0, tau));
      b.integrate(dt);
    }
    const t = n * dt;
    expect(b.angularVelocity.z).toBeCloseTo((tau / Izz) * t, 12);
    expect(Math.abs(b.angularVelocity.x) + Math.abs(b.angularVelocity.y)).toBeLessThan(1e-14);
    // θ_n = α·dt²·n(n+1)/2,  α = τ/I = 2 rad/s²
    const theta = 2 * Math.atan2(b.orientation.z, b.orientation.w);
    expect(theta).toBeCloseTo(2 * (dt * dt * n * (n + 1)) / 2, 11);
  });

  it('cisme bağlı noktanın hızı v + ω × r', () => {
    const b = freeBody();
    b.setAngularVelocity(new Vec3(0, 0, 2));
    b.linearVelocity.set(1, 0, 0);
    const v = b.pointVelocity(new Vec3(1, 0, 0), new Vec3());
    expect(v.equals(new Vec3(1, 2, 0), 1e-14)).toBe(true);
  });

  it('setAngularVelocity ile ayarlanan ω, L üzerinden aynen geri okunur (döndürülmüş cisimde)', () => {
    const b = freeBody(Mat3.fromRows([3, 0.2, 0.1], [0.2, 2, -0.1], [0.1, -0.1, 2.5]));
    b.orientation.setFromAxisAngle(new Vec3(0.6, 0, 0.8), 1.1);
    b.updateDerived();
    b.setAngularVelocity(new Vec3(0.3, -1.2, 2.0));
    expect(b.angularVelocity.equals(new Vec3(0.3, -1.2, 2.0), 1e-13)).toBe(true);
  });
});

/** Kuvvetsiz, asimetrik cismi T saniye boyunca entegre eder. */
function tumble(method: RotationIntegrator, dt: number, T: number, omega0 = new Vec3(0.3, 2.0, 0.1)): RigidBody {
  const b = freeBody(Mat3.diagonal(1, 2, 3));
  b.setAngularVelocity(omega0);
  const n = Math.round(T / dt);
  for (let i = 0; i < n; i++) b.integrate(dt, method);
  return b;
}

describe('korunum yasaları (kuvvetsiz asimetrik cisim)', () => {
  it('açısal momentum L tam olarak korunur (kuvvet yokken dL/dt = 0)', () => {
    const b0 = freeBody(Mat3.diagonal(1, 2, 3));
    b0.setAngularVelocity(new Vec3(0.3, 2.0, 0.1));
    const L0 = b0.angularMomentum.clone();
    const b = tumble('midpoint', 1 / 240, 20);
    expect(b.angularMomentum.equals(L0, 0)).toBe(true);
  });

  it('dönme enerjisi: midpoint ile 20 s sonunda bağıl sapma < 1e-5; euler bundan en az 100 kat kötü', () => {
    // Not: İlk beklenti "euler < 1e-2" idi; ölçülen değer ~4.1e-2 çıktı.
    // Bu, 1. derece yönteminin bu senaryoda yetersiz olduğunu gösterir ve
    // varsayılanın 'midpoint' olmasının gerekçesidir (docs/physics/rigid-body.md).
    const ref = freeBody(Mat3.diagonal(1, 2, 3));
    ref.setAngularVelocity(new Vec3(0.3, 2.0, 0.1));
    const E0 = ref.rotationalKineticEnergy();
    const mid = Math.abs(tumble('midpoint', 1 / 240, 20).rotationalKineticEnergy() / E0 - 1);
    const eul = Math.abs(tumble('euler', 1 / 240, 20).rotationalKineticEnergy() / E0 - 1);
    expect(mid).toBeLessThan(1e-5);
    expect(eul).toBeGreaterThan(100 * mid);
  });

  it('quaternion normu 100 000 adım sonra 1e-12 içinde', () => {
    const b = tumble('midpoint', 1 / 240, 100_000 / 240, new Vec3(5, -3, 7));
    expect(Math.abs(b.orientation.length() - 1)).toBeLessThan(1e-12);
  });
});

describe('Dzhanibekov etkisi (ara eksen kararsızlığı)', () => {
  // I₁ < I₂ < I₃. En küçük ve en büyük eksen etrafında dönüş kararlıdır;
  // ara eksen etrafında küçük bir bozulma büyür ve cisim periyodik olarak
  // takla atar. Bu, jiroskopik terimin doğru modellendiğinin güçlü bir testidir.
  function minAlignment(axis: 0 | 1 | 2, T = 30): number {
    const b = freeBody(Mat3.diagonal(1, 2, 3));
    const w = [0.01, 0.01, 0.01];
    w[axis] = 4;
    b.setAngularVelocity(new Vec3(w[0], w[1], w[2]));
    const e = new Vec3(), worldAxis = new Vec3();
    e.setZero();
    if (axis === 0) e.x = 1; else if (axis === 1) e.y = 1; else e.z = 1;
    let min = 1;
    const dt = 1 / 240;
    for (let i = 0; i < T / dt; i++) {
      b.integrate(dt);
      b.vectorToWorld(e, worldAxis);
      min = Math.min(min, worldAxis.dot(e));
    }
    return min;
  }

  it('en küçük eksen (x) etrafında dönüş kararlı: eksen sapmaz', () => {
    expect(minAlignment(0)).toBeGreaterThan(0.999);
  });

  it('en büyük eksen (z) etrafında dönüş kararlı: eksen sapmaz', () => {
    expect(minAlignment(2)).toBeGreaterThan(0.999);
  });

  it('ara eksen (y) etrafında dönüş kararsız: cisim takla atar (eksen ters döner)', () => {
    expect(minAlignment(1)).toBeLessThan(-0.99);
  });
});

describe('yakınsama ve zaman adımından bağımsızlık', () => {
  // Referans: çok küçük adımla midpoint çözümü. Hata = yönelimler arası açı.
  const T = 2;
  const ref = tumble('midpoint', 1 / 15360, T);
  const err = (method: RotationIntegrator, hz: number): number =>
    tumble(method, 1 / hz, T).orientation.angleTo(ref.orientation);

  it('euler yönelimi 1. derece yakınsar (adım yarıya inince hata ~yarıya iner)', () => {
    const r = err('euler', 240) / err('euler', 480);
    expect(r).toBeGreaterThan(1.8);
    expect(r).toBeLessThan(2.2);
  });

  it('midpoint yönelimi 2. derece yakınsar (adım yarıya inince hata ~dörtte birine iner)', () => {
    const r = err('midpoint', 240) / err('midpoint', 480);
    expect(r).toBeGreaterThan(3.6);
    expect(r).toBeLessThan(4.4);
  });

  it('240, 480 ve 960 Hz sonuçları 2 s sonunda 1e-4 rad içinde uyuşur', () => {
    expect(err('midpoint', 240)).toBeLessThan(1e-4);
    expect(err('midpoint', 480)).toBeLessThan(1e-4);
    expect(err('midpoint', 960)).toBeLessThan(1e-4);
  });
});

describe('çerçeveler ve kütle değişimi', () => {
  it('referans noktası ↔ dünya dönüşümü tersinir', () => {
    const b = new RigidBody('car', props(1200, Mat3.diagonal(500, 2000, 2200), new Vec3(1.2, 0, 0.5)));
    b.position.set(10, -3, 0.5);
    b.orientation.setFromAxisAngle(new Vec3(0, 0, 1), 0.7);
    b.updateDerived();
    const p = new Vec3(2.5, 0.75, 0.3);
    const back = b.worldPointToReference(b.referencePointToWorld(p, new Vec3()), new Vec3());
    expect(back.equals(p, 1e-13)).toBe(true);
    // Kütle merkezi referans noktası, dünyada tam cismin konumudur.
    expect(b.referencePointToWorld(new Vec3(1.2, 0, 0.5), new Vec3()).equals(b.position, 1e-14)).toBe(true);
  });

  it('kütle özelliği değişince cisim kinematik olarak yerinde kalır (garajda parça değişimi)', () => {
    const b = new RigidBody('car', props(1200, Mat3.diagonal(500, 2000, 2200), new Vec3(1.2, 0, 0.5)));
    b.orientation.setFromAxisAngle(new Vec3(0, 0, 1), 0.4);
    b.updateDerived();
    b.linearVelocity.set(3, 1, 0);
    b.setAngularVelocity(new Vec3(0.1, 0.05, 0.8));
    const probe = new Vec3(3.0, -0.7, 0.2);
    const pW = b.referencePointToWorld(probe, new Vec3());
    const vW = b.pointVelocity(pW, new Vec3());
    const omega = b.angularVelocity.clone();
    const q = b.orientation.clone();

    // Arkaya ve yukarıya 40 kg eklenmiş gibi: kütle merkezi kayar, tensör değişir.
    b.setMassProperties(props(1240, Mat3.diagonal(540, 2100, 2290), new Vec3(1.15, 0, 0.52)));

    expect(b.referencePointToWorld(probe, new Vec3()).equals(pW, 1e-12)).toBe(true);
    expect(b.pointVelocity(pW, new Vec3()).equals(vW, 1e-12)).toBe(true);
    expect(b.angularVelocity.equals(omega, 1e-13)).toBe(true);
    expect([b.orientation.x, b.orientation.y, b.orientation.z, b.orientation.w]).toEqual([q.x, q.y, q.z, q.w]);
  });

  it('geçersiz kütle veya atalet tensörü reddedilir', () => {
    expect(() => new RigidBody('x', props(0, Mat3.diagonal(1, 1, 1)))).toThrow(/mass/);
    expect(() => new RigidBody('x', props(1, Mat3.diagonal(1, 1, 3)))).toThrow(/üçgen/);
  });

  it('validate: NaN durum ve bozuk quaternion yakalanır', () => {
    const b = freeBody();
    b.linearVelocity.x = Number.NaN;
    expect(() => b.validate()).toThrow(/test\.linearVelocity\.x/);
    const c = freeBody();
    c.orientation.set(0, 0, 0, 2);
    expect(() => c.validate()).toThrow(/orientation\.norm/);
  });

  it('writeState / readState durumu birebir korur', () => {
    const b = tumble('midpoint', 1 / 240, 1);
    const s = new Float64Array(13);
    b.writeState(s);
    const c = freeBody(Mat3.diagonal(1, 2, 3));
    c.readState(s);
    expect([c.orientation.x, c.orientation.y, c.orientation.z, c.orientation.w]).toEqual([b.orientation.x, b.orientation.y, b.orientation.z, b.orientation.w]);
    expect(c.angularVelocity.equals(b.angularVelocity, 0)).toBe(true);
    expect(new Quat().copy(c.orientation).isFinite()).toBe(true);
  });
});
