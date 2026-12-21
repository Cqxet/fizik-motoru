/**
 * @ccs/tuning-system — modifiye sistemi (Aşama 5).
 * Temel araç + takılı parçalar → physics-core VehicleParams.
 */
export {
  CORNER_NAMES,
  IncompatibleBuildError,
  buildVehicle,
  toMassElement,
  validateBaseVehicle,
  wheelElementName,
} from './build.ts';
export type { BaseVehicle, BuildReport, BuildResult } from './build.ts';
export { checkCompatibility } from './compatibility.ts';
export type { CompatibilityIssue } from './compatibility.ts';
