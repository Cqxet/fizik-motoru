/**
 * Garajdaki 3B görünümün duruşu (Aşama 10): fizik modelinden gelir, elle
 * yerleştirilmez.
 *
 * Kurulumun parametreleriyle araç düz zemine konur, el freni çekili oturtulur,
 * sonra boşta 3 m/s yuvarlanır. Yuvarlanma, duran lastikte toe ve kamberin
 * kilitlediği yanal kuvvetleri boşaltır; araç böylece yolda duracağı gibi
 * oturur. Ölçülen: gövde duruşu (yükseklik, yunuslama, yalpa), her köşenin
 * göbek konumu ve tekerlek ekseni (kamber, toe), köşe yükleri ve kütle merkezi.
 *
 * DOM ve three.js içermez: Node'da test edilir, sayfa aynı işlevi çağırır.
 * Bütün değerler SI ve fizik çerçevesindedir (ISO 8855; three eşlemesi
 * rendering/coords.ts).
 */
import { Quat, Vec3, travelAxis, type VehicleParams } from '@ccs/physics-core';
import { drive, setRolling, startSession } from '@ccs/dyno';

export interface XYZ { readonly x: number; readonly y: number; readonly z: number }
export interface XYZW extends XYZ { readonly w: number }

export interface CornerPose {
  /** Göbek merkezi, gövde referans çerçevesinde, m. */
  readonly hub: XYZ;
  /** Tekerlek ekseni, gövde çerçevesinde, birim; DIŞA bakar (sol köşede +y, sağda −y). */
  readonly axleOut: XYZ;
  /** Süspansiyon sıkışması (tasarım konumundan), m; pozitif sıkışma. */
  readonly compression: number;
  /** Lastiğin zemine göre kamberi, rad (negatif: üstü içe). */
  readonly camber: number;
  /** Gövdeye göre toe, rad (pozitif: önü içe). */
  readonly toe: number;
  /** Dikey yük, N. */
  readonly load: number;
  /** Yüksüz lastik yarıçapı, m. */
  readonly tireRadius: number;
}

export interface StaticPose {
  /** Referans çerçevesi orijininin konumu (zemin koordinatı, araç x = y = 0'a taşınmış), m. */
  readonly position: XYZ;
  /** Gövde yönelimi; sapma (yaw) çıkarılmış, yalnızca yunuslama ve yalpa. */
  readonly orientation: XYZW;
  /** Yunuslama, rad (pozitif: burun aşağı) ve yalpa, rad (pozitif: sağ taraf aşağı). */
  readonly pitch: number;
  readonly roll: number;
  /** [FL, FR, RL, RR] */
  readonly corners: readonly [CornerPose, CornerPose, CornerPose, CornerPose];
  /** Toplam kütle merkezi, gövde çerçevesinde ve zeminden yüksekliği, m. */
  readonly centerOfMass: XYZ;
  readonly centerOfMassHeight: number;
  /** Ön ve arka aks yükü, N; ön aks payı 0..1. */
  readonly frontAxleLoad: number;
  readonly rearAxleLoad: number;
  readonly frontLoadFraction: number;
  /**
   * Gövdenin ön ve arka aks hizasında zeminden yüksekliği değişimi (tasarım
   * sürüş yüksekliğine göre), m; negatif: alçak. Referans orijini tasarım
   * duruşunda zemindedir, dolayısıyla bu, referans noktasının z'sidir.
   */
  readonly bodyHeightFront: number;
  readonly bodyHeightRear: number;
  /** Ölçüm sonunda kalan dikey hız, m/s (oturmanın göstergesi). */
  readonly residualVerticalSpeed: number;
}

export interface StaticPoseOptions {
  /** Oturtma süresi (el freni çekili), s. */
  readonly settleSeconds?: number;
  /** Yuvarlanma hızı, m/s ve süresi, s. */
  readonly rollSpeed?: number;
  readonly rollSeconds?: number;
  readonly hz?: number;
}

const v = (a: Vec3): XYZ => ({ x: a.x, y: a.y, z: a.z });

/** Kurulumun fizikten statik duruşu. Tipik süre: 240 Hz'de ~3 s simülasyon (birkaç on ms). */
export function computeStaticPose(params: VehicleParams, opts: StaticPoseOptions = {}): StaticPose {
  const settle = opts.settleSeconds ?? 1.5, rollSpeed = opts.rollSpeed ?? 3, rollSeconds = opts.rollSeconds ?? 1.5;
  const s = startSession(params, { hz: opts.hz ?? 240, esc: false, speedLimiter: false });
  if (settle > 1) drive(s, settle - 1, () => ({ ignition: false, handbrake: 1 }));
  setRolling(s, rollSpeed, 0);
  drive(s, rollSeconds, () => ({ ignition: false }));

  const { world, veh } = s;
  const b = veh.body;
  const pos = new Vec3(), q = new Quat();
  world.interpolatedReferencePose(b, 1, pos, q);

  // Sapmayı çıkar: gövde x ekseninin yatay izdüşümünün açısı.
  const fwd = q.rotateVector(new Vec3(1, 0, 0), new Vec3());
  const yaw = Math.atan2(fwd.y, fwd.x);
  const qYawInv = new Quat().setFromAxisAngle(new Vec3(0, 0, 1), -yaw);
  const qLocal = new Quat().multiplyQuats(qYawInv, q);
  qLocal.normalize();

  const R = (p: Vec3): Vec3 => qLocal.rotateVector(p, new Vec3());
  const ex = R(new Vec3(1, 0, 0)), ey = R(new Vec3(0, 1, 0));
  const pitch = Math.atan2(-ex.z, Math.hypot(ex.x, ex.y));
  const roll = Math.atan2(-ey.z, Math.hypot(ey.x, ey.y));

  veh.updateCornerPoses();
  const ax = new Vec3(), tv = new Vec3();
  const corners = veh.params.corners.map((c, i) => {
    const cs = veh.corners[i]!;
    travelAxis(c.geometry, tv);
    const hub = c.geometry.hubPosition.clone().addScaled(tv, cs.q);
    b.vectorToBody(cs.axle, ax);
    const side = Math.sign(c.geometry.hubPosition.y) || 1;
    if (ax.y * side < 0) ax.scale(-1);
    ax.normalize();
    // Toe: eksenin gövde xy düzlemindeki açısı. Sol köşede eksen +y; önü içe
    // (toe-in) eksenin +x'e dönmesidir (sol: ax.x > 0, sağ: ax.x > 0).
    const toe = Math.atan2(ax.x, Math.abs(ax.y));
    return {
      hub: v(hub), axleOut: v(ax), compression: cs.q, camber: cs.gamma, toe,
      load: cs.Fz, tireRadius: veh.params.tires[i]!.mf.UNLOADED_RADIUS,
    } satisfies CornerPose;
  }) as unknown as StaticPose['corners'];

  const com = params.massProperties.centerOfMass;
  const comWorld = R(com.clone());
  const height = (x: number): number => R(new Vec3(x, 0, 0)).z + pos.z;
  const hubs = params.corners.map((c) => c.geometry.hubPosition);
  const xf = 0.5 * (hubs[0]!.x + hubs[1]!.x), xr = 0.5 * (hubs[2]!.x + hubs[3]!.x);
  const front = corners[0].load + corners[1].load, rear = corners[2].load + corners[3].load;

  return {
    position: { x: 0, y: 0, z: pos.z },
    orientation: { x: qLocal.x, y: qLocal.y, z: qLocal.z, w: qLocal.w },
    pitch, roll, corners,
    centerOfMass: v(com),
    centerOfMassHeight: comWorld.z + pos.z,
    frontAxleLoad: front, rearAxleLoad: rear, frontLoadFraction: front / (front + rear),
    bodyHeightFront: height(xf), bodyHeightRear: height(xr),
    residualVerticalSpeed: b.linearVelocity.z,
  };
}
