/**
 * Ayar profilleri (Aşama 8): kurulmuş araca, donanımın izin verdiği
 * sınırlar içinde ayar uygular.
 *
 * Ayar kütleyi değiştirmez; yalnızca şu parametreleri seçer:
 *  - Sürüş yüksekliği Δh (aks başına): yay ön yükü, o anki toplam kütleyle
 *      P = P_statik(m, CoG) + k_t·Δh,   k_t = k·MR²
 *    (build.ts'deki yay tablası kuralıyla aynı; Δh > 0 yükseltir).
 *  - Statik kamber ve toe (aks başına; iki tekerleğe aynı, işaret kuralı
 *    suspension.ts'deki gibi tekerleğe göre).
 *  - Amortisör tıkı: katsayılar damperScale ile ölçeklenir (yalnız açılma
 *    veya açılma + sıkışma; hız dizi değişmez).
 *  - Viraj demiri delik konumu.
 *  - Lastik basıncı (aks başına).
 * Tanımsız alanlar kurulumdaki değeri korur. Olanak dışı, aralık dışı veya
 * ızgaraya oturmayan değerler hata sayılır; sessizce kırpılmaz.
 */
import { staticPreloads, type CornerParams, type VehicleParams } from '@ccs/physics-core';
import { damperScale, type Adjustability, type Axle, type AxleAdjustability, type RangeSpec } from '@ccs/vehicle-data';
import type { BuildResult } from './build.ts';

export interface AxleSetup {
  /** Tasarım yüksekliğine göre statik fark, m. */
  readonly rideHeight?: number;
  /** Statik kamber, rad. */
  readonly camber?: number;
  /** Statik toe, rad (pozitif: toe-in). */
  readonly toe?: number;
  /** Amortisör tıkı (0 = en yumuşak). */
  readonly damperClick?: number;
  /** Viraj demiri delik konumu (0 = en yumuşak). */
  readonly antiRollBarIndex?: number;
  /** Lastik basıncı, Pa. */
  readonly tirePressure?: number;
}

export interface SetupProfile {
  readonly schemaVersion: 1;
  readonly name: string;
  readonly front: AxleSetup;
  readonly rear: AxleSetup;
}

export const SETUP_KEYS = ['rideHeight', 'camber', 'toe', 'damperClick', 'antiRollBarIndex', 'tirePressure'] as const;
export type SetupKey = (typeof SETUP_KEYS)[number];

export interface SetupIssue {
  /** ör. "front.camber" */
  readonly path: string;
  readonly message: string;
}

export class InvalidSetupError extends Error {
  readonly issues: readonly SetupIssue[];
  constructor(issues: readonly SetupIssue[]) {
    super(`Geçersiz ayar:\n${issues.map((i) => `- ${i.path}: ${i.message}`).join('\n')}`);
    this.name = 'InvalidSetupError';
    this.issues = issues;
  }
}

const AXLE_CORNERS: Record<Axle, readonly [number, number]> = { front: [0, 1], rear: [2, 3] };

export function emptySetup(name = 'Varsayılan'): SetupProfile {
  return { schemaVersion: 1, name, front: {}, rear: {} };
}

/** Aralık içindeki ızgara noktalarının sayısı. */
export function rangeSteps(r: RangeSpec): number {
  return Math.round((r.max.value - r.min.value) / r.step.value);
}

/** Değeri aralığa kırpar ve en yakın ızgara noktasına oturtur. */
export function snapToRange(r: RangeSpec, v: number): number {
  const k = Math.min(rangeSteps(r), Math.max(0, Math.round((v - r.min.value) / r.step.value)));
  return r.min.value + k * r.step.value;
}

function checkRange(r: RangeSpec | undefined, v: number, path: string, issues: SetupIssue[]): void {
  if (!r) { issues.push({ path, message: 'bu kurulumda ayarlanamaz' }); return; }
  if (!Number.isFinite(v)) { issues.push({ path, message: 'sonlu bir sayı olmalı' }); return; }
  const span = Math.max(Math.abs(r.step.value), 1e-12);
  if (v < r.min.value - 1e-9 * span || v > r.max.value + 1e-9 * span) {
    issues.push({ path, message: `aralık dışında (${r.min.value} … ${r.max.value})` });
    return;
  }
  const k = (v - r.min.value) / r.step.value;
  if (Math.abs(k - Math.round(k)) > 1e-6) issues.push({ path, message: `ayar adımına oturmuyor (adım ${r.step.value})` });
}

function axleIssues(a: AxleSetup, adj: AxleAdjustability, tire: RangeSpec | undefined, axle: Axle, issues: SetupIssue[]): void {
  for (const k of Object.keys(a)) if (!(SETUP_KEYS as readonly string[]).includes(k)) issues.push({ path: `${axle}.${k}`, message: 'bilinmeyen ayar' });
  if (a.rideHeight !== undefined) checkRange(adj.rideHeight, a.rideHeight, `${axle}.rideHeight`, issues);
  if (a.camber !== undefined) checkRange(adj.camber, a.camber, `${axle}.camber`, issues);
  if (a.toe !== undefined) checkRange(adj.toe, a.toe, `${axle}.toe`, issues);
  if (a.tirePressure !== undefined) checkRange(tire, a.tirePressure, `${axle}.tirePressure`, issues);
  if (a.damperClick !== undefined) {
    const d = adj.damper;
    if (!d) issues.push({ path: `${axle}.damperClick`, message: 'bu kurulumda ayarlanamaz' });
    else if (!Number.isInteger(a.damperClick) || a.damperClick < 0 || a.damperClick > d.clicks.value - 1) {
      issues.push({ path: `${axle}.damperClick`, message: `0 … ${d.clicks.value - 1} arasında tamsayı olmalı` });
    }
  }
  if (a.antiRollBarIndex !== undefined) {
    const r = adj.antiRollBarRates;
    if (!r) issues.push({ path: `${axle}.antiRollBarIndex`, message: 'bu kurulumda ayarlanamaz' });
    else if (!Number.isInteger(a.antiRollBarIndex) || a.antiRollBarIndex < 0 || a.antiRollBarIndex >= r.value.length) {
      issues.push({ path: `${axle}.antiRollBarIndex`, message: `0 … ${r.value.length - 1} arasında tamsayı olmalı` });
    }
  }
}

/** Ayar profilini kurulumun ayar olanaklarına göre denetler. */
export function validateSetup(setup: SetupProfile, adjustability: Adjustability): SetupIssue[] {
  const issues: SetupIssue[] = [];
  if (setup.schemaVersion !== 1) issues.push({ path: 'schemaVersion', message: 'desteklenen sürüm 1' });
  if (typeof setup.name !== 'string') issues.push({ path: 'name', message: 'metin olmalı' });
  for (const axle of ['front', 'rear'] as const) {
    const a = setup[axle];
    if (typeof a !== 'object' || a === null) { issues.push({ path: axle, message: 'nesne olmalı' }); continue; }
    axleIssues(a, adjustability[axle], adjustability.tirePressure, axle, issues);
  }
  return issues;
}

/**
 * Kurulmuş araca ayarı uygular; yeni bir VehicleParams döner (girdiler
 * değişmez). Geçersiz ayarda `InvalidSetupError` atar.
 */
export function applySetup(build: BuildResult, setup: SetupProfile): VehicleParams {
  const issues = validateSetup(setup, build.adjustability);
  if (issues.length > 0) throw new InvalidSetupError(issues);
  const P = build.params;
  const corners = P.corners.map((c) => c) as unknown as [CornerParams, CornerParams, CornerParams, CornerParams];
  const tirePressures = [...P.tirePressures] as [number, number, number, number];
  const arb = { ...P.antiRollBars };
  const rideAxles: Array<[Axle, number]> = [];

  for (const axle of ['front', 'rear'] as const) {
    const a = setup[axle], adj = build.adjustability[axle];
    for (const i of AXLE_CORNERS[axle]) {
      let c: CornerParams = corners[i]!;
      if (a.camber !== undefined || a.toe !== undefined) {
        c = { ...c, geometry: { ...c.geometry, staticCamber: a.camber ?? c.geometry.staticCamber, staticToe: a.toe ?? c.geometry.staticToe } };
      }
      if (a.damperClick !== undefined && adj.damper) {
        const s = damperScale(adj.damper, a.damperClick);
        const both = adj.damper.adjusts === 'bump-rebound';
        const d = c.damper;
        c = {
          ...c,
          damper: {
            ...d,
            reboundSlow: d.reboundSlow * s, reboundFast: d.reboundFast * s,
            bumpSlow: both ? d.bumpSlow * s : d.bumpSlow, bumpFast: both ? d.bumpFast * s : d.bumpFast,
          },
        };
      }
      corners[i] = c;
      if (a.tirePressure !== undefined) tirePressures[i] = a.tirePressure;
    }
    if (a.antiRollBarIndex !== undefined && adj.antiRollBarRates) arb[axle] = adj.antiRollBarRates.value[a.antiRollBarIndex]!;
    if (a.rideHeight !== undefined) rideAxles.push([axle, a.rideHeight]);
  }

  if (rideAxles.length > 0) {
    const pre = staticPreloads(P.massProperties, corners);
    for (const [axle, dh] of rideAxles) {
      for (const i of AXLE_CORNERS[axle]) {
        const c = corners[i]!;
        const kt = c.spring.rate * c.spring.motionRatio ** 2;
        corners[i] = { ...c, spring: { ...c.spring, preload: pre[i]! + kt * dh } };
      }
    }
  }

  return { ...P, corners, tirePressures, antiRollBars: arb };
}

/**
 * Kurulumdaki (ayar uygulanmamış) etkin değerler, yalnızca ayarlanabilen
 * büyüklükler için: arayüz başlangıç değerleri ve "seri ayara dön" için.
 * Sürüş yüksekliği ön yükten geri hesaplanır: Δh = (P − P_statik)/k_t.
 * Amortisörde nominal tık, viraj demirinde rijitliğe eşit (yoksa en yakın)
 * delik döner.
 */
export function currentSetup(build: BuildResult, name = 'Kurulum'): SetupProfile {
  const P = build.params, adj = build.adjustability;
  const pre = staticPreloads(P.massProperties, P.corners);
  const axle = (a: Axle): AxleSetup => {
    const i = AXLE_CORNERS[a][0];
    const c = P.corners[i]!, A = adj[a];
    const out: { -readonly [K in keyof AxleSetup]: AxleSetup[K] } = {};
    if (A.rideHeight) {
      const kt = c.spring.rate * c.spring.motionRatio ** 2;
      out.rideHeight = snapToRange(A.rideHeight, (c.spring.preload - pre[i]!) / kt);
    }
    if (A.camber) out.camber = snapToRange(A.camber, c.geometry.staticCamber);
    if (A.toe) out.toe = snapToRange(A.toe, c.geometry.staticToe);
    if (A.damper) out.damperClick = A.damper.nominalClick.value;
    if (A.antiRollBarRates) {
      const r = A.antiRollBarRates.value, k = P.antiRollBars[a];
      let best = 0;
      r.forEach((v, j) => { if (Math.abs(v - k) < Math.abs(r[best]! - k)) best = j; });
      out.antiRollBarIndex = best;
    }
    if (adj.tirePressure) out.tirePressure = snapToRange(adj.tirePressure, P.tirePressures[i]!);
    return out;
  };
  return { schemaVersion: 1, name, front: axle('front'), rear: axle('rear') };
}
