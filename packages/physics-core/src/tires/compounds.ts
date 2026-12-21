/**
 * Lastik hamurları: bir temel lastiğin Magic Formula ölçek faktörleri.
 *
 * MASTER_PROMPT §6: hamurlar yalnızca tutuş katsayısıyla ayrılmamalı. Bu
 * aşamada ayrışan özellikler:
 *   mu               tepe sürtünme
 *   slipStiffness    kayma rijitliği (yanak/sırt rijitliği; tepeye ulaşılan kayma)
 *   loadSensitivity  yük duyarlılığı (PDX2, PDY2 çarpanı): yumuşak, yapışkan
 *                    hamurlarda μ yükle daha az düşer
 *   curvature        tepe sonrası eğri şekli (E çarpanı): drift lastiği geniş
 *                    ve öngörülebilir bir tepe bölgesi için
 *   looseSurfaceGrip gevşek zeminde (çakıl, çim, toprak) ek tutuş çarpanı
 *                    (diş yapısı); asfaltta etkisizdir
 * Sıcaklık çalışma aralığı ve aşınma Aşama 4'te lastik termal modeliyle
 * eklenecek; o zamana kadar hamurlar sıcaklıktan bağımsızdır (bilinen eksik).
 *
 * BÜTÜN DEĞERLER TAHMİNİDİR (estimated): sokak lastiğine göre bağıl
 * sıralama genel motor sporları bilgisine dayanır (sokak < spor < yarı-slick
 * < slick tepe tutuşu; slick'te düşük yük duyarlılığı vb.). Ölçülmüş lastik
 * verisi değildir; Aşama 6'da kalibrasyon testleriyle yeniden ele alınacak.
 */
import type { SurfaceParams } from './surface.ts';
import type { MagicFormulaScaling } from './magic-formula.ts';

export interface CompoundParams {
  readonly name: string;
  readonly mu: number;
  readonly slipStiffness: number;
  readonly loadSensitivity: number;
  readonly curvature: number;
  readonly looseSurfaceGrip: number;
}

export const COMPOUNDS = {
  street: { name: 'sokak', mu: 1.0, slipStiffness: 1.0, loadSensitivity: 1.0, curvature: 1.0, looseSurfaceGrip: 1.0 },
  sport: { name: 'spor', mu: 1.08, slipStiffness: 1.1, loadSensitivity: 0.95, curvature: 1.0, looseSurfaceGrip: 0.95 },
  semiSlick: { name: 'yarı slick', mu: 1.2, slipStiffness: 1.2, loadSensitivity: 0.85, curvature: 0.9, looseSurfaceGrip: 0.8 },
  slick: { name: 'slick', mu: 1.35, slipStiffness: 1.3, loadSensitivity: 0.75, curvature: 0.85, looseSurfaceGrip: 0.6 },
  drift: { name: 'drift', mu: 0.95, slipStiffness: 0.9, loadSensitivity: 1.0, curvature: 1.15, looseSurfaceGrip: 0.9 },
  rally: { name: 'ralli', mu: 0.92, slipStiffness: 0.85, loadSensitivity: 1.0, curvature: 1.05, looseSurfaceGrip: 1.35 },
} as const satisfies Record<string, CompoundParams>;

/** Hamur ve yüzeyi tek bir MF ölçek kümesinde birleştirir (yerinde yazar). */
export function combineScaling(compound: CompoundParams, surface: SurfaceParams, out: MagicFormulaScaling): MagicFormulaScaling {
  out.mu = compound.mu * surface.frictionScale * (surface.loose ? compound.looseSurfaceGrip : 1);
  out.slipStiffness = compound.slipStiffness * surface.slipStiffnessScale;
  out.loadSensitivity = compound.loadSensitivity;
  out.curvature = compound.curvature;
  return out;
}

export function validateCompound(c: CompoundParams): void {
  for (const [k, v] of [['mu', c.mu], ['slipStiffness', c.slipStiffness], ['loadSensitivity', c.loadSensitivity], ['curvature', c.curvature], ['looseSurfaceGrip', c.looseSurfaceGrip]] as const) {
    if (!(v > 0 && v < 3)) throw new Error(`Hamur "${c.name}": ${k} (0, 3) aralığında olmalı (${v})`);
  }
}
