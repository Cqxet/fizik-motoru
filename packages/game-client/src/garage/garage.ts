/**
 * Garaj (Aşama 8): bütçe, parça envanteri, araç kurulumları ve ayar
 * profilleri. Saf mantık katmanıdır; arayüz (garage-page.ts) yalnızca bu
 * işlevleri çağırır. Bütün işlemler durumu DEĞİŞTİRMEZ, yenisini döndürür;
 * kural ihlalinde `GarageError` atar (ileti Türkçe, arayüzde gösterilir).
 *
 * Oyun kuralları (fizik değil; R14):
 *  - Parça satın alınınca envantere girer (aynı parçadan birden çok olabilir).
 *  - Bir parça yalnızca envanterde boşta kopyası varsa bir kuruluma takılır.
 *    Aynı yuvadaki eski parça sökülüp envantere döner.
 *  - Boştaki parça satın alma fiyatının RESALE_FRACTION katına satılır.
 *  - Fiyatı olmayan parça satın alınamaz.
 * Fiziksel tutarlılık (yuva, gerektirme, çakışma, aynı parametreyi iki
 * parçanın değiştirmesi, ayar aralıkları) tuning-system'de denetlenir.
 */
import type { VehicleParams } from '@ccs/physics-core';
import {
  IncompatibleBuildError,
  applySetup,
  buildVehicle,
  emptySetup,
  validateSetup,
  type AxleSetup,
  type BaseVehicle,
  type BuildResult,
  type SetupProfile,
} from '@ccs/tuning-system';
import type { PartDefinition } from '@ccs/vehicle-data';

export const RESALE_FRACTION = 0.6;
export const DEFAULT_START_BUDGET_EUR = 8000;

export interface SavedBuild {
  readonly schemaVersion: 1;
  readonly id: string;
  readonly name: string;
  readonly baseVehicleId: string;
  /** Takılı parça kimlikleri (takılma sırası). */
  readonly parts: readonly string[];
  readonly setup: SetupProfile;
}

export interface GarageState {
  readonly schemaVersion: 1;
  readonly budgetEur: number;
  /** Sahip olunan parça adetleri (takılı olanlar dahil). */
  readonly inventory: Readonly<Record<string, number>>;
  readonly builds: readonly SavedBuild[];
  readonly activeBuildId: string | null;
}

export interface GarageContext {
  readonly catalog: ReadonlyMap<string, PartDefinition>;
  readonly bases: ReadonlyMap<string, BaseVehicle>;
}

export class GarageError extends Error {
  readonly details: readonly string[];
  constructor(message: string, details: readonly string[] = []) {
    super(details.length > 0 ? `${message}\n${details.map((d) => `- ${d}`).join('\n')}` : message);
    this.name = 'GarageError';
    this.details = details;
  }
}

export function makeContext(catalog: readonly PartDefinition[], bases: readonly BaseVehicle[]): GarageContext {
  return { catalog: new Map(catalog.map((p) => [p.id, p])), bases: new Map(bases.map((b) => [b.id, b])) };
}

export function partPrice(part: PartDefinition): number | null {
  const p = part.game?.priceEur?.value;
  return typeof p === 'number' && Number.isFinite(p) && p >= 0 ? p : null;
}

/** Yeni garaj: her temel araç için seri bir kurulum. */
export function newGarage(ctx: GarageContext, budgetEur = DEFAULT_START_BUDGET_EUR): GarageState {
  const builds = [...ctx.bases.values()].map((b, i): SavedBuild => ({
    schemaVersion: 1, id: `build-${i + 1}`, name: `${b.params.name} (seri)`, baseVehicleId: b.id, parts: [], setup: emptySetup('Seri'),
  }));
  return { schemaVersion: 1, budgetEur, inventory: {}, builds, activeBuildId: builds[0]?.id ?? null };
}

// ------------------------------------------------------------- sorgular

export function ownedCount(state: GarageState, partId: string): number {
  return state.inventory[partId] ?? 0;
}

export function installedCount(state: GarageState, partId: string): number {
  return state.builds.reduce((n, b) => n + b.parts.filter((p) => p === partId).length, 0);
}

export function availableCount(state: GarageState, partId: string): number {
  return ownedCount(state, partId) - installedCount(state, partId);
}

export function findBuild(state: GarageState, buildId: string): SavedBuild {
  const b = state.builds.find((x) => x.id === buildId);
  if (!b) throw new GarageError(`Kurulum bulunamadı: ${buildId}`);
  return b;
}

function getPart(ctx: GarageContext, partId: string): PartDefinition {
  const p = ctx.catalog.get(partId);
  if (!p) throw new GarageError(`Katalogda böyle bir parça yok: ${partId}`);
  return p;
}

function getBase(ctx: GarageContext, id: string): BaseVehicle {
  const b = ctx.bases.get(id);
  if (!b) throw new GarageError(`Bilinmeyen temel araç: ${id}`);
  return b;
}

/** Kurulumu fizik parametrelerine çevirir (parçalar + ayar). */
export function resolveBuild(saved: SavedBuild, ctx: GarageContext): { build: BuildResult; params: VehicleParams } {
  const base = getBase(ctx, saved.baseVehicleId);
  const parts = saved.parts.map((id) => getPart(ctx, id));
  try {
    const build = buildVehicle(base, parts);
    return { build, params: applySetup(build, saved.setup) };
  } catch (e) {
    if (e instanceof IncompatibleBuildError) throw new GarageError('Kurulum uyumsuz.', e.issues.map((i) => i.message));
    throw e;
  }
}

// ---------------------------------------------------------- ekonomi

export function buyPart(state: GarageState, ctx: GarageContext, partId: string): GarageState {
  const part = getPart(ctx, partId);
  const price = partPrice(part);
  if (price === null) throw new GarageError(`${part.name} satılık değil.`);
  if (price > state.budgetEur + 1e-9) throw new GarageError(`Bütçe yetmiyor: ${part.name} ${price} €, bütçe ${state.budgetEur} €.`);
  return { ...state, budgetEur: state.budgetEur - price, inventory: { ...state.inventory, [partId]: ownedCount(state, partId) + 1 } };
}

export function sellPart(state: GarageState, ctx: GarageContext, partId: string): GarageState {
  const part = getPart(ctx, partId);
  if (availableCount(state, partId) < 1) throw new GarageError(`${part.name}: boşta parça yok (takılı olanı önce sökün).`);
  const refund = (partPrice(part) ?? 0) * RESALE_FRACTION;
  const n = ownedCount(state, partId) - 1;
  const inventory = { ...state.inventory };
  if (n > 0) inventory[partId] = n; else delete inventory[partId];
  return { ...state, budgetEur: state.budgetEur + refund, inventory };
}

// ---------------------------------------------------------- kurulum

function replaceBuild(state: GarageState, build: SavedBuild): GarageState {
  return { ...state, builds: state.builds.map((b) => (b.id === build.id ? build : b)) };
}

/**
 * Ayarın, kurulumun yeni ayar olanaklarında artık geçerli olmayan alanlarını
 * çıkarır (ör. coilover sökülünce sürüş yüksekliği). Çıkarılanları döndürür.
 */
export function pruneSetup(setup: SetupProfile, build: BuildResult): { setup: SetupProfile; dropped: string[] } {
  const dropped: string[] = [];
  const axle = (name: 'front' | 'rear'): AxleSetup => {
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(setup[name])) {
      if (v === undefined) continue;
      const trial: SetupProfile = { ...emptySetup(), [name]: { [k]: v } };
      if (validateSetup(trial, build.adjustability).length === 0) out[k] = v as number;
      else dropped.push(`${name}.${k}`);
    }
    return out as AxleSetup;
  };
  return { setup: { ...setup, front: axle('front'), rear: axle('rear') }, dropped };
}

export interface InstallResult {
  readonly state: GarageState;
  /** Aynı yuvadan sökülen parça (envantere döndü). */
  readonly replaced: string | null;
  /** Artık geçerli olmayan ayar alanları (çıkarıldı). */
  readonly droppedSetup: readonly string[];
}

function rebuild(state: GarageState, ctx: GarageContext, saved: SavedBuild, parts: string[]): { state: GarageState; droppedSetup: string[] } {
  const base = getBase(ctx, saved.baseVehicleId);
  let build: BuildResult;
  try {
    build = buildVehicle(base, parts.map((id) => getPart(ctx, id)));
  } catch (e) {
    if (e instanceof IncompatibleBuildError) throw new GarageError('Bu değişiklik kurulumu uyumsuz yapar.', e.issues.map((i) => i.message));
    throw e;
  }
  const { setup, dropped } = pruneSetup(saved.setup, build);
  return { state: replaceBuild(state, { ...saved, parts, setup }), droppedSetup: dropped };
}

export function installPart(state: GarageState, ctx: GarageContext, buildId: string, partId: string): InstallResult {
  const saved = findBuild(state, buildId);
  const part = getPart(ctx, partId);
  if (saved.parts.includes(partId)) throw new GarageError(`${part.name} bu kurulumda zaten takılı.`);
  if (availableCount(state, partId) < 1) throw new GarageError(`${part.name}: envanterde boşta parça yok.`);
  const old = saved.parts.find((id) => ctx.catalog.get(id)?.slot === part.slot) ?? null;
  const parts = [...saved.parts.filter((id) => id !== old), partId];
  const r = rebuild(state, ctx, saved, parts);
  return { state: r.state, replaced: old, droppedSetup: r.droppedSetup };
}

export function removePart(state: GarageState, ctx: GarageContext, buildId: string, partId: string): InstallResult {
  const saved = findBuild(state, buildId);
  if (!saved.parts.includes(partId)) throw new GarageError(`Parça bu kurulumda takılı değil: ${partId}`);
  const r = rebuild(state, ctx, saved, saved.parts.filter((id) => id !== partId));
  return { state: r.state, replaced: null, droppedSetup: r.droppedSetup };
}

export function setSetup(state: GarageState, ctx: GarageContext, buildId: string, setup: SetupProfile): GarageState {
  const saved = findBuild(state, buildId);
  const { build } = resolveBuild({ ...saved, setup: emptySetup() }, ctx);
  const issues = validateSetup(setup, build.adjustability);
  if (issues.length > 0) throw new GarageError('Ayar geçersiz.', issues.map((i) => `${i.path}: ${i.message}`));
  return replaceBuild(state, { ...saved, setup });
}

function nextBuildId(state: GarageState): string {
  let n = state.builds.length + 1;
  const ids = new Set(state.builds.map((b) => b.id));
  while (ids.has(`build-${n}`)) n++;
  return `build-${n}`;
}

export function createBuild(state: GarageState, ctx: GarageContext, baseVehicleId: string, name: string): GarageState {
  const base = getBase(ctx, baseVehicleId);
  const build: SavedBuild = { schemaVersion: 1, id: nextBuildId(state), name: name.trim() || base.params.name, baseVehicleId, parts: [], setup: emptySetup('Seri') };
  return { ...state, builds: [...state.builds, build], activeBuildId: build.id };
}

/**
 * Kurulumu kopyalar. Kopyanın parçaları ayrıca envanterden karşılanmalı;
 * boşta kopyası olmayan parçalar kopyaya takılmaz ve listelenir.
 */
export function duplicateBuild(state: GarageState, buildId: string, name?: string): { state: GarageState; skippedParts: string[] } {
  const src = findBuild(state, buildId);
  const parts: string[] = [], skipped: string[] = [];
  const use = new Map<string, number>();
  for (const id of src.parts) {
    const n = use.get(id) ?? 0;
    if (availableCount(state, id) - n >= 1) { parts.push(id); use.set(id, n + 1); } else skipped.push(id);
  }
  const copy: SavedBuild = { ...src, id: nextBuildId(state), name: name ?? `${src.name} (kopya)`, parts, setup: skipped.length > 0 ? emptySetup(src.setup.name) : src.setup };
  return { state: { ...state, builds: [...state.builds, copy], activeBuildId: copy.id }, skippedParts: skipped };
}

export function renameBuild(state: GarageState, buildId: string, name: string): GarageState {
  const b = findBuild(state, buildId);
  if (!name.trim()) throw new GarageError('Kurulum adı boş olamaz.');
  return replaceBuild(state, { ...b, name: name.trim() });
}

/** Kurulumu siler; takılı parçalar envanterde kalır (boşa çıkar). */
export function deleteBuild(state: GarageState, buildId: string): GarageState {
  findBuild(state, buildId);
  if (state.builds.length <= 1) throw new GarageError('Son kurulum silinemez.');
  const builds = state.builds.filter((b) => b.id !== buildId);
  return { ...state, builds, activeBuildId: state.activeBuildId === buildId ? builds[0]!.id : state.activeBuildId };
}

export function setActiveBuild(state: GarageState, buildId: string): GarageState {
  findBuild(state, buildId);
  return { ...state, activeBuildId: buildId };
}
