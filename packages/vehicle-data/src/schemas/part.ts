/**
 * Modifiye parçası şeması — MASTER_PROMPT §9, §2.1, requirements-review R14.
 *
 * Bir parça üç şey taşır:
 *  1. Kütle: eklediği kütle elemanları ve araçtan kaldırdığı temel elemanlar
 *     (adlarıyla). Toplam kütle, kütle merkezi ve atalet tensörü parça
 *     takılıp söküldükçe tam olarak yeniden hesaplanır (tuning-system).
 *  2. Fiziksel etkiler: fizik çekirdeğinin bir parametresini değiştiren,
 *     MODELLENMİŞ etki türleri. Etkisi henüz modellenmemiş bir özellik
 *     `notModeled` olarak açıkça yazılır; parça o özelliği varmış gibi
 *     sunulmaz (§2.1).
 *  3. Uyumluluk ve oyun verisi: etiketler, gerektirdiği ve çakıştığı
 *     parçalar; fiyat. Bunlar fizik çekirdeğine hiç gitmez (R14).
 *
 * Bütün fiziksel sayılar `Sourced` kayıtlarıdır (provenance.ts) ve SI'dır.
 */
import { validateProvenance, type ProvenanceIssue, type Sourced } from './provenance.ts';

export type Axle = 'front' | 'rear';
export type Vec3Tuple = readonly [number, number, number];

export const PART_CATEGORIES = ['engine', 'drivetrain', 'suspension', 'wheels-tires', 'brakes', 'aero', 'chassis'] as const;
export type PartCategory = (typeof PART_CATEGORIES)[number];

/**
 * Kaynaklı kütle elemanı. Atalet tensörü, elemanın kendi kütle merkezi
 * etrafında ve araç referans eksenlerinde köşegen olarak verilir (Ixx, Iyy,
 * Izz). Noktasal kütle için [0, 0, 0].
 */
export interface SourcedMassElement {
  readonly name: string;
  readonly mass: Sourced;
  /** Araç referans çerçevesinde (ISO 8855: x ileri, y sola, z yukarı), m. */
  readonly centerOfMass: Sourced<Vec3Tuple>;
  readonly inertiaDiagonal: Sourced<Vec3Tuple>;
}

/** Fizik çekirdeğindeki karşılığı olan, modellenmiş etki türleri. */
export type PartEffect =
  /**
   * Yay değişimi (aksın iki köşesi). Yayın kendisinin sabiti; hareket oranı
   * süspansiyon geometrisidir ve değişmez. `rideHeightChange`: takıldığı
   * andaki toplam kütleyle statik sürüş yüksekliğinin tasarım yüksekliğine
   * göre değişimi (negatif: alçalır). Yay değiştirilmeyen akslarda ön yük
   * sabit kalır; bu yüzden eklenen kütle aracı alçaltır.
   */
  | { readonly kind: 'spring'; readonly axle: Axle; readonly rate: Sourced; readonly rideHeightChange: Sourced }
  /** Amortisör (milde katsayılar; hareket oranı geometriden). */
  | {
      readonly kind: 'damper'; readonly axle: Axle;
      readonly bumpSlow: Sourced; readonly bumpFast: Sourced;
      readonly reboundSlow: Sourced; readonly reboundFast: Sourced; readonly kneeSpeed: Sourced;
    }
  /** Viraj demiri rijitliği, tekerlekte (N/m sol-sağ sıkışma farkı başına). */
  | { readonly kind: 'antiRollBar'; readonly axle: Axle; readonly rate: Sourced }
  /**
   * Köşe başına tekerlek takımı (jant + lastik): kütle ve dönme ataleti.
   * Temel araçtaki `wheel-FL` … `wheel-RR` kütle elemanlarının ve köşe asılı
   * olmayan kütlesinin yerini alır (aradaki fark eklenir/çıkarılır).
   */
  | { readonly kind: 'wheel'; readonly axle: Axle; readonly mass: Sourced; readonly spinInertia: Sourced }
  /** Aerodinamik eleman ekler (aero.ts AeroElement ile aynı anlam). */
  | {
      readonly kind: 'aeroElement'; readonly name: string; readonly position: Sourced<Vec3Tuple>;
      readonly dragArea: Sourced; readonly downforceArea: Sourced; readonly sideForceSlopeArea: Sourced;
    }
  /** Son çevrim (diferansiyel) oranı, arka aks. */
  | { readonly kind: 'finalDrive'; readonly ratio: Sourced }
  /**
   * Parçanın henüz modellenmemiş bir etkisi. Kurulum raporunda listelenir;
   * parça bu etkiyi varmış gibi sunmaz.
   */
  | { readonly kind: 'notModeled'; readonly description: string };

export interface PartDefinition {
  readonly schemaVersion: 1;
  /** Benzersiz kimlik (ör. "coilover-generic-a"). */
  readonly id: string;
  readonly name: string;
  readonly category: PartCategory;
  /** Takıldığı yuva; bir yuvaya aynı anda tek parça takılır. */
  readonly slot: string;
  readonly massAdded: readonly SourcedMassElement[];
  /** Kaldırdığı temel araç kütle elemanlarının adları. */
  readonly massRemoved: readonly string[];
  readonly effects: readonly PartEffect[];
  readonly compatibility: {
    /** Bu parçanın taşıdığı etiketler (diğer parçaların requires/conflicts listeleri için). */
    readonly tags: readonly string[];
    /** Takılı olması gereken parça kimlikleri veya etiketleri (her biri ayrı ayrı). */
    readonly requires: readonly string[];
    /** Takılı olmaması gereken parça kimlikleri veya etiketleri. */
    readonly conflicts: readonly string[];
  };
  /** Oyun verisi; fizik çekirdeğine gitmez (R14). */
  readonly game?: { readonly priceEur?: Sourced };
}

const BARE_NUMBER_OK = new Set(['schemaVersion']);

/**
 * Parçayı doğrular: kaynak kuralları (çıplak sayı yok, bilinmeyen kaynak yok)
 * ve yapısal kurallar (kimlik, kütle > 0, etkilerde mantıklı aralıklar).
 */
export function validatePart(part: PartDefinition, knownSources: ReadonlySet<string>): ProvenanceIssue[] {
  const issues: ProvenanceIssue[] = [...validateProvenance(part, knownSources, { allowBareNumbersAt: BARE_NUMBER_OK })];
  const push = (path: string, message: string): void => { issues.push({ path, message }); };
  if (part.schemaVersion !== 1) push('schemaVersion', 'desteklenen sürüm 1');
  if (!part.id.trim()) push('id', 'boş olamaz');
  if (!part.slot.trim()) push('slot', 'boş olamaz');
  if (!(PART_CATEGORIES as readonly string[]).includes(part.category)) push('category', `bilinmeyen kategori: ${part.category}`);
  part.massAdded.forEach((m, i) => {
    if (!(m.mass.value > 0)) push(`massAdded[${i}].mass`, 'kütle kesin pozitif olmalı');
    if (m.inertiaDiagonal.value.some((v) => v < 0)) push(`massAdded[${i}].inertiaDiagonal`, 'atalet negatif olamaz');
    if (!m.name.trim()) push(`massAdded[${i}].name`, 'boş olamaz');
  });
  part.effects.forEach((e, i) => {
    const p = `effects[${i}]`;
    switch (e.kind) {
      case 'spring':
        if (!(e.rate.value > 0)) push(`${p}.rate`, 'yay sabiti kesin pozitif olmalı');
        break;
      case 'damper':
        for (const k of ['bumpSlow', 'bumpFast', 'reboundSlow', 'reboundFast'] as const) if (!(e[k].value >= 0)) push(`${p}.${k}`, 'negatif olamaz');
        if (!(e.kneeSpeed.value > 0)) push(`${p}.kneeSpeed`, 'kesin pozitif olmalı');
        break;
      case 'antiRollBar':
        if (!(e.rate.value >= 0)) push(`${p}.rate`, 'negatif olamaz');
        break;
      case 'wheel':
        if (!(e.mass.value > 0)) push(`${p}.mass`, 'kesin pozitif olmalı');
        if (!(e.spinInertia.value > 0)) push(`${p}.spinInertia`, 'kesin pozitif olmalı');
        break;
      case 'aeroElement':
        if (!(e.dragArea.value >= 0)) push(`${p}.dragArea`, 'negatif olamaz');
        break;
      case 'finalDrive':
        if (!(e.ratio.value > 0)) push(`${p}.ratio`, 'kesin pozitif olmalı');
        break;
      case 'notModeled':
        if (!e.description.trim()) push(`${p}.description`, 'açıklama zorunlu');
        break;
    }
  });
  return issues;
}
