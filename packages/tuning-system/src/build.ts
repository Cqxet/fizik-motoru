/**
 * Araç kurulumu: temel araç + takılı parçalar → fizik çekirdeği parametreleri.
 *
 * Kurallar (MASTER_PROMPT §9, §2.1):
 *  - Toplam kütle, kütle merkezi ve atalet tensörü her kurulumda bütün kütle
 *    elemanlarından paralel eksen teoremiyle YENİDEN hesaplanır (artımlı
 *    düzeltme yok; hata birikmez).
 *  - Parça yalnızca modellenmiş etkileriyle fiziği değiştirir. Etkisi
 *    modellenmemiş özellikler raporda `notModeled` olarak listelenir.
 *  - Sürüş yüksekliği: yayı değiştirilmeyen akslarda yay ön yükü temel
 *    araçtaki gibi kalır. Eklenen kütle bu yüzden aracı gerçek araçtaki gibi
 *    alçaltır. Yayı değiştirilen aksta ön yük, takılan kütleyle istenen
 *    sürüş yüksekliğini verecek biçimde ayarlanır (ayarlanabilir yay tablası):
 *      P = P_statik(m, CoG) + k_t·Δh,   k_t = k·MR²   (Δh > 0: yükselir)
 *    Bunun nedeni modelde q = 0'ın tasarım konumu olması: q = 0'da yay kuvveti
 *    P'dir, statik dengede yay kuvveti statik yüke eşittir; fark k_t·Δh
 *    kadar sıkışma/uzama yaratır.
 *  - Fiyat ve uyumluluk fizik parametrelerine hiç girmez (R14).
 */
import {
  COMPOUNDS,
  Mat3,
  Vec3,
  composeMassProperties,
  staticPreloads,
  type CornerParams,
  type MassElement,
  type MassProperties,
  type VehicleParams,
} from '@ccs/physics-core';
import { AXLE_ADJUSTMENT_KEYS, type Adjustability, type AxleAdjustability, type Axle, type PartDefinition, type PartEffect, type SourcedMassElement } from '@ccs/vehicle-data';
import { checkCompatibility, type CompatibilityIssue } from './compatibility.ts';

/** Köşe sırası [FL, FR, RL, RR]; kütle elemanı adları buna uyar. */
export const CORNER_NAMES = ['FL', 'FR', 'RL', 'RR'] as const;
const AXLE_CORNERS: Record<Axle, readonly [number, number]> = { front: [0, 1], rear: [2, 3] };

/** Temel aracın tekerlek takımı kütle elemanının adı. */
export function wheelElementName(corner: number): string {
  return `wheel-${CORNER_NAMES[corner]}`;
}

export interface BaseVehicle {
  readonly id: string;
  /** Seri aracın fizik parametreleri (ön yükler seri kütleye göre). */
  readonly params: VehicleParams;
  /**
   * Seri aracın kütle elemanları. Toplamları `params.massProperties` ile
   * aynı olmalı (validateBaseVehicle). Dört tekerlek takımı `wheel-FL` …
   * `wheel-RR` adıyla göbek konumunda bulunmalı.
   */
  readonly massElements: readonly MassElement[];
  /** Araçta bulunan yuvalar. */
  readonly slots: readonly string[];
  /** Seri araçta yapılabilen ayarlar (Aşama 8). Yoksa yalnızca parçaların verdiği ayarlar. */
  readonly adjustability?: Adjustability;
}

export interface BuildReport {
  readonly massProperties: MassProperties;
  /** Seri araca göre kütle farkı, kg. */
  readonly massDelta: number;
  /** Takılı parçaların modellenmemiş etkileri: "parça adı: açıklama". */
  readonly notModeled: readonly string[];
  /** Statik ön aks yük payı (kütle merkezinden), 0..1. */
  readonly frontWeightFraction: number;
}

export interface BuildResult {
  readonly params: VehicleParams;
  readonly report: BuildReport;
  /**
   * Bu kurulumda yapılabilen ayarlar: seri aracınkiler, parçaların
   * sağladıklarıyla (aynı aks ve büyüklük için parça kazanır) birleşik.
   */
  readonly adjustability: Adjustability;
  /** Her ayarı hangi parçanın sağladığı ("front.camber" → parça kimliği; seri: "seri"). */
  readonly adjustmentSources: Readonly<Record<string, string>>;
}

export class IncompatibleBuildError extends Error {
  readonly issues: readonly CompatibilityIssue[];
  constructor(issues: readonly CompatibilityIssue[]) {
    super(`Uyumsuz kurulum:\n${issues.map((i) => `- ${i.message}`).join('\n')}`);
    this.name = 'IncompatibleBuildError';
    this.issues = issues;
  }
}

/** Kaynaklı kütle elemanını fizik çekirdeği elemanına çevirir. */
export function toMassElement(e: SourcedMassElement): MassElement {
  const [x, y, z] = e.centerOfMass.value;
  const [ixx, iyy, izz] = e.inertiaDiagonal.value;
  return { name: e.name, mass: e.mass.value, centerOfMass: new Vec3(x, y, z), inertia: Mat3.diagonal(ixx, iyy, izz) };
}

/**
 * Temel aracın iç tutarlılığını denetler: kütle elemanlarının toplamı
 * `params.massProperties` ile aynı mı, tekerlek elemanları var mı.
 */
export function validateBaseVehicle(base: BaseVehicle, tolerance = 1e-9): string[] {
  const issues: string[] = [];
  const names = new Set<string>();
  for (const e of base.massElements) {
    if (names.has(e.name)) issues.push(`kütle elemanı adı tekrarlanıyor: ${e.name}`);
    names.add(e.name);
  }
  for (let i = 0; i < 4; i++) if (!names.has(wheelElementName(i))) issues.push(`tekerlek elemanı yok: ${wheelElementName(i)}`);
  const mp = composeMassProperties(base.massElements);
  const ref = base.params.massProperties;
  if (Math.abs(mp.mass - ref.mass) > tolerance * ref.mass) issues.push(`kütle toplamı ${mp.mass} ≠ params ${ref.mass}`);
  const d = new Vec3().subVectors(mp.centerOfMass, ref.centerOfMass).length();
  if (d > 1e-6) issues.push(`kütle merkezi farkı ${d} m`);
  if (!mp.inertia.equals(ref.inertia, 1e-6 * Math.max(1, ref.inertia.trace()))) issues.push('atalet tensörü params ile aynı değil');
  return issues;
}

/**
 * Temel araca parçaları takar. Uyumsuzlukta `IncompatibleBuildError` atar.
 * Temel araç ve parçalar değiştirilmez; yeni bir VehicleParams döner.
 */
export function buildVehicle(base: BaseVehicle, parts: readonly PartDefinition[]): BuildResult {
  const issues = checkCompatibility(base.slots, parts);
  const elements = new Map<string, MassElement>(base.massElements.map((e) => [e.name, e]));
  for (const part of parts) {
    for (const name of part.massRemoved) {
      if (!elements.delete(name)) issues.push({ partId: part.id, message: `${part.name}: kaldırılacak kütle elemanı yok: ${name}` });
    }
  }
  const adj = mergeAdjustability(base.adjustability, parts, issues);
  if (issues.length > 0) throw new IncompatibleBuildError(issues);
  for (const part of parts) {
    for (const e of part.massAdded) {
      const name = `${part.id}/${e.name}`;
      elements.set(name, { ...toMassElement(e), name });
    }
  }

  const P = base.params;
  const corners = P.corners.map((c) => ({ ...c, spring: { ...c.spring }, damper: { ...c.damper } })) as unknown as Mutable4<CornerParams>;
  const arb = { ...P.antiRollBars };
  const aero = [...P.aero.elements];
  let rearAxle = P.drivetrain.rearAxle;
  const compounds = [...P.compounds] as Mutable4<VehicleParams['compounds'][number]>;
  const springAxles = new Map<Axle, { rate: number; rideHeightChange: number }>();
  const notModeled: string[] = [];

  const apply = (part: PartDefinition, e: PartEffect): void => {
    switch (e.kind) {
      case 'spring':
        springAxles.set(e.axle, { rate: e.rate.value, rideHeightChange: e.rideHeightChange.value });
        break;
      case 'damper':
        for (const i of AXLE_CORNERS[e.axle]) {
          const c = corners[i]!;
          corners[i] = {
            ...c,
            damper: {
              ...c.damper,
              bumpSlow: e.bumpSlow.value, bumpFast: e.bumpFast.value,
              reboundSlow: e.reboundSlow.value, reboundFast: e.reboundFast.value, kneeSpeed: e.kneeSpeed.value,
            },
          };
        }
        break;
      case 'antiRollBar':
        arb[e.axle] = e.rate.value;
        break;
      case 'wheel':
        for (const i of AXLE_CORNERS[e.axle]) {
          const c = corners[i]!;
          const name = wheelElementName(i);
          const old = elements.get(name);
          if (!old) throw new Error(`${base.id}: ${name} kütle elemanı yok`);
          const dm = e.mass.value - old.mass;
          // Tekerlek takımı: kendi ekseni (y) etrafında dönme ataleti parçadan;
          // eksene dik ataleti eski elemanınkini kütle oranıyla ölçekler
          // (geometri benzer kabul edilir; bu terim gövde ataletine katkıdır).
          const s = e.mass.value / old.mass;
          const Ixx = old.inertia.get(0, 0) * s, Izz = old.inertia.get(2, 2) * s;
          elements.set(name, { name, mass: e.mass.value, centerOfMass: old.centerOfMass, inertia: Mat3.diagonal(Ixx, e.spinInertia.value, Izz) });
          corners[i] = { ...c, unsprungMass: c.unsprungMass + dm, spinInertia: e.spinInertia.value };
        }
        break;
      case 'aeroElement': {
        const [x, y, z] = e.position.value;
        aero.push({
          name: `${part.id}/${e.name}`, position: new Vec3(x, y, z), dragArea: e.dragArea.value,
          downforceArea: e.downforceArea.value, sideForceSlopeArea: e.sideForceSlopeArea.value, groundEffect: null,
        });
        break;
      }
      case 'finalDrive':
        if (!rearAxle) throw new IncompatibleBuildError([{ partId: part.id, message: `${part.name}: araçta arka aks diferansiyeli yok` }]);
        rearAxle = { ...rearAxle, finalDriveRatio: e.ratio.value };
        break;
      case 'differential':
        if (!rearAxle) throw new IncompatibleBuildError([{ partId: part.id, message: `${part.name}: araçta arka aks diferansiyeli yok` }]);
        rearAxle = {
          ...rearAxle,
          differential: { type: 'clutch-lsd', preloadTorque: e.preloadTorque.value, accelLocking: e.accelLocking.value, coastLocking: e.coastLocking.value },
        };
        break;
      case 'tireCompound':
        for (const i of AXLE_CORNERS[e.axle]) compounds[i] = COMPOUNDS[e.compound];
        break;
      case 'notModeled':
        notModeled.push(`${part.name}: ${e.description}`);
        break;
    }
  };
  for (const part of parts) for (const e of part.effects) apply(part, e);

  const massProperties = composeMassProperties([...elements.values()]);

  // Yay ön yükleri: değiştirilen akslarda yeni kütleye göre, diğerlerinde seri değer.
  if (springAxles.size > 0) {
    for (const [axle, s] of springAxles) for (const i of AXLE_CORNERS[axle]) corners[i] = { ...corners[i]!, spring: { ...corners[i]!.spring, rate: s.rate } };
    const pre = staticPreloads(massProperties, corners as unknown as VehicleParams['corners']);
    for (const [axle, s] of springAxles) {
      for (const i of AXLE_CORNERS[axle]) {
        const c = corners[i]!;
        const kt = c.spring.rate * c.spring.motionRatio ** 2;
        corners[i] = { ...c, spring: { ...c.spring, preload: pre[i]! + kt * s.rideHeightChange } };
      }
    }
  }

  const drivetrain = rearAxle === P.drivetrain.rearAxle ? P.drivetrain : { ...P.drivetrain, rearAxle: rearAxle! };
  const params: VehicleParams = {
    ...P,
    name: parts.length > 0 ? `${P.name} + ${parts.map((p) => p.id).join(', ')}` : P.name,
    massProperties,
    corners: corners as unknown as VehicleParams['corners'],
    compounds: compounds as unknown as VehicleParams['compounds'],
    antiRollBars: arb,
    aero: { elements: aero },
    drivetrain,
  };
  const xF = corners[0]!.geometry.hubPosition.x, xR = corners[2]!.geometry.hubPosition.x;
  const frontWeightFraction = (massProperties.centerOfMass.x - xR) / (xF - xR);
  return {
    params,
    report: { massProperties, massDelta: massProperties.mass - P.massProperties.mass, notModeled, frontWeightFraction },
    adjustability: adj.adjustability,
    adjustmentSources: adj.sources,
  };
}

/**
 * Seri aracın ayar olanaklarını parçalarınkiyle birleştirir. Aynı aks ve
 * büyüklük için iki parça olanak veriyorsa uyumsuzluk kaydı ekler.
 */
function mergeAdjustability(
  base: Adjustability | undefined, parts: readonly PartDefinition[], issues: CompatibilityIssue[],
): { adjustability: Adjustability; sources: Record<string, string> } {
  const axles: Record<Axle, Record<string, unknown>> = { front: { ...(base?.front ?? {}) }, rear: { ...(base?.rear ?? {}) } };
  const sources: Record<string, string> = {};
  for (const axle of ['front', 'rear'] as const) {
    for (const k of AXLE_ADJUSTMENT_KEYS) if (axles[axle][k] !== undefined) sources[`${axle}.${k}`] = 'seri';
  }
  if (base?.tirePressure) sources['tirePressure'] = 'seri';
  const byPart = new Map<string, PartDefinition>();
  for (const part of parts) {
    for (const a of part.adjustments ?? []) {
      for (const k of AXLE_ADJUSTMENT_KEYS) {
        const v = a.provides[k];
        if (v === undefined) continue;
        const key = `${a.axle}.${k}`;
        const other = byPart.get(key);
        if (other && other.id !== part.id) {
          issues.push({ partId: part.id, message: `${part.name}: ${key} ayarını ${other.name} zaten sağlıyor` });
          continue;
        }
        byPart.set(key, part);
        axles[a.axle][k] = v;
        sources[key] = part.id;
      }
    }
  }
  return {
    adjustability: {
      front: axles.front as AxleAdjustability,
      rear: axles.rear as AxleAdjustability,
      ...(base?.tirePressure ? { tirePressure: base.tirePressure } : {}),
    },
    sources,
  };
}

type Mutable4<T> = [T, T, T, T];
