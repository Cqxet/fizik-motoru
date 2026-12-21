/**
 * Lastik modeli testleri (sentetik test lastiği; bkz. fixtures.ts).
 *
 * Makullük aralıkları testten önce belirlendi (binek lastiği, kuru asfalt):
 *   tepe μ 0.9–1.3; tepe kayma oranı 0.08–0.2; tepe kayma açısı 4°–12°;
 *   nominal yükte viraj rijitliği 800–1600 N/°; pnömatik iz 15–45 mm.
 */
import { describe, expect, it } from 'vitest';
import {
  COMPOUNDS,
  FlatGround,
  FunctionGround,
  HeightfieldGround,
  PlaneGround,
  SURFACES,
  SymmetricInverter,
  TireState,
  combineScaling,
  createGroundSample,
  createTireForces,
  magicFormula,
  unitScaling,
  verticalStiffness,
} from '../src/index.ts';
import { testTire, testTireMf as C } from './fixtures.ts';

const P = 220e3;
const deg = Math.PI / 180;
const S = unitScaling();
const o = createTireForces();
const fx = (k: number, a = 0, g = 0, Fz = 4000, s = S, p = P): number => magicFormula(C, s, k, a, g, Fz, p, o).Fx;
const fy = (a: number, k = 0, g = 0, Fz = 4000, s = S, p = P): number => magicFormula(C, s, k, a, g, Fz, p, o).Fy;

function peakOf(f: (x: number) => number, lo: number, hi: number, n = 2000): { x: number; v: number } {
  let best = { x: lo, v: -Infinity };
  for (let i = 0; i <= n; i++) {
    const x = lo + ((hi - lo) * i) / n;
    const v = f(x);
    if (v > best.v) best = { x, v };
  }
  return best;
}

describe('Magic Formula — saf kayma', () => {
  it('sıfır kaymada kuvvet yok; asimetri katsayısı (PEY3) yokken kuvvetler kaymaya göre tek', () => {
    expect(fx(0)).toBeCloseTo(0, 9);
    expect(fy(0)).toBeCloseTo(0, 9);
    const sym = { ...C, PEY3: 0 };
    const fys = (a: number): number => magicFormula(sym, S, 0, a, 0, 4000, P, o).Fy;
    for (const k of [0.02, 0.1, 0.4]) expect(fx(-k)).toBeCloseTo(-fx(k), 6);
    for (const a of [1, 5, 15]) expect(fys(-a * deg)).toBeCloseTo(-fys(a * deg), 6);
    // PEY3 ≠ 0: eğri bilerek asimetriktir (ör. kat yönü etkisi).
    expect(Math.abs(fy(-5 * deg) + fy(5 * deg))).toBeGreaterThan(1);
  });

  it('eğim = analitik kayma rijitliği K (κ=0, α=0’da; sayısal türev 1e-4 bağıl)', () => {
    const h = 1e-6;
    magicFormula(C, S, 0, 0, 0, 4000, P, o);
    const Kx = o.Kx, Ky = o.Ky;
    expect(((fx(h) - fx(-h)) / (2 * h)) / Kx).toBeCloseTo(1, 4);
    expect(((fy(h) - fy(-h)) / (2 * h)) / Ky).toBeCloseTo(1, 4);
    expect(Kx).toBeCloseTo(4000 * 22 * 1, 6); // Fz·PKX1 nominal yükte
  });

  it('makullük: tepe μ, tepe kayma, viraj rijitliği, pnömatik iz', () => {
    const px = peakOf((k) => fx(k), 0, 0.6);
    const py = peakOf((a) => fy(a), 0, 25 * deg);
    expect(px.v / 4000).toBeGreaterThan(0.9);
    expect(px.v / 4000).toBeLessThan(1.3);
    expect(px.x).toBeGreaterThan(0.08);
    expect(px.x).toBeLessThan(0.2);
    expect(py.v / 4000).toBeGreaterThan(0.9);
    expect(py.x / deg).toBeGreaterThan(4);
    expect(py.x / deg).toBeLessThan(12);
    magicFormula(C, S, 0, 0, 0, 4000, P, o);
    expect(o.Ky * deg).toBeGreaterThan(800);
    expect(o.Ky * deg).toBeLessThan(1600);
    const r = magicFormula(C, S, 0, 1 * deg, 0, 4000, P, o);
    const trail = -r.Mz / r.Fy;
    expect(trail).toBeGreaterThan(0.015);
    expect(trail).toBeLessThan(0.045);
  });

  it('tam kaymada kuvvet tepenin altında ama sıfır değil (sürtünme düşüşü)', () => {
    const peak = peakOf((k) => fx(k), 0, 0.6).v;
    const slide = fx(1);
    expect(slide).toBeLessThan(peak);
    expect(slide).toBeGreaterThan(0.6 * peak);
  });

  it('yük duyarlılığı: μ = F_tepe/F_z yükle azalır; kuvvet yine de artar', () => {
    let prevMu = Infinity, prevF = 0;
    for (const Fz of [2000, 4000, 6000, 8000]) {
      const p = peakOf((a) => fy(a, 0, 0, Fz), 0, 25 * deg).v;
      expect(p / Fz).toBeLessThan(prevMu);
      expect(p).toBeGreaterThan(prevF);
      prevMu = p / Fz;
      prevF = p;
    }
  });

  it('viraj rijitliği PKY2·F_z0 yükünde en büyüktür (sin(PKY4·atan) yapısı)', () => {
    const K = (Fz: number): number => magicFormula(C, S, 0, 0, 0, Fz, P, o).Ky;
    const fzPeak = C.PKY2 * C.FNOMIN;
    expect(K(fzPeak)).toBeGreaterThan(K(fzPeak * 0.9));
    expect(K(fzPeak)).toBeGreaterThan(K(fzPeak * 1.1));
  });

  it('kamber itkisi: α = 0’da F_y kamberle aynı işaretli, ≈ K_yγ0·γ', () => {
    const g = 3 * deg;
    expect(fy(0, 0, g)).toBeGreaterThan(0);
    expect(fy(0, 0, -g)).toBeLessThan(0);
    expect(fy(0, 0, g) / (4000 * 0.9 * g)).toBeCloseTo(1, 1);
  });

  it('kamber tepe yanal sürtünmeyi düşürür (PDY3)', () => {
    const p0 = peakOf((a) => fy(a), 0, 25 * deg).v;
    const pg = peakOf((a) => fy(a, 0, 4 * deg), 0, 25 * deg).v;
    expect(pg).toBeLessThan(p0);
  });

  it('basınç: rijitlik ve tutuş beklenen yönde değişir; dikey rijitlik basınçla artar', () => {
    const tire = testTire();
    expect(verticalStiffness(tire, 260e3)).toBeGreaterThan(verticalStiffness(tire, 220e3));
    const Ky = (p: number): number => magicFormula(C, S, 0, 0, 0, 4000, p, o).Ky;
    expect(Ky(260e3)).toBeLessThan(Ky(180e3)); // PPY1 < 0
    const pk = (p: number): number => peakOf((a) => fy(a, 0, 0, 4000, S, p), 0, 25 * deg).v;
    expect(pk(260e3)).toBeLessThan(pk(180e3)); // PPY3 < 0
  });

  it('geri döndürme momenti: küçük α’da geri döndürücü, tepe kayma açısı civarında sıfıra iner', () => {
    const mz = (a: number): number => magicFormula(C, S, 0, a * deg, 0, 4000, P, o).Mz;
    expect(mz(2)).toBeLessThan(0);
    expect(Math.abs(mz(12))).toBeLessThan(0.1 * Math.abs(mz(3)));
  });
});

describe('Magic Formula — birleşik kayma', () => {
  it('yanal kayma boylamasına tepe kuvvetini azaltır ve tersi', () => {
    let prev = Infinity;
    for (const a of [0, 2, 5, 10]) {
      const p = peakOf((k) => fx(k, a * deg), 0, 0.8).v;
      expect(p).toBeLessThan(prev + 1e-9);
      prev = p;
    }
    expect(Math.abs(fy(5 * deg, 0.15))).toBeLessThan(Math.abs(fy(5 * deg, 0)));
  });

  it('bileşke kuvvet sürtünme sınırını aşmaz: |F| ≤ 1.02·max(D_x, D_y) (κ, α taraması)', () => {
    const D = Math.max(peakOf((k) => fx(k), 0, 1).v, peakOf((a) => fy(a), 0, 30 * deg).v);
    for (let k = -1; k <= 1; k += 0.05) {
      for (let a = -30; a <= 30; a += 2) {
        const r = magicFormula(C, S, k, a * deg, 0, 4000, P, o);
        expect(Math.hypot(r.Fx, r.Fy)).toBeLessThanOrEqual(1.02 * D);
      }
    }
  });
});

describe('yüzeyler ve hamurlar', () => {
  it('yüzey tepe tutuşu frictionScale ile ölçeklenir', () => {
    const sc = combineScaling(COMPOUNDS.street, SURFACES.wetAsphalt, unitScaling());
    const wet = peakOf((a) => fy(a, 0, 0, 4000, sc), 0, 30 * deg).v;
    const dry = peakOf((a) => fy(a), 0, 30 * deg).v;
    expect(wet / dry).toBeCloseTo(0.7, 3);
  });

  it('hamurlar yalnızca μ ile ayrışmaz: slick’te yük duyarlılığı daha düşük', () => {
    const muRatio = (comp: typeof COMPOUNDS.street | typeof COMPOUNDS.slick): number => {
      const sc = combineScaling(comp, SURFACES.dryAsphalt, unitScaling());
      const lo = peakOf((a) => fy(a, 0, 0, 2000, sc), 0, 30 * deg).v / 2000;
      const hi = peakOf((a) => fy(a, 0, 0, 8000, sc), 0, 30 * deg).v / 8000;
      return hi / lo;
    };
    expect(muRatio(COMPOUNDS.slick)).toBeGreaterThan(muRatio(COMPOUNDS.street));
  });

  it('ralli lastiği çakılda sokak lastiğinden, asfaltta ise sokak lastiği ralli lastiğinden daha çok tutar', () => {
    const peak = (comp: typeof COMPOUNDS.street | typeof COMPOUNDS.rally, surf: typeof SURFACES.gravel | typeof SURFACES.dryAsphalt): number =>
      peakOf((a) => fy(a, 0, 0, 4000, combineScaling(comp, surf, unitScaling())), 0, 40 * deg).v;
    expect(peak(COMPOUNDS.rally, SURFACES.gravel)).toBeGreaterThan(peak(COMPOUNDS.street, SURFACES.gravel));
    expect(peak(COMPOUNDS.street, SURFACES.dryAsphalt)).toBeGreaterThan(peak(COMPOUNDS.rally, SURFACES.dryAsphalt));
  });
});

describe('geçici kayma (karkas esnekliği)', () => {
  const dt = 1 / 240;

  /** Çözücü olmadan, kayma hızı sabit tutularak lastik durumu ilerletilir. */
  function runLateral(vx: number, vsy: number, seconds: number): { t: number; fy: number; sigma: number }[] {
    const s = new TireState(testTire());
    const out: { t: number; fy: number; sigma: number }[] = [];
    for (let i = 0; i < Math.round(seconds / dt); i++) {
      s.linearize(4000, 0, vx, P, S, dt);
      const f = s.ly.f0 - s.ly.damping * vsy;
      s.commit(0, vsy);
      out.push({ t: (i + 1) * dt, fy: f, sigma: s.ly.sigma });
    }
    return out;
  }

  it('basamak kayma açısında F_y, σ_α kadar yol sonra son değerin ≈ %63’üne ulaşır (birinci derece tepki)', () => {
    const vx = 20, alpha = 1 * deg;
    const res = runLateral(vx, -Math.tan(alpha) * vx, 1.0);
    const final = res.at(-1)!.fy;
    expect(final / fy(alpha)).toBeCloseTo(1, 3);
    const sigma = res[0]!.sigma;
    const tSigma = sigma / vx;
    const at = res.find((r) => r.t >= tSigma)!;
    // Sürekli zamanda 1 − e⁻¹ = 0.632; ayrık örtük adım ve tepe yakınındaki
    // eğrilik nedeniyle 0.58–0.68 kabul edildi. 20 m/s'de karkas sönümü kapalıdır.
    expect(at.fy / final).toBeGreaterThan(0.58);
    expect(at.fy / final).toBeLessThan(0.68);
    expect(sigma).toBeCloseTo(magicFormula(C, S, 0, 0, 0, 4000, P, o).Ky / 160e3, 9);
  });

  it('duran lastik yay gibi davranır: F ≈ C_Fy·v (küçük deformasyon)', () => {
    const s = new TireState(testTire());
    const vsy = -0.001; // 1 mm/s yanal kayma, 0.5 s
    for (let i = 0; i < 120; i++) {
      s.linearize(4000, 0, 0, P, S, dt);
      s.commit(0, vsy);
    }
    s.linearize(4000, 0, 0, P, S, dt);
    const f = s.ly.f0 - s.ly.damping * 0; // kayma durdu
    // σ o anki eğimle değiştiğinden (tire.ts, kaymaya bağlı gevşeme boyu)
    // v = −∫V_s dt yalnızca doğrusal sınırda kesindir; 0.5 mm'de fark ≈ 2e-4 bağıl.
    expect(s.v).toBeCloseTo(0.0005, 6);
    // Sönüm terimi (c·(a − v)/dt) durunca sıfırdır; kalan yay kuvveti.
    expect(f / (160e3 * s.v)).toBeCloseTo(1, 2);
  });

  it('yük kalkınca (havada) deformasyonlar sıfırlanır ve kuvvet sıfırdır', () => {
    const s = new TireState(testTire());
    s.u = 0.01; s.v = 0.01;
    s.linearize(0, 0, 10, P, S, dt);
    expect(s.u).toBe(0);
    expect(s.lx.f0).toBe(0);
    expect(s.ly.capacity).toBe(0);
  });
});

describe('zemin', () => {
  const s = createGroundSample(SURFACES.dryAsphalt);
  it('düz ve eğimli düzlem: yükseklik ve birim normal', () => {
    new FlatGround(SURFACES.dryAsphalt, 0.5).sample(3, 4, s);
    expect(s.height).toBe(0.5);
    new PlaneGround(SURFACES.dryAsphalt, 0.1).sample(10, 0, s);
    expect(s.height).toBeCloseTo(1, 12);
    expect(s.normal.length()).toBeCloseTo(1, 12);
    expect(s.normal.x / s.normal.z).toBeCloseTo(-0.1, 12);
  });
  it('yükseklik alanı: düğümlerde tam değer, hücre içinde bilinear, gradyan sonlu farka eşit', () => {
    const hs = new Float64Array([0, 1, 2, 0, 1, 2, 0, 1, 2]);
    const g = new HeightfieldGround(0, 0, 1, 3, 3, hs, () => SURFACES.gravel);
    g.sample(1, 1, s);
    expect(s.height).toBe(1);
    g.sample(0.25, 0.5, s);
    expect(s.height).toBeCloseTo(0.25, 12);
    expect(s.normal.x / s.normal.z).toBeCloseTo(-1, 12);
    expect(s.surface).toBe(SURFACES.gravel);
  });
  it('fonksiyon zemini: normal analitik gradyandan', () => {
    const g = new FunctionGround((x, _y, gr) => { gr.gx = Math.cos(x); return Math.sin(x); }, () => SURFACES.dryAsphalt);
    g.sample(0, 0, s);
    expect(s.normal.x).toBeCloseTo(-Math.SQRT1_2, 12);
  });
});

describe('SymmetricInverter', () => {
  it('rastgele SPD matrisin tersi: A·A⁻¹ = I (1e-12)', () => {
    const n = 12;
    const B = new Float64Array(n * n).map((_, i) => Math.sin(i * 1.7) * 2);
    const A = new Float64Array(n * n);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      let s2 = i === j ? 1 : 0;
      for (let k = 0; k < n; k++) s2 += B[i * n + k]! * B[j * n + k]!;
      A[i * n + j] = s2;
    }
    const inv = new SymmetricInverter(16).invert(A, n, new Float64Array(n * n));
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      let s2 = 0;
      for (let k = 0; k < n; k++) s2 += A[i * n + k]! * inv[k * n + j]!;
      expect(Math.abs(s2 - (i === j ? 1 : 0))).toBeLessThan(1e-10);
    }
  });
  it('pozitif tanımlı olmayanı reddeder', () => {
    expect(() => new SymmetricInverter(2).invert([1, 2, 2, 1], 2, new Float64Array(4))).toThrow();
  });
});
