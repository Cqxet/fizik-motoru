/**
 * Aşama 1 ölçümü: rijit cisim adımının maliyeti.
 *
 * Bir araç = 1 rijit gövde. Ölçülen senaryolar:
 *  - tek cismin entegrasyonu (euler ve midpoint),
 *  - 4 temas noktasına kuvvet uygulanıp entegre edilmesi (ileride süspansiyon
 *    kuvvetlerinin uygulanacağı yol),
 *  - World.step (yerçekimi, kuvvet üreticisi, entegrasyon, NaN denetimi,
 *    önceki durumun kaydı).
 * 240 Hz bütçesi: 4.167 ms.
 */
import { Mat3, RigidBody, Vec3, World } from '@ccs/physics-core';
import type { BenchCase } from '../src/harness.ts';

// Gerçek araca yakın büyüklük mertebesi; bir aracın verisi değildir.
function carLikeBody(): RigidBody {
  const b = new RigidBody('car', {
    mass: 1500,
    centerOfMass: new Vec3(1.3, 0, 0.5),
    inertia: Mat3.fromRows([550, 0, -40], [0, 2300, 0], [-40, 0, 2500]),
  });
  b.setAngularVelocity(new Vec3(0.05, 0.02, 0.4));
  b.linearVelocity.set(30, 0, 0);
  return b;
}

const wheelPoints = [new Vec3(2.7, 0.75, 0.3), new Vec3(2.7, -0.75, 0.3), new Vec3(0, 0.76, 0.3), new Vec3(0, -0.76, 0.3)];

function integrateCase(name: string, method: 'euler' | 'midpoint'): BenchCase {
  const b = carLikeBody();
  return {
    name,
    fn: () => {
      b.clearForces();
      b.integrate(1 / 240, method);
    },
  };
}

function fourForcesCase(): BenchCase {
  const b = carLikeBody();
  const pW = new Vec3();
  const f = new Vec3(10, 50, 3700);
  return {
    name: '4 temas kuvveti + midpoint adım',
    fn: () => {
      b.clearForces();
      for (const p of wheelPoints) {
        b.referencePointToWorld(p, pW);
        b.applyForceAtPoint(f, pW);
      }
      b.integrate(1 / 240, 'midpoint');
    },
  };
}

function worldCase(): BenchCase {
  const w = new World();
  const b = w.addBody(carLikeBody());
  const pW = new Vec3();
  const f = new Vec3(10, 50, 3700);
  w.addForceGenerator(() => {
    for (const p of wheelPoints) {
      b.referencePointToWorld(p, pW);
      b.applyForceAtPoint(f, pW);
    }
  });
  return { name: 'World.step (1 cisim, 4 kuvvet, denetim dahil)', fn: () => w.step() };
}

export function rigidBodyCases(): readonly BenchCase[] {
  return [
    integrateCase('entegrasyon (euler)', 'euler'),
    integrateCase('entegrasyon (midpoint)', 'midpoint'),
    fourForcesCase(),
    worldCase(),
  ];
}
