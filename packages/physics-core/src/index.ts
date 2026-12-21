/**
 * @ccs/physics-core — genel giriş noktası.
 *
 * Aşama 1 itibarıyla: matematik, rijit cisim, kütle özellikleri, sabit adım,
 * ADD entegratörleri ve simülasyon dünyası. Araç alt sistemleri (motor,
 * lastik, süspansiyon…) sonraki aşamalarda eklenecek.
 */
export * from './diagnostics/invariants.ts';
export * from './constants.ts';

export { Vec3 } from './math/vec3.ts';
export { Quat } from './math/quat.ts';
export { Mat3 } from './math/mat3.ts';
export { symmetricEigen, type SymmetricEigen } from './math/eigen.ts';

export {
  composeMassProperties,
  addParallelAxisTerm,
  pointMassInertia,
  solidBoxInertia,
  solidCylinderYInertia,
  thinRingYInertia,
  validateInertiaTensor,
  type MassElement,
  type MassProperties,
  type InertiaIssue,
} from './rigid-body/mass-properties.ts';
export { RigidBody, RIGID_BODY_STATE_SIZE, type RotationIntegrator } from './rigid-body/rigid-body.ts';

export { FixedStepClock } from './integration/fixed-step-clock.ts';
export {
  ExplicitEuler,
  RungeKutta4,
  SymplecticEuler,
  type Derivative,
  type Acceleration,
} from './integration/ode.ts';

export {
  World,
  type WorldOptions,
  type ForceGenerator,
  type InvariantPolicy,
  type AdvanceResult,
} from './simulation/world.ts';
