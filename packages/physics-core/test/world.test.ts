import { describe, expect, it } from 'vitest';
import { Mat3, PhysicsInvariantError, Quat, RigidBody, STANDARD_GRAVITY, Vec3, World } from '../src/index.ts';

function makeWorld(): { world: World; body: RigidBody } {
  const world = new World();
  const body = world.addBody(
    new RigidBody('box', { mass: 10, centerOfMass: new Vec3(0.2, 0, 0.1), inertia: Mat3.diagonal(1, 2, 3) }),
  );
  body.setAngularVelocity(new Vec3(0.3, 2, 0.1));
  body.linearVelocity.set(1, 0, 5);
  return { world, body };
}

function state(b: RigidBody): Float64Array {
  const s = new Float64Array(13);
  b.writeState(s);
  return s;
}

describe('World', () => {
  it('varsayılanlar: 240 Hz, yerçekimi (0, 0, −g₀), midpoint', () => {
    const w = new World();
    expect(w.dt).toBe(1 / 240);
    expect(w.gravity.equals(new Vec3(0, 0, -STANDARD_GRAVITY))).toBe(true);
    expect(w.rotationIntegrator).toBe('midpoint');
  });

  it('serbest düşme: v_z = v0 − g·t (kesin), kütleden bağımsız', () => {
    const { world, body } = makeWorld();
    for (let i = 0; i < 480; i++) world.step();
    expect(world.time).toBe(2);
    expect(body.linearVelocity.z).toBeCloseTo(5 - STANDARD_GRAVITY * 2, 11);
    expect(body.linearVelocity.x).toBe(1);
  });

  it('fizik sonucu görsel kare hızından bağımsız: 30 FPS ve düzensiz FPS bit düzeyinde aynı', () => {
    const a = makeWorld(), b = makeWorld();
    for (let i = 0; i < 60; i++) a.world.advance(1 / 30);
    // Düzensiz kareler, toplam 2 s.
    const frames = [0.016, 0.007, 0.033, 0.002, 0.05, 0.0169, 0.008, 0.021];
    let t = 0, k = 0;
    while (t < 2 - 1e-12) {
      const f = Math.min(frames[k++ % frames.length]!, 2 - t);
      b.world.advance(f);
      t += f;
    }
    expect(a.world.stepCount).toBe(480);
    expect(b.world.stepCount).toBe(480);
    expect(state(b.body)).toEqual(state(a.body));
  });

  it("'throw' politikası: NaN kuvvet PhysicsInvariantError fırlatır ve cismin adını taşır", () => {
    const { world } = makeWorld();
    world.addForceGenerator((w) => {
      if (w.stepCount === 10) w.getBodies()[0]!.applyCentralForce(new Vec3(Number.NaN, 0, 0));
    });
    for (let i = 0; i < 10; i++) world.step();
    expect(() => world.step()).toThrow(PhysicsInvariantError);
    expect(() => world.step()).toThrow(/box\./);
  });

  it("'halt' politikası: son geçerli duruma döner, durur ve hatayı saklar", () => {
    const world = new World({ invariantPolicy: 'halt' });
    const body = world.addBody(new RigidBody('box', { mass: 10, centerOfMass: new Vec3(), inertia: Mat3.diagonal(1, 2, 3) }));
    world.addForceGenerator((w) => {
      if (w.stepCount === 10) body.applyCentralForce(new Vec3(0, Number.POSITIVE_INFINITY, 0));
    });
    for (let i = 0; i < 10; i++) world.step();
    const good = state(body);
    expect(world.step()).toBe(false);
    expect(world.halted).toBe(true);
    expect(world.lastError?.quantity).toMatch(/^box\./);
    expect(state(body)).toEqual(good);
    expect(world.step()).toBe(false);
    expect(world.stepCount).toBe(10);
  });

  it('render interpolasyonu: alpha=0 önceki poz, alpha→1 şimdiki poz (referans orijini)', () => {
    const { world, body } = makeWorld();
    world.step();
    const before = body.referencePointToWorld(new Vec3(), new Vec3());
    const qBefore = body.orientation.clone();
    world.step();
    const after = body.referencePointToWorld(new Vec3(), new Vec3());
    const pos = new Vec3(), q = new Quat();
    world.interpolatedReferencePose(body, 0, pos, q);
    expect(pos.equals(before, 1e-12)).toBe(true);
    expect(q.angleTo(qBefore)).toBeLessThan(1e-12);
    world.interpolatedReferencePose(body, 1, pos, q);
    expect(pos.equals(after, 1e-12)).toBe(true);
    expect(q.angleTo(body.orientation)).toBeLessThan(1e-12);
  });
});
