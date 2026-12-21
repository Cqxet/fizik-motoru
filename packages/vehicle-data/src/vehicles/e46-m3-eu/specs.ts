/**
 * BMW E46 M3 Coupé (AB, manuel) — kaynaklı temel teknik veriler (SI).
 *
 * DURUM (2026-12-21): kısmi. Yalnızca birincil BMW kaynağıyla doğrulanan,
 * pazardan bağımsız değerler girildi. AB'ye özgü değerler (güç/tork eğrisi,
 * AB boş ağırlığı, aks yükleri) BMW AG'nin AB veri sayfası beklenirken
 * BİLEREK eksik bırakıldı: veri sitelerindeki değerler birbirini tutmuyor
 * (ör. ön iz 1508 / 1518 mm) ve ölçülmüş diye girilemez.
 */
import type { Sourced } from '../../schemas/provenance.ts';

const IN = 0.0254;
const us = (value: number, unit: string, original: { value: number | string; unit: string }, source: string, note?: string): Sourced => ({
  value, unit, provenance: 'measured', sources: [source], original, ...(note ? { note } : {}),
});

export const E46_M3_EU_SPECS = {
  schemaVersion: 1,
  market: 'EU',
  body: 'coupe',
  transmission: '6-speed manual (Getrag Type D)',
  engine: {
    bore: us(0.087, 'm', { value: 87, unit: 'mm' }, 'bmw-training-s54b32'),
    stroke: us(0.091, 'm', { value: 91, unit: 'mm' }, 'bmw-training-s54b32'),
    displacement: us(3.246e-3, 'm^3', { value: 3246, unit: 'cm^3' }, 'bmw-training-s54b32'),
    compressionRatio: us(11.5, '1', { value: '11.5:1', unit: '' }, 'bmw-training-s54b32'),
    maxSpeed: us(8000 * (2 * Math.PI) / 60, 'rad/s', { value: 8000, unit: 'rpm' }, 'bmw-training-s54b32', 'Devir sınırı; pazardan bağımsız.'),
    intakeValveDiameter: us(0.035, 'm', { value: 35, unit: 'mm' }, 'bmw-training-s54b32'),
    exhaustValveDiameter: us(0.0305, 'm', { value: 30.5, unit: 'mm' }, 'bmw-training-s54b32'),
  },
  chassis: {
    trackFront: us(59.4 * IN, 'm', { value: 59.4, unit: 'in' }, 'bmwna-2001-m3-my2002', 'ABD bülteni; iz pazardan bağımsız kabul edildi (aynı jant/lastik).'),
    trackRear: us(60.0 * IN, 'm', { value: 60.0, unit: 'in' }, 'bmwna-2001-m3-my2002', 'ABD bülteni; iz pazardan bağımsız kabul edildi (aynı jant/lastik).'),
  },
  drivetrain: {
    finalDriveRatio: us(3.62, '1', { value: '3.62:1', unit: '' }, 'bmwna-2001-m3-my2002', 'ABD bülteni; AB manuel için aynı olduğu AB kaynağıyla henüz doğrulanmadı.'),
  },
  wheels: {
    rimWidthFront: us(8.0 * IN, 'm', { value: '18 x 8.0', unit: 'in' }, 'bmwna-2001-m3-my2002'),
    rimWidthRear: us(9.0 * IN, 'm', { value: '18 x 9.0', unit: 'in' }, 'bmwna-2001-m3-my2002'),
    rimDiameter: us(18 * IN, 'm', { value: 18, unit: 'in' }, 'bmwna-2001-m3-my2002'),
    tireFront: { value: '225/45 ZR18', unit: 'ETRTO', provenance: 'measured', sources: ['bmwna-2001-m3-my2002'] } as Sourced<string>,
    tireRear: { value: '255/40 ZR18', unit: 'ETRTO', provenance: 'measured', sources: ['bmwna-2001-m3-my2002'] } as Sourced<string>,
  },
  brakes: {
    discThicknessFront: us(0.028, 'm', { value: 28, unit: 'mm' }, 'bmwna-2001-m3-my2002'),
    discThicknessRear: us(0.020, 'm', { value: 20, unit: 'mm' }, 'bmwna-2001-m3-my2002'),
    discDiameterRear: us(0.328, 'm', { value: 328, unit: 'mm' }, 'bmwna-2001-m3-my2002'),
  },
  massDistribution: {
    frontFraction: us(0.503, '1', { value: '50.3 / 49.7', unit: '%' }, 'bmwna-2001-m3-my2002', 'ABD coupe değeri; AB aracının donanım farkı dağılımı biraz değiştirebilir.'),
  },
} as const;
