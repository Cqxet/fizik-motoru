/**
 * Garajın katalog ve temel araç bağlamı, tarayıcı deposu ve ayar
 * denetimlerinin (kaydırıcılar) tanımı. DOM'a dokunmaz; sayfalar ve
 * testler aynı işlevleri kullanır.
 */
import { toBar, toDeg, toMm } from '@ccs/units';
import { E46_M3_CATALOG, E46_M3_EU_SPECS, e46M3EuModel } from '@ccs/vehicle-data';
import type { BaseVehicle, BuildResult, SetupProfile } from '@ccs/tuning-system';
import { makeContext, newGarage, type GarageContext, type GarageState } from './garage.ts';
import { parseGarage, serializeGarage } from './persistence.ts';
import type { WheelSpec } from './visual-state.ts';

export const GARAGE_STORAGE_KEY = 'ccs.garage.v1';

let cached: GarageContext | null = null;

/** E46 M3 temel aracı ve kataloğuyla garaj bağlamı (model bir kez kurulur). */
export function defaultGarageContext(): GarageContext {
  if (cached) return cached;
  const m = e46M3EuModel();
  const base: BaseVehicle = { id: m.id, params: m.params, massElements: m.massElements, slots: m.slots, adjustability: m.adjustability };
  cached = makeContext(E46_M3_CATALOG, [base]);
  return cached;
}

/** `localStorage` benzeri asgari arayüz (testte bellek içi taklit kullanılır). */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface LoadedGarage {
  readonly state: GarageState;
  readonly warnings: readonly string[];
  /** Kayıt okunamadıysa nedeni; o durumda yeni garaj döner ve eski kayıt SİLİNMEZ. */
  readonly error: string | null;
}

export function loadGarage(store: KeyValueStore, ctx: GarageContext): LoadedGarage {
  const text = store.getItem(GARAGE_STORAGE_KEY);
  if (text === null) return { state: newGarage(ctx), warnings: [], error: null };
  try {
    const r = parseGarage(text, ctx);
    return { state: r.value, warnings: r.warnings, error: null };
  } catch (e) {
    return { state: newGarage(ctx), warnings: [], error: (e as Error).message };
  }
}

export function saveGarage(store: KeyValueStore, state: GarageState): void {
  store.setItem(GARAGE_STORAGE_KEY, serializeGarage(state));
}

// ------------------------------------------------------- ayar denetimleri

export interface SetupControl {
  /** ör. "front.camber" */
  readonly path: string;
  readonly axle: 'front' | 'rear';
  readonly key: keyof SetupProfile['front'];
  readonly label: string;
  /** Kaydırıcı tamsayı konumları: 0 … steps. */
  readonly steps: number;
  /** Konum → SI değer. */
  readonly valueAt: (i: number) => number;
  /** SI değer → en yakın konum. */
  readonly indexOf: (v: number) => number;
  /** SI değer → gösterim metni (birimiyle). */
  readonly format: (v: number) => string;
}

const AXLE_LABEL = { front: 'Ön', rear: 'Arka' } as const;

/** Kurulumun ayar olanaklarından kaydırıcı tanımları (yalnızca ayarlanabilenler). */
export function setupControls(build: BuildResult): SetupControl[] {
  const out: SetupControl[] = [];
  const adj = build.adjustability;
  const ranged = (axle: 'front' | 'rear', key: SetupControl['key'], label: string, r: { min: { value: number }; max: { value: number }; step: { value: number } }, format: (v: number) => string): void => {
    const steps = Math.round((r.max.value - r.min.value) / r.step.value);
    out.push({
      path: `${axle}.${key}`, axle, key, label: `${AXLE_LABEL[axle]} ${label}`, steps,
      valueAt: (i) => r.min.value + Math.min(steps, Math.max(0, Math.round(i))) * r.step.value,
      indexOf: (v) => Math.min(steps, Math.max(0, Math.round((v - r.min.value) / r.step.value))),
      format,
    });
  };
  for (const axle of ['front', 'rear'] as const) {
    const a = adj[axle];
    if (a.rideHeight) ranged(axle, 'rideHeight', 'sürüş yüksekliği', a.rideHeight, (v) => `${toMm(v).toFixed(0)} mm`);
    if (a.camber) ranged(axle, 'camber', 'kamber', a.camber, (v) => `${toDeg(v).toFixed(2)}°`);
    if (a.toe) ranged(axle, 'toe', 'toe (+ içe)', a.toe, (v) => `${toDeg(v).toFixed(2)}°`);
    if (a.damper) {
      const n = a.damper.clicks.value, nom = a.damper.nominalClick.value;
      out.push({
        path: `${axle}.damperClick`, axle, key: 'damperClick', label: `${AXLE_LABEL[axle]} amortisör (${a.damper.adjusts === 'rebound' ? 'açılma' : 'sıkışma + açılma'})`,
        steps: n - 1, valueAt: (i) => Math.round(i), indexOf: (v) => Math.round(v),
        format: (v) => `${v + 1}/${n}${v === nom ? ' (nominal)' : ''}`,
      });
    }
    if (a.antiRollBarRates) {
      const r = a.antiRollBarRates.value;
      out.push({
        path: `${axle}.antiRollBarIndex`, axle, key: 'antiRollBarIndex', label: `${AXLE_LABEL[axle]} viraj demiri deliği`,
        steps: r.length - 1, valueAt: (i) => Math.round(i), indexOf: (v) => Math.round(v),
        format: (v) => `${v + 1}/${r.length} (${(r[v]! / 1000).toFixed(0)} kN/m)`,
      });
    }
    if (adj.tirePressure) ranged(axle, 'tirePressure', 'lastik basıncı', adj.tirePressure, (v) => `${toBar(v).toFixed(2)} bar`);
  }
  return out;
}

// ------------------------------------------------------- 3B görünüm

/** E46 M3 seri jant ve lastik ölçüleri (BMW verisi, specs.ts): 3B görünümün lastik genişliği ve jant çapı. */
export function defaultWheelSpec(): WheelSpec {
  const w = E46_M3_EU_SPECS.wheels;
  return { tireSize: { front: w.tireFront.value, rear: w.tireRear.value }, rimDiameter: w.rimDiameter.value };
}
