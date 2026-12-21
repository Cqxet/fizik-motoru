/**
 * @ccs/tuning-system — modifiye sistemi (Aşama 5) ve ayar profilleri (Aşama 8).
 * Temel araç + takılı parçalar → physics-core VehicleParams; ayar profili →
 * donanımın izin verdiği sınırlar içinde parametre seçimi.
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
export { InvalidSetupError, SETUP_KEYS, applySetup, currentSetup, emptySetup, rangeSteps, snapToRange, validateSetup } from './setup.ts';
export type { AxleSetup, SetupIssue, SetupKey, SetupProfile } from './setup.ts';
export { DISCIPLINES, DISCIPLINE_NAMES, describeAdjustability, disciplinePreset } from './presets.ts';
export type { DisciplineId, DisciplinePreset } from './presets.ts';
