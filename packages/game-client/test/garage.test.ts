/**
 * Garaj mantığı ve kayıt biçimi (Aşama 8): bütçe, envanter, tak/sök,
 * ayarların parça değişiminde ayıklanması, sürümlü JSON.
 */
import { describe, expect, it } from 'vitest';
import { E46_M3_CATALOG, e46M3EuModel } from '@ccs/vehicle-data';
import { emptySetup, type BaseVehicle } from '@ccs/tuning-system';
import {
  GarageError,
  RESALE_FRACTION,
  availableCount,
  buyPart,
  createBuild,
  deleteBuild,
  duplicateBuild,
  findBuild,
  installPart,
  installedCount,
  makeContext,
  newGarage,
  removePart,
  renameBuild,
  resolveBuild,
  sellPart,
  setSetup,
  type GarageState,
} from '../src/garage/garage.ts';
import { SaveFormatError, parseBuild, parseGarage, serializeBuild, serializeGarage } from '../src/garage/persistence.ts';
import { GARAGE_STORAGE_KEY, defaultGarageContext, loadGarage, saveGarage, setupControls } from '../src/garage/context.ts';

const model = e46M3EuModel();
const base: BaseVehicle = { id: model.id, params: model.params, massElements: model.massElements, slots: model.slots, adjustability: model.adjustability };
const ctx = makeContext(E46_M3_CATALOG, [base]);
const price = (id: string) => ctx.catalog.get(id)!.game!.priceEur!.value;
const DEG = Math.PI / 180;

function rich(): GarageState {
  return newGarage(ctx, 100_000);
}

describe('ekonomi', () => {
  it('yeni garaj: her temel araç için seri kurulum, boş envanter', () => {
    const g = newGarage(ctx);
    expect(g.builds).toHaveLength(1);
    expect(g.builds[0]!.parts).toEqual([]);
    expect(g.activeBuildId).toBe(g.builds[0]!.id);
    expect(g.inventory).toEqual({});
  });

  it('satın alma bütçeden düşer; yetmeyen bütçe reddedilir ve durum değişmez', () => {
    const g0 = newGarage(ctx, 1000);
    const g1 = buyPart(g0, ctx, 'coilover-street-front');
    expect(g1.budgetEur).toBe(1000 - price('coilover-street-front'));
    expect(g1.inventory['coilover-street-front']).toBe(1);
    expect(g0.inventory).toEqual({}); // değişmez
    expect(() => buyPart(g1, ctx, 'lsd-plate-15way')).toThrow(GarageError);
    expect(() => buyPart(g1, ctx, 'yok')).toThrow(/Katalogda/);
  });

  it('satış: boştaki parça fiyatın RESALE_FRACTION katına; takılı parça satılamaz', () => {
    let g = buyPart(rich(), ctx, 'rear-wing-gt');
    const b = g.budgetEur;
    g = installPart(g, ctx, g.activeBuildId!, 'rear-wing-gt').state;
    expect(() => sellPart(g, ctx, 'rear-wing-gt')).toThrow(/boşta parça yok/);
    g = removePart(g, ctx, g.activeBuildId!, 'rear-wing-gt').state;
    g = sellPart(g, ctx, 'rear-wing-gt');
    expect(g.budgetEur).toBeCloseTo(b + RESALE_FRACTION * price('rear-wing-gt'), 9);
    expect(g.inventory['rear-wing-gt']).toBeUndefined();
  });
});

describe('kurulum', () => {
  it('parça takma envanterden karşılanır; aynı yuvadaki eski parça sökülüp boşa çıkar', () => {
    let g = rich();
    const id = g.activeBuildId!;
    expect(() => installPart(g, ctx, id, 'tires-sport-rear')).toThrow(/envanterde boşta parça yok/);
    g = buyPart(buyPart(g, ctx, 'tires-sport-rear'), ctx, 'tires-drift-rear');
    g = installPart(g, ctx, id, 'tires-sport-rear').state;
    const r = installPart(g, ctx, id, 'tires-drift-rear');
    expect(r.replaced).toBe('tires-sport-rear');
    expect(findBuild(r.state, id).parts).toEqual(['tires-drift-rear']);
    expect(availableCount(r.state, 'tires-sport-rear')).toBe(1);
    expect(installedCount(r.state, 'tires-drift-rear')).toBe(1);
  });

  it('uyumsuz değişiklik reddedilir ve nedeni Türkçe listelenir', () => {
    let g = buyPart(buyPart(rich(), ctx, 'coilover-street-front'), ctx, 'lowering-springs-front');
    const id = g.activeBuildId!;
    g = installPart(g, ctx, id, 'coilover-street-front').state;
    try {
      installPart(g, ctx, id, 'lowering-springs-front');
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(GarageError);
      expect((e as GarageError).details.join(' ')).toMatch(/aynı parametreyi/);
    }
  });

  it('ayar: geçerli olan kaydedilir; parça sökülünce artık geçersiz ayar alanları ayıklanır ve bildirilir', () => {
    let g = buyPart(rich(), ctx, 'camber-plates-front');
    const id = g.activeBuildId!;
    expect(() => setSetup(g, ctx, id, { ...emptySetup(), front: { camber: -2 * DEG } })).toThrow(/front\.camber/);
    g = installPart(g, ctx, id, 'camber-plates-front').state;
    g = setSetup(g, ctx, id, { ...emptySetup(), front: { camber: -2 * DEG }, rear: { tirePressure: 250e3 } });
    expect(resolveBuild(findBuild(g, id), ctx).params.corners[0]!.geometry.staticCamber).toBeCloseTo(-2 * DEG, 12);
    const r = removePart(g, ctx, id, 'camber-plates-front');
    expect(r.droppedSetup).toEqual(['front.camber']);
    expect(findBuild(r.state, id).setup.front).toEqual({});
    expect(findBuild(r.state, id).setup.rear).toEqual({ tirePressure: 250e3 });
  });

  it('kopya kurulum boşta parçası olmayanları atlar; silme parçaları envanterde bırakır; son kurulum silinemez', () => {
    let g = buyPart(rich(), ctx, 'roll-cage-bolt-in');
    const id = g.activeBuildId!;
    g = installPart(g, ctx, id, 'roll-cage-bolt-in').state;
    const d = duplicateBuild(g, id);
    expect(d.skippedParts).toEqual(['roll-cage-bolt-in']);
    expect(d.state.builds).toHaveLength(2);
    g = buyPart(d.state, ctx, 'roll-cage-bolt-in');
    const d2 = duplicateBuild(g, id, 'İkinci');
    expect(d2.skippedParts).toEqual([]);
    expect(findBuild(d2.state, d2.state.activeBuildId!).name).toBe('İkinci');
    g = deleteBuild(d2.state, d2.state.activeBuildId!);
    expect(availableCount(g, 'roll-cage-bolt-in')).toBe(1);
    g = deleteBuild(g, g.builds[1]!.id);
    expect(() => deleteBuild(g, id)).toThrow(/Son kurulum/);
    expect(() => renameBuild(g, id, '  ')).toThrow();
    g = createBuild(g, ctx, base.id, 'Drift aracı');
    expect(g.builds.map((b) => b.name)).toContain('Drift aracı');
    expect(new Set(g.builds.map((b) => b.id)).size).toBe(g.builds.length);
  });
});

describe('kayıt (sürümlü JSON)', () => {
  function sample(): GarageState {
    let g = rich();
    const id = g.activeBuildId!;
    for (const p of ['coilover-street-front', 'coilover-street-rear', 'arb-adjustable-rear', 'rear-wing-gt']) g = installPart(buyPart(g, ctx, p), ctx, id, p).state;
    g = buyPart(g, ctx, 'front-splitter');
    return setSetup(g, ctx, id, { ...emptySetup('Pist'), front: { rideHeight: -0.03, damperClick: 9 }, rear: { antiRollBarIndex: 2, camber: -2 * DEG } });
  }

  it('garaj kaydı gidiş-dönüş aynı durumu verir, uyarı yok; fizik parametreleri de aynı', () => {
    const g = sample();
    const { value, warnings } = parseGarage(serializeGarage(g), ctx);
    expect(warnings).toEqual([]);
    expect(value).toEqual(g);
    const a = resolveBuild(findBuild(g, g.activeBuildId!), ctx).params;
    const b = resolveBuild(findBuild(value, value.activeBuildId!), ctx).params;
    expect(b.corners.map((c) => c.spring.preload)).toEqual(a.corners.map((c) => c.spring.preload));
    expect(b.massProperties.mass).toBe(a.massProperties.mass);
  });

  it('tek kurulum dışa/içe aktarılır', () => {
    const g = sample();
    const sb = findBuild(g, g.activeBuildId!);
    expect(parseBuild(serializeBuild(sb), ctx)).toEqual({ value: sb, warnings: [] });
  });

  it('katalogda olmayan parça ve geçersiz ayar atılır ve uyarılır; eksik envanter tamamlanır', () => {
    const raw = JSON.parse(serializeGarage(sample()));
    raw.builds[0].parts.push('eski-parca');
    raw.inventory['eski-parca'] = 1;
    raw.inventory['rear-wing-gt'] = 0;
    raw.builds[0].setup.front.bilinmeyen = 3;
    raw.builds[0].setup.rear.camber = -9;
    const { value, warnings } = parseGarage(JSON.stringify(raw), ctx);
    expect(value.builds[0]!.parts).not.toContain('eski-parca');
    expect(value.inventory['eski-parca']).toBeUndefined();
    expect(value.inventory['rear-wing-gt']).toBe(1);
    expect(value.builds[0]!.setup.rear.camber).toBeUndefined();
    expect(warnings.join('\n')).toMatch(/eski-parca/);
    expect(warnings.join('\n')).toMatch(/bilinmeyen ayar/);
    expect(warnings.join('\n')).toMatch(/rear\.camber/);
    expect(warnings.join('\n')).toMatch(/tamamlandı/);
  });

  it('yapısal hatalar ve daha yeni sürüm kayıt yüklemeyi reddeder', () => {
    const ok = JSON.parse(serializeGarage(sample()));
    expect(() => parseGarage('{', ctx)).toThrow(SaveFormatError);
    expect(() => parseGarage(JSON.stringify({ ...ok, schemaVersion: 2 }), ctx)).toThrow(/daha yeni/);
    expect(() => parseGarage(JSON.stringify({ ...ok, schemaVersion: undefined }), ctx)).toThrow(/schemaVersion/);
    expect(() => parseGarage(JSON.stringify({ ...ok, budgetEur: -5 }), ctx)).toThrow(/budgetEur/);
    expect(() => parseGarage(JSON.stringify({ ...ok, builds: [] }), ctx)).toThrow(/geçerli kurulum yok/);
    expect(() => parseGarage(JSON.stringify({ ...ok, builds: [ok.builds[0], ok.builds[0]] }), ctx)).toThrow(/tekrarlanıyor/);
    expect(() => parseGarage(JSON.stringify({ ...ok, inventory: { 'rear-wing-gt': 1.5 } }), ctx)).toThrow(/tamsayı/);
  });

  it('bilinmeyen temel araçlı kurulum atılır, kalanlar yüklenir', () => {
    const ok = JSON.parse(serializeGarage(sample()));
    ok.builds.push({ ...ok.builds[0], id: 'x', baseVehicleId: 'baska-arac' });
    const { value, warnings } = parseGarage(JSON.stringify(ok), ctx);
    expect(value.builds).toHaveLength(1);
    expect(warnings.join(' ')).toMatch(/baska-arac/);
  });
});

describe('tarayıcı deposu ve ayar kaydırıcıları', () => {
  class MemStore {
    readonly m = new Map<string, string>();
    getItem(k: string) { return this.m.get(k) ?? null; }
    setItem(k: string, v: string) { this.m.set(k, v); }
    removeItem(k: string) { this.m.delete(k); }
  }

  it('boş depo yeni garaj verir; kaydedilen garaj aynen geri okunur; bozuk kayıt silinmez ve hata bildirilir', () => {
    const store = new MemStore();
    const ctx2 = defaultGarageContext();
    expect(loadGarage(store, ctx2).state.builds).toHaveLength(1);
    const g = buyPart(newGarage(ctx2, 5000), ctx2, 'front-splitter');
    saveGarage(store, g);
    expect(loadGarage(store, ctx2)).toEqual({ state: g, warnings: [], error: null });
    store.setItem(GARAGE_STORAGE_KEY, '{"schemaVersion": 99}');
    const r = loadGarage(store, ctx2);
    expect(r.error).toMatch(/daha yeni/);
    expect(store.getItem(GARAGE_STORAGE_KEY)).toBe('{"schemaVersion": 99}');
  });

  it('kaydırıcılar yalnızca ayarlanabilen büyüklükler için; uçlar aralık uçlarına, konum ↔ değer gidiş-dönüş tutarlı', () => {
    const stock = resolveBuild(newGarage(ctx).builds[0]!, ctx).build;
    expect(setupControls(stock).map((c) => c.path).sort()).toEqual(['front.tirePressure', 'front.toe', 'rear.camber', 'rear.tirePressure', 'rear.toe'].sort());
    let g = rich();
    const id = g.activeBuildId!;
    for (const p of ['coilover-street-front', 'arb-adjustable-rear']) g = installPart(buyPart(g, ctx, p), ctx, id, p).state;
    const build = resolveBuild(findBuild(g, id), ctx).build;
    const ctl = setupControls(build);
    const rh = ctl.find((c) => c.path === 'front.rideHeight')!;
    expect(rh.valueAt(0)).toBeCloseTo(-0.04, 12);
    expect(rh.valueAt(rh.steps)).toBeCloseTo(0, 12);
    expect(rh.format(-0.02)).toBe('-20 mm');
    for (const c of ctl) for (let i = 0; i <= c.steps; i++) expect(c.indexOf(c.valueAt(i)), c.path).toBe(i);
    // Her kaydırıcı değeri ayar olarak geçerli.
    for (const c of ctl) {
      const s = { ...emptySetup(), [c.axle]: { [c.key]: c.valueAt(c.steps) } };
      expect(() => setSetup(g, ctx, id, s), c.path).not.toThrow();
    }
    expect(ctl.find((c) => c.path === 'rear.antiRollBarIndex')!.format(1)).toBe('2/4 (20 kN/m)');
  });
});
