/**
 * Sürüş disiplinleri için hazır ayarlar (Aşama 8).
 *
 * Bunlar KALİBRE EDİLMİŞ ayarlar değildir; yaygın ayar kurallarının
 * (genel mühendislik bilgisi) kurulumun izin verdiği aralığa uygulanmasıdır.
 * Her kural `rationale` listesinde gerekçesiyle yazılır. Kurulumda
 * ayarlanamayan büyüklüğe dokunulmaz ve bu da gerekçede söylenir.
 * Ölçütler (ör. drag için 402 m süresi) disiplinin değerlendirme
 * işlevlerindedir (game-client/garage); hazır ayarın ölçütü gerçekten
 * iyileştirip iyileştirmediği orada sınanır.
 */
import type { Adjustability, RangeSpec } from '@ccs/vehicle-data';
import type { BuildResult } from './build.ts';
import { currentSetup, snapToRange, type AxleSetup, type SetupProfile } from './setup.ts';

export const DISCIPLINES = ['street', 'drag', 'track', 'drift'] as const;
export type DisciplineId = (typeof DISCIPLINES)[number];

export const DISCIPLINE_NAMES: Readonly<Record<DisciplineId, string>> = {
  street: 'Sokak (kurulum değerleri)',
  drag: 'Drag (düz hat hızlanma)',
  track: 'Pist (viraj ve fren)',
  drift: 'Drift (kontrollü arka kayış)',
};

export interface DisciplinePreset {
  readonly setup: SetupProfile;
  /** Uygulanan her kuralın gerekçesi ve ayarlanamayan büyüklükler. */
  readonly rationale: readonly string[];
}

type Mut = { -readonly [K in keyof AxleSetup]: AxleSetup[K] };

/** Aralığın t ∈ [0, 1] konumundaki ızgara değeri (0 = min, 1 = max). */
function at(r: RangeSpec, t: number): number {
  return snapToRange(r, r.min.value + t * (r.max.value - r.min.value));
}

const PA_PER_BAR = 1e5;
const DEG = Math.PI / 180;

/**
 * Disiplin için hazır ayar. Çıkış noktası kurulumun kendi değerleridir
 * (`currentSetup`); kurallar yalnızca ayarlanabilen büyüklükleri değiştirir.
 */
export function disciplinePreset(id: DisciplineId, build: BuildResult): DisciplinePreset {
  const base = currentSetup(build, DISCIPLINE_NAMES[id]);
  const adj = build.adjustability;
  const f: Mut = { ...base.front }, r: Mut = { ...base.rear };
  const why: string[] = [];
  const missing = (what: string): void => { why.push(`${what}: bu kurulumda ayarlanamıyor, değiştirilmedi.`); };
  const tire = adj.tirePressure;
  const p0 = { front: build.params.tirePressures[0]!, rear: build.params.tirePressures[2]! };

  switch (id) {
    case 'street':
      why.push('Kurulumun kendi değerleri (seri hizalama, parça nominal ayarları).');
      break;

    case 'drag': {
      if (tire) {
        r.tirePressure = snapToRange(tire, p0.rear - 0.4 * PA_PER_BAR);
        f.tirePressure = snapToRange(tire, p0.front + 0.3 * PA_PER_BAR);
        why.push('Arka lastik basıncı düşük: modelde (MF 6.1 basınç terimleri) boyuna tutunma basınç düştükçe artar; kalkışta patinaj azalır.');
        why.push('Ön lastik basıncı yüksek: ön lastikler çekiş vermez, yuvarlanma direnci ve karkas esnemesi azalır.');
      } else missing('Lastik basıncı');
      if (adj.rear.camber) { r.camber = at(adj.rear.camber, 1); why.push('Arka kamber sıfıra en yakın: düz hatta temas yüzeyi düz basar.'); } else missing('Arka kamber');
      if (adj.front.toe) { f.toe = snapToRange(adj.front.toe, 0); }
      if (adj.rear.toe) { r.toe = snapToRange(adj.rear.toe, 0); why.push('Toe sıfıra yakın: düz hatta sürtünme kaybı en az.'); }
      if (adj.front.damper) { f.damperClick = 0; why.push('Ön amortisör en yumuşak: kalkışta ağırlık arkaya daha hızlı aktarılır.'); } else missing('Ön amortisör');
      if (adj.rear.antiRollBarRates) { r.antiRollBarIndex = 0; why.push('Arka viraj demiri en yumuşak: arka tekerlekler arasında yük farkı (tork tepkisi) azalır.'); }
      break;
    }

    case 'track': {
      // Seri yol araçları sınırda önden kaymaya ayarlıdır (E46 modelinde
      // skidpad sınırında ön kayma açısı arkanınkinin ~2.5 katı). Pist
      // ayarının genel kuralı ön tutunmayı artırıp dengeyi nötre yaklaştırmaktır.
      if (adj.front.camber) { f.camber = at(adj.front.camber, 0.2); why.push('Ön kamber negatif tarafta: virajda dış ön lastik yere daha düz basar (MacPherson kamber kazancı küçük).'); } else missing('Ön kamber');
      if (adj.rear.camber) { r.camber = at(adj.rear.camber, 0.5); why.push('Arka kamber aralığın ortasında: arka tutunma korunur ama artırılmaz.'); } else missing('Arka kamber');
      if (tire) {
        f.tirePressure = snapToRange(tire, Math.max(p0.front, 2.3 * PA_PER_BAR));
        r.tirePressure = snapToRange(tire, Math.max(p0.rear, 2.3 * PA_PER_BAR) + 0.1 * PA_PER_BAR);
        why.push('Lastik basıncı en az 2.3 bar (sıcak), arka 0.1 bar fazla: yanak esnemesi sınırlı, arka lastiğin dikey rijitliği biraz artar ve yanal yük aktarımının payı arkaya kayar (önden kayma azalır).');
      } else missing('Lastik basıncı');
      if (adj.front.toe) { f.toe = snapToRange(adj.front.toe, -0.05 * DEG); why.push('Ön toe çok hafif dışa: virajı alma tepkisi canlanır.'); }
      if (adj.rear.toe) { r.toe = snapToRange(adj.rear.toe, 0.15 * DEG); why.push('Arka toe hafif içe: arka aks kararlı kalır.'); }
      if (adj.front.antiRollBarRates) { f.antiRollBarIndex = 0; why.push('Ön viraj demiri en yumuşak: ön yanal yük aktarımı azalır, ön tutunma artar.'); }
      if (adj.rear.antiRollBarRates) { r.antiRollBarIndex = Math.max(0, adj.rear.antiRollBarRates.value.length - 2); why.push('Arka viraj demiri sertçe (sondan bir önceki delik): denge nötre yaklaşır, en sert delik arkayı fazla kaydırabilir.'); }
      for (const [a, s, name] of [[adj.front, f, 'Ön'], [adj.rear, r, 'Arka']] as const) {
        if (a.rideHeight) { s.rideHeight = at(a.rideHeight, 0.25); why.push(`${name} sürüş yüksekliği aralığın alt çeyreğinde: kütle merkezi alçalır, tampona yine de pay kalır.`); }
        if (a.damper) { s.damperClick = Math.min(a.damper.clicks.value - 1, a.damper.nominalClick.value + 2); why.push(`${name} amortisör nominalden iki tık sert: yük aktarımı hızlanır.`); }
      }
      break;
    }

    case 'drift': {
      if (adj.front.camber) { f.camber = at(adj.front.camber, 0); why.push('Ön kamber en negatif: büyük direksiyon açısında ön lastik tutunur.'); } else missing('Ön kamber');
      if (adj.rear.camber) { r.camber = at(adj.rear.camber, 1); why.push('Arka kamber sıfıra en yakın: arka yanal tutunma azalır, kayış kolaylaşır.'); } else missing('Arka kamber');
      if (tire) {
        r.tirePressure = snapToRange(tire, p0.rear + 0.5 * PA_PER_BAR);
        why.push('Arka lastik basıncı yüksek: arka yanal tutunma ve kayma rijitliği değişir, arka daha kolay kayar.');
      } else missing('Lastik basıncı');
      if (adj.rear.toe) { r.toe = snapToRange(adj.rear.toe, 0); why.push('Arka toe sıfıra yakın: arka aks kayışa daha kolay girer.'); }
      if (adj.rear.antiRollBarRates) { r.antiRollBarIndex = adj.rear.antiRollBarRates.value.length - 1; why.push('Arka viraj demiri en sert: yük aktarımı arkaya kayar, arka önce doyar.'); } else missing('Arka viraj demiri');
      if (adj.front.antiRollBarRates) { f.antiRollBarIndex = 0; why.push('Ön viraj demiri en yumuşak: ön tutunma artar.'); } else missing('Ön viraj demiri');
      break;
    }
  }
  return { setup: { ...base, front: f, rear: r }, rationale: why };
}

/** Ayar olanaklarının kısa insan okunur özeti (arayüz ve rapor için). */
export function describeAdjustability(adj: Adjustability): string[] {
  const out: string[] = [];
  const name = { front: 'Ön', rear: 'Arka' } as const;
  for (const a of ['front', 'rear'] as const) {
    const x = adj[a];
    const list = [
      x.rideHeight && 'sürüş yüksekliği', x.camber && 'kamber', x.toe && 'toe',
      x.damper && `amortisör (${x.damper.clicks.value} tık)`, x.antiRollBarRates && `viraj demiri (${x.antiRollBarRates.value.length} delik)`,
    ].filter(Boolean);
    out.push(`${name[a]}: ${list.length > 0 ? list.join(', ') : 'ayar yok'}`);
  }
  out.push(`Lastik basıncı: ${adj.tirePressure ? 'ayarlanabilir' : 'ayarlanamaz'}`);
  return out;
}
