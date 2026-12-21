/**
 * @ccs/vehicle-data — genel giriş noktası.
 *
 * Veri kaynağı (provenance) modeli ve doğrulayıcısı (Aşama 0); modifiye
 * parçası şeması (Aşama 5).
 */
export {
  PROVENANCES,
  isSourced,
  validateProvenance,
  summarizeProvenance,
} from './schemas/provenance.ts';
export type {
  Provenance,
  SourceRef,
  Sourced,
  ProvenanceIssue,
  ProvenanceSummary,
} from './schemas/provenance.ts';
export { PART_CATEGORIES, validatePart } from './schemas/part.ts';
export type { Axle, Vec3Tuple, PartCategory, SourcedMassElement, PartEffect, PartDefinition } from './schemas/part.ts';
