/**
 * @ccs/vehicle-data — genel giriş noktası.
 *
 * Aşama 0: yalnızca veri kaynağı (provenance) modeli ve doğrulayıcısı.
 * BMW E46 M3 verisi Aşama 5'te, kaynak araştırmasıyla birlikte eklenecek.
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
