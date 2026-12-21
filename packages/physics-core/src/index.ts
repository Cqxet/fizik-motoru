/**
 * @ccs/physics-core — genel giriş noktası.
 *
 * Aşama 0 itibarıyla yalnızca sayısal tanılama araçları vardır.
 * Matematik, rijit cisim, entegrasyon ve diğer alt sistemler sonraki
 * aşamalarda eklenecek (bkz. docs/architecture/README.md).
 */
export {
  PhysicsInvariantError,
  assertFinite,
  assertAllFinite,
  assertInRange,
  assertPositive,
  assertNonNegative,
} from './diagnostics/invariants.ts';
export type { InvariantKind } from './diagnostics/invariants.ts';
