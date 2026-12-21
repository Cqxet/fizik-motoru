/**
 * Aşama 10: araç modeli düzeneği (garaj ve sürüş sahnesi ortak). Gerçek GLB
 * Node'da ayrıştırılır; tekerleklerin eksen eşlemesi, yansıtma, dönüş ve
 * parça görünürlüğü three.js nesneleri üzerinde denetlenir (çizim yok).
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { CarRig, assetFromScene, type CarModelAsset } from '../src/scenes/car-rig.ts';
import { MODEL_URL_PATH } from '../src/garage/model-contract.ts';
import { defaultGarageContext, defaultWheelSpec } from '../src/garage/context.ts';
import { resolveBuild } from '../src/garage/garage.ts';
import { visualState } from '../src/garage/visual-state.ts';
import { emptySetup } from '@ccs/tuning-system';

async function asset(): Promise<CarModelAsset> {
  const buf = readFileSync(new URL(`../public/${MODEL_URL_PATH}`, import.meta.url));
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  const gltf = await new GLTFLoader().parseAsync(ab, '');
  return assetFromScene(gltf.scene);
}

const ctx = defaultGarageContext();
const baseId = [...ctx.bases.keys()][0]!;
function visualFor(parts: string[]) {
  const { params } = resolveBuild({ schemaVersion: 1, id: 't', name: 't', baseVehicleId: baseId, parts, setup: emptySetup() }, ctx);
  return visualState(params, parts.map((id) => ctx.catalog.get(id)!), defaultWheelSpec());
}

/** Bir köşedeki jantın dış yüz normali (dünya, three): birim modelde dış yüz yerel −z. */
function rimOutward(rig: CarRig, i: number): THREE.Vector3 {
  const tire = rig.tireObject(i);
  tire.updateWorldMatrix(true, false);
  const p0 = new THREE.Vector3(0, 0, 0).applyMatrix4(tire.matrixWorld);
  const p1 = new THREE.Vector3(0, 0, -1).applyMatrix4(tire.matrixWorld);
  return p1.sub(p0).normalize();
}

describe('araç modeli düzeneği', () => {
  it('modelden kurulur; parça düğümleri görünür duruma uyar', async () => {
    const rig = new CarRig(await asset());
    rig.applyVisual(visualFor([]));
    expect(rig.group.getObjectByName('rear-wing')!.visible).toBe(false);
    expect(rig.group.getObjectByName('seat-stock-right')!.visible).toBe(true);
    rig.applyVisual(visualFor(['rear-wing-gt', 'roll-cage-bolt-in', 'seat-bucket-driver', 'seat-passenger-removed']));
    expect(rig.group.getObjectByName('rear-wing')!.visible).toBe(true);
    expect(rig.group.getObjectByName('roll-cage')!.visible).toBe(true);
    expect(rig.group.getObjectByName('seat-bucket-left')!.visible).toBe(true);
    expect(rig.group.getObjectByName('seat-stock-left')!.visible).toBe(false);
    expect(rig.group.getObjectByName('seat-stock-right')!.visible).toBe(false);
    rig.dispose();
  });

  it('tekerleğin dış yüzü fizikten gelen eksene döner; sağ köşe yansıtılır', async () => {
    const rig = new CarRig(await asset());
    rig.applyVisual(visualFor([]));
    const camber = -0.04, toe = 0.01;
    // Sol: dış eksen (+y) kamberle üstü içe: z bileşeni +sin(−γ); toe-in: x bileşeni +.
    const left = { x: Math.sin(toe), y: Math.cos(camber) * Math.cos(toe), z: -Math.sin(camber) };
    const right = { x: Math.sin(toe), y: -Math.cos(camber) * Math.cos(toe), z: -Math.sin(camber) };
    rig.setWheel(0, { x: 2.7, y: 0.75, z: 0.32 }, left, 0);
    rig.setWheel(1, { x: 2.7, y: -0.75, z: 0.32 }, right, 0);
    const toThree = (v: { x: number; y: number; z: number }) => new THREE.Vector3(v.x, v.z, -v.y).normalize();
    expect(rimOutward(rig, 0).distanceTo(toThree(left))).toBeLessThan(1e-6);
    expect(rimOutward(rig, 1).distanceTo(toThree(right))).toBeLessThan(1e-6);
    rig.dispose();
  });

  it('dönüş ileri yuvarlanma yönünde: tekerleğin tepesi ileri (+x) gider', async () => {
    const rig = new CarRig(await asset());
    rig.applyVisual(visualFor([]));
    for (const i of [0, 1]) {
      const out = { x: 0, y: i === 0 ? 1 : -1, z: 0 };
      const top = (spin: number): THREE.Vector3 => {
        rig.setWheel(i, { x: 0, y: out.y * 0.75, z: 0.33 }, out, spin);
        const tire = rig.tireObject(i);
        tire.updateWorldMatrix(true, false);
        return new THREE.Vector3(0, 1, 0).applyMatrix4(tire.matrixWorld); // birim yarıçap noktası, tepede
      };
      expect(top(0.1).x).toBeGreaterThan(top(0).x);
    }
    rig.dispose();
  });
});
