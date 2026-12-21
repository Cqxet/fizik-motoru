/**
 * Kurulum → 3B görünümün durumu ve canlı göstergeler (Aşama 10).
 *
 * İki çıktı:
 *  - `visualState`: modelde GÖRÜNEN her şey (hangi parça düğümleri açık,
 *    jant tipi, lastik ölçüsü, hamur). Takılı parçaların YUVALARINDAN ve
 *    etkilerinden okunur; parça kimliğine bağlı değildir.
 *  - `indicators`: geometrisi olmayan değerler (diferansiyel, son çevrim,
 *    yay, amortisör tıkı, viraj demiri, lastik basıncı, aero) ve ayar
 *    değerleri; hepsi kurulumun ÇÖZÜLMÜŞ fizik parametrelerinden okunur,
 *    yani fizik çekirdeğine giden değerin kendisidir.
 *
 * DOM ve three.js içermez; Node'da test edilir. Birim dönüşümleri yalnızca
 * gösterim metninde, @ccs/units ile yapılır.
 */
import { ISA_SEA_LEVEL, airDensity, type VehicleParams } from '@ccs/physics-core';
import { fromKmh, fromMm, toBar, toDeg, toMm } from '@ccs/units';
import type { Axle, CompoundId, PartDefinition } from '@ccs/vehicle-data';
import { currentSetup, type AxleSetup, type BuildResult, type SetupProfile } from '@ccs/tuning-system';
import type { StaticPose } from './static-pose.ts';

export const AXLES = ['front', 'rear'] as const;
const AXLE_CORNERS: Record<Axle, readonly [number, number]> = { front: [0, 1], rear: [2, 3] };
const AXLE_LABEL: Record<Axle, string> = { front: 'Ön', rear: 'Arka' };

export interface TireSize {
  /** Yüksüz dış yarıçap, m (fizik parametresinden). */
  readonly radius: number;
  /** Kesit genişliği, m (ETRTO ölçüsünden). */
  readonly width: number;
}

export interface VisualState {
  readonly rim: Record<Axle, 'stock' | 'forged'>;
  /** Takılı hamur parçası; null: seri lastik. */
  readonly compound: Record<Axle, CompoundId | null>;
  readonly tire: Record<Axle, TireSize>;
  /** Jant yatağı yarıçapı, m. */
  readonly rimRadius: number;
  readonly rearWing: boolean;
  readonly frontSplitter: boolean;
  readonly rollCage: boolean;
  readonly driverSeat: 'stock' | 'bucket';
  readonly passengerSeat: boolean;
}

/** "225/45 ZR18" → kesit genişliği (m). Biçim tanınmazsa hata. */
export function etrtoWidth(size: string): number {
  const m = /^\s*(\d{3})\s*\/\s*\d{2}/.exec(size);
  if (!m) throw new Error(`ETRTO ölçüsü okunamadı: "${size}"`);
  return fromMm(Number(m[1]));
}

export interface WheelSpec {
  /** Ön ve arka seri lastik ölçüsü (ETRTO metni) ve jant çapı, m. */
  readonly tireSize: Record<Axle, string>;
  readonly rimDiameter: number;
}

const slotOf = (parts: readonly PartDefinition[], slot: string): PartDefinition | undefined => parts.find((p) => p.slot === slot);

export function visualState(params: VehicleParams, parts: readonly PartDefinition[], wheels: WheelSpec): VisualState {
  const compound = { front: null, rear: null } as Record<Axle, CompoundId | null>;
  const rim = { front: 'stock', rear: 'stock' } as Record<Axle, 'stock' | 'forged'>;
  for (const p of parts) {
    for (const e of p.effects) {
      if (e.kind === 'tireCompound') compound[e.axle] = e.compound;
      if (e.kind === 'wheel') rim[e.axle] = 'forged';
    }
  }
  const tire = {} as Record<Axle, TireSize>;
  for (const a of AXLES) tire[a] = { radius: params.tires[AXLE_CORNERS[a][0]]!.mf.UNLOADED_RADIUS, width: etrtoWidth(wheels.tireSize[a]) };
  return {
    rim, compound, tire,
    rimRadius: wheels.rimDiameter / 2,
    rearWing: !!slotOf(parts, 'rear-wing'),
    frontSplitter: !!slotOf(parts, 'front-splitter'),
    rollCage: !!slotOf(parts, 'roll-cage'),
    driverSeat: slotOf(parts, 'seat-driver') ? 'bucket' : 'stock',
    passengerSeat: !slotOf(parts, 'seat-passenger'),
  };
}

// ------------------------------------------------------------ göstergeler

export type IndicatorGroup = 'duruş' | 'süspansiyon' | 'lastik' | 'aktarma' | 'aero';

export interface Indicator {
  /** Kararlı kimlik (önce/sonra karşılaştırması için), ör. "spring.front". */
  readonly id: string;
  readonly group: IndicatorGroup;
  readonly label: string;
  /** Karşılaştırılabilir sayısal değer (gösterim birimiyle); yoksa null. */
  readonly value: number | null;
  readonly unit: string;
  readonly decimals: number;
  /** Gösterim metni. */
  readonly text: string;
}

const COMPOUND_LABEL: Record<CompoundId, string> = { street: 'sokak', sport: 'spor', semiSlick: 'yarı slick', slick: 'slick', drift: 'drift', rally: 'ralli' };

/** Kurulumun etkin ayarı: kayıtlı (ya da taslak) ayar, eksik anahtarlarda kurulumun kendi değeri. */
export function effectiveSetup(build: BuildResult, setup: SetupProfile): Record<Axle, AxleSetup> {
  const base = currentSetup(build);
  return { front: { ...base.front, ...setup.front }, rear: { ...base.rear, ...setup.rear } };
}

const num = (id: string, group: IndicatorGroup, label: string, value: number, unit: string, decimals: number, extra = ''): Indicator => ({
  id, group, label, value, unit, decimals, text: `${value.toFixed(decimals)} ${unit}${extra}`,
});
const txt = (id: string, group: IndicatorGroup, label: string, text: string): Indicator => ({ id, group, label, value: null, unit: '', decimals: 0, text });

/** Aero yükü: elemanların bastırması aks hizalarına moment dengesiyle bölünür (düz uçuş, referans yükseklik). */
export function aeroLoads(params: VehicleParams, speed: number): { front: number; rear: number; drag: number } {
  const rho = airDensity(ISA_SEA_LEVEL.pressure, ISA_SEA_LEVEL.temperature);
  const q = 0.5 * rho * speed * speed;
  const h = params.corners.map((c) => c.geometry.hubPosition);
  const xf = 0.5 * (h[0]!.x + h[1]!.x), xr = 0.5 * (h[2]!.x + h[3]!.x);
  let front = 0, rear = 0, drag = 0;
  for (const e of params.aero.elements) {
    const cz = e.groundEffect ? Math.min(Math.max(e.downforceArea, 0), e.groundEffect.maxDownforceArea) : e.downforceArea;
    const fz = q * cz;
    const share = (e.position.x - xr) / (xf - xr);
    front += fz * share;
    rear += fz * (1 - share);
    drag += q * e.dragArea;
  }
  return { front, rear, drag };
}

export const AERO_REFERENCE_SPEED = fromKmh(200);

/**
 * Canlı göstergeler. `pose` verilirse duruştan ölçülenler (gövde yüksekliği,
 * kamber, aks yükü, kütle merkezi) de eklenir.
 */
export function indicators(build: BuildResult, params: VehicleParams, setup: SetupProfile, visual: VisualState, pose: StaticPose | null): Indicator[] {
  const out: Indicator[] = [];
  const s = effectiveSetup(build, setup);
  const adj = build.adjustability;

  if (pose) {
    out.push(num('rideHeight.front', 'duruş', 'Gövde yüksekliği farkı, ön', toMm(pose.bodyHeightFront), 'mm', 0));
    out.push(num('rideHeight.rear', 'duruş', 'Gövde yüksekliği farkı, arka', toMm(pose.bodyHeightRear), 'mm', 0));
    out.push(num('pitch', 'duruş', 'Yunuslama (+ burun aşağı)', toDeg(pose.pitch), '°', 2));
    out.push(num('com.height', 'duruş', 'Kütle merkezi yüksekliği', toMm(pose.centerOfMassHeight), 'mm', 0));
    out.push(num('load.front', 'duruş', 'Ön aks yük payı', 100 * pose.frontLoadFraction, '%', 1));
    for (const a of AXLES) {
      const [i, j] = AXLE_CORNERS[a];
      const c = pose.corners[i]!, d = pose.corners[j]!;
      out.push(num(`load.${a}.corner`, 'duruş', `${AXLE_LABEL[a]} köşe yükü (sol / sağ)`, (c.load + d.load) / 2, 'N', 0, ` (${c.load.toFixed(0)} / ${d.load.toFixed(0)})`));
      out.push(num(`camber.${a}`, 'duruş', `${AXLE_LABEL[a]} kamber, yerde`, toDeg(c.camber), '°', 2));
      out.push(num(`toe.${a}`, 'duruş', `${AXLE_LABEL[a]} toe, tekerlek başına (+ içe)`, toDeg(c.toe), '°', 2));
    }
  }

  for (const a of AXLES) {
    const i = AXLE_CORNERS[a][0];
    const c = params.corners[i]!, A = adj[a];
    const L = AXLE_LABEL[a];
    // Yay: tekerlekteki etkin oran k·MR², N/mm.
    out.push(num(`spring.${a}`, 'süspansiyon', `${L} yay (tekerlekte)`, (c.spring.rate * c.spring.motionRatio ** 2) / 1000, 'N/mm', 1));
    if (A.damper) {
      const n = A.damper.clicks.value, k = s[a].damperClick ?? A.damper.nominalClick.value;
      out.push({ ...num(`damper.${a}`, 'süspansiyon', `${L} amortisör tıkı`, k + 1, `/ ${n}`, 0), text: `${k + 1} / ${n}${k === A.damper.nominalClick.value ? ' (nominal)' : ''}` });
    } else out.push(txt(`damper.${a}`, 'süspansiyon', `${L} amortisör`, 'ayarsız (seri)'));
    const arb = params.antiRollBars[a] / 1000;
    if (A.antiRollBarRates) {
      const n = A.antiRollBarRates.value.length, k = s[a].antiRollBarIndex ?? 0;
      out.push({ ...num(`arb.${a}`, 'süspansiyon', `${L} viraj demiri`, arb, 'kN/m', 0), text: `delik ${k + 1} / ${n}, ${arb.toFixed(0)} kN/m` });
    } else out.push(num(`arb.${a}`, 'süspansiyon', `${L} viraj demiri (sabit)`, arb, 'kN/m', 0));
    if (s[a].rideHeight !== undefined) out.push(num(`setting.rideHeight.${a}`, 'süspansiyon', `${L} yükseklik ayarı`, toMm(s[a].rideHeight!), 'mm', 0));
    out.push(num(`setting.camber.${a}`, 'süspansiyon', `${L} statik kamber`, toDeg(c.geometry.staticCamber), '°', 2));
    out.push(num(`setting.toe.${a}`, 'süspansiyon', `${L} statik toe (+ içe)`, toDeg(c.geometry.staticToe), '°', 2));
    out.push(num(`pressure.${a}`, 'lastik', `${L} lastik basıncı`, toBar(params.tirePressures[i]!), 'bar', 2));
    const cp = visual.compound[a];
    out.push(txt(`compound.${a}`, 'lastik', `${L} lastik hamuru`, cp ? COMPOUND_LABEL[cp] : `seri (${params.compounds[i]!.name})`));
    out.push(txt(`rim.${a}`, 'lastik', `${L} jant`, visual.rim[a] === 'forged' ? 'dövme, hafif' : 'seri'));
  }

  const rear = params.drivetrain.rearAxle;
  if (rear) {
    out.push(num('finalDrive', 'aktarma', 'Son çevrim oranı', rear.finalDriveRatio, ': 1', 2));
    const d = rear.differential;
    out.push(txt('diff', 'aktarma', 'Arka diferansiyel',
      d.type === 'clutch-lsd'
        ? `plakalı LSD: ön yük ${d.preloadTorque.toFixed(0)} N·m, kilit %${(100 * d.accelLocking).toFixed(0)} çekiş / %${(100 * d.coastLocking).toFixed(0)} motor freni`
        : d.type === 'open' ? 'açık' : 'kaynaklı (kilitli)'));
  }

  const aero = aeroLoads(params, AERO_REFERENCE_SPEED);
  out.push(num('aero.front', 'aero', 'Bastırma 200 km/s, ön', aero.front, 'N', 0));
  out.push(num('aero.rear', 'aero', 'Bastırma 200 km/s, arka', aero.rear, 'N', 0));
  out.push(num('aero.drag', 'aero', 'Sürükleme 200 km/s', aero.drag, 'N', 0));
  return out;
}

export interface IndicatorChange {
  readonly id: string;
  /** Sayısal fark (gösterim birimiyle); sayısal değilse null. */
  readonly delta: number | null;
  /** Değer ya da metin değişti mi. */
  readonly changed: boolean;
}

/** Önce/sonra: aynı kimlikli göstergelerin farkı. Öncekinde olmayan gösterge "değişti" sayılır. */
export function compareIndicators(before: readonly Indicator[], after: readonly Indicator[]): Map<string, IndicatorChange> {
  const prev = new Map(before.map((i) => [i.id, i]));
  const out = new Map<string, IndicatorChange>();
  for (const a of after) {
    const b = prev.get(a.id);
    if (!b) { out.set(a.id, { id: a.id, delta: null, changed: true }); continue; }
    const delta = a.value !== null && b.value !== null ? a.value - b.value : null;
    const eps = 0.5 * 10 ** -a.decimals;
    out.set(a.id, { id: a.id, delta, changed: delta !== null ? Math.abs(delta) >= eps : a.text !== b.text });
  }
  return out;
}
