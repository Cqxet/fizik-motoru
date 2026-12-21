/**
 * Garaj ve kurulum kaydı (Aşama 8): sürümlü JSON.
 *
 * Kayıt biçimi `schemaVersion: 1`. Okurken:
 *  - Sürüm veya temel yapı yanlışsa `SaveFormatError` atılır (kayıt
 *    yüklenmez; mevcut garaj korunur).
 *  - Katalogda artık olmayan parçalar, bilinmeyen temel araçlar ve geçersiz
 *    ayar alanları ATILIR ve her biri `warnings` listesinde yazılır. Böylece
 *    katalog değişse bile eski kayıt açılır, ama sessizce değil.
 *  - Envanter takılı parçalardan az olamaz; eksikse takılı sayıya
 *    tamamlanır ve uyarı verilir (kayıt elle düzenlenmişse).
 * Gelecek sürümler için `migrations` tablosu: sürüm n → n+1 dönüştürücüsü.
 */
import { buildVehicle, IncompatibleBuildError, SETUP_KEYS, type SetupProfile } from '@ccs/tuning-system';
import { pruneSetup, type GarageContext, type GarageState, type SavedBuild } from './garage.ts';

export const SAVE_SCHEMA_VERSION = 1;

export class SaveFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SaveFormatError';
  }
}

export interface ParseResult<T> {
  readonly value: T;
  readonly warnings: readonly string[];
}

/** Sürüm n kaydını n+1'e çeviren işlevler (şimdilik yok). */
const migrations: Record<number, (raw: Record<string, unknown>) => Record<string, unknown>> = {};

function isObj(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x);
}

function migrate(raw: Record<string, unknown>, what: string): Record<string, unknown> {
  let v = raw['schemaVersion'];
  if (typeof v !== 'number' || !Number.isInteger(v)) throw new SaveFormatError(`${what}: schemaVersion yok veya tamsayı değil.`);
  if (v > SAVE_SCHEMA_VERSION) throw new SaveFormatError(`${what}: kayıt daha yeni bir sürümden (${v}); bu sürüm ${SAVE_SCHEMA_VERSION}'e kadar okur.`);
  let cur = raw;
  while (v < SAVE_SCHEMA_VERSION) {
    const m = migrations[v];
    if (!m) throw new SaveFormatError(`${what}: sürüm ${v} için dönüştürücü yok.`);
    cur = m(cur);
    v++;
  }
  return cur;
}

export function serializeGarage(state: GarageState): string {
  return JSON.stringify(state, null, 2);
}

export function serializeBuild(build: SavedBuild): string {
  return JSON.stringify(build, null, 2);
}

function parseSetup(raw: unknown, path: string, warnings: string[]): SetupProfile {
  const empty: SetupProfile = { schemaVersion: 1, name: 'Seri', front: {}, rear: {} };
  if (!isObj(raw)) { warnings.push(`${path}: ayar okunamadı, seri ayara dönüldü.`); return empty; }
  if (raw['schemaVersion'] !== 1) { warnings.push(`${path}: ayar sürümü desteklenmiyor, seri ayara dönüldü.`); return empty; }
  const axle = (name: 'front' | 'rear'): Record<string, number> => {
    const a = raw[name];
    const out: Record<string, number> = {};
    if (!isObj(a)) return out;
    for (const [k, v] of Object.entries(a)) {
      if (!(SETUP_KEYS as readonly string[]).includes(k)) { warnings.push(`${path}.${name}.${k}: bilinmeyen ayar atıldı.`); continue; }
      if (typeof v !== 'number' || !Number.isFinite(v)) { warnings.push(`${path}.${name}.${k}: sayı değil, atıldı.`); continue; }
      out[k] = v;
    }
    return out;
  };
  return { schemaVersion: 1, name: typeof raw['name'] === 'string' ? raw['name'] : 'Ayar', front: axle('front'), rear: axle('rear') };
}

function parseBuildRaw(raw: unknown, ctx: GarageContext, path: string, warnings: string[]): SavedBuild | null {
  if (!isObj(raw)) throw new SaveFormatError(`${path}: nesne değil.`);
  const r = migrate(raw, path);
  const id = r['id'], name = r['name'], baseId = r['baseVehicleId'], parts = r['parts'];
  if (typeof id !== 'string' || !id) throw new SaveFormatError(`${path}.id: metin olmalı.`);
  if (typeof baseId !== 'string') throw new SaveFormatError(`${path}.baseVehicleId: metin olmalı.`);
  if (!Array.isArray(parts) || parts.some((p) => typeof p !== 'string')) throw new SaveFormatError(`${path}.parts: metin dizisi olmalı.`);
  const base = ctx.bases.get(baseId);
  if (!base) { warnings.push(`${path}: bilinmeyen temel araç "${baseId}", kurulum atıldı.`); return null; }
  const known: string[] = [];
  for (const p of parts as string[]) {
    if (ctx.catalog.has(p)) known.push(p);
    else warnings.push(`${path}: katalogda olmayan parça "${p}" atıldı.`);
  }
  let setup = parseSetup(r['setup'], `${path}.setup`, warnings);
  let build;
  try {
    build = buildVehicle(base, known.map((p) => ctx.catalog.get(p)!));
  } catch (e) {
    if (!(e instanceof IncompatibleBuildError)) throw e;
    warnings.push(`${path}: parçalar uyumsuz (${e.issues.map((i) => i.message).join('; ')}); parçalar söküldü.`);
    known.length = 0;
    build = buildVehicle(base, []);
  }
  const pr = pruneSetup(setup, build);
  for (const d of pr.dropped) warnings.push(`${path}.setup.${d}: bu kurulumda geçersiz, atıldı.`);
  setup = pr.setup;
  return { schemaVersion: 1, id, name: typeof name === 'string' && name.trim() ? name : id, baseVehicleId: baseId, parts: known, setup };
}

/** Tek kurulum (paylaşım için) okur. */
export function parseBuild(text: string, ctx: GarageContext): ParseResult<SavedBuild> {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { throw new SaveFormatError('JSON okunamadı.'); }
  const warnings: string[] = [];
  const b = parseBuildRaw(raw, ctx, 'kurulum', warnings);
  if (!b) throw new SaveFormatError(warnings.join(' '));
  return { value: b, warnings };
}

/** Garaj kaydını okur. */
export function parseGarage(text: string, ctx: GarageContext): ParseResult<GarageState> {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { throw new SaveFormatError('JSON okunamadı.'); }
  if (!isObj(raw)) throw new SaveFormatError('garaj: nesne değil.');
  const r = migrate(raw, 'garaj');
  const warnings: string[] = [];
  const budget = r['budgetEur'];
  if (typeof budget !== 'number' || !Number.isFinite(budget) || budget < 0) throw new SaveFormatError('garaj.budgetEur: negatif olmayan sayı olmalı.');
  const invRaw = r['inventory'];
  if (!isObj(invRaw)) throw new SaveFormatError('garaj.inventory: nesne olmalı.');
  const inventory: Record<string, number> = {};
  for (const [k, v] of Object.entries(invRaw)) {
    if (!ctx.catalog.has(k)) { warnings.push(`envanter: katalogda olmayan parça "${k}" atıldı.`); continue; }
    if (typeof v !== 'number' || !Number.isInteger(v) || v < 0) throw new SaveFormatError(`garaj.inventory.${k}: negatif olmayan tamsayı olmalı.`);
    if (v > 0) inventory[k] = v;
  }
  const buildsRaw = r['builds'];
  if (!Array.isArray(buildsRaw)) throw new SaveFormatError('garaj.builds: dizi olmalı.');
  const builds: SavedBuild[] = [];
  const ids = new Set<string>();
  buildsRaw.forEach((b, i) => {
    const sb = parseBuildRaw(b, ctx, `kurulum[${i}]`, warnings);
    if (!sb) return;
    if (ids.has(sb.id)) throw new SaveFormatError(`kurulum[${i}].id tekrarlanıyor: ${sb.id}`);
    ids.add(sb.id);
    builds.push(sb);
  });
  if (builds.length === 0) throw new SaveFormatError('garaj: geçerli kurulum yok.');
  // Envanter takılı parçalardan az olamaz.
  const installed = new Map<string, number>();
  for (const b of builds) for (const p of b.parts) installed.set(p, (installed.get(p) ?? 0) + 1);
  for (const [p, n] of installed) {
    if ((inventory[p] ?? 0) < n) {
      warnings.push(`envanter: "${p}" takılı ${n} adet ama envanterde ${inventory[p] ?? 0}; ${n}'e tamamlandı.`);
      inventory[p] = n;
    }
  }
  const active = r['activeBuildId'];
  const activeBuildId = typeof active === 'string' && ids.has(active) ? active : builds[0]!.id;
  return { value: { schemaVersion: 1, budgetEur: budget, inventory, builds, activeBuildId }, warnings };
}
