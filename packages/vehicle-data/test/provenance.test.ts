import { describe, expect, it } from 'vitest';
import { summarizeProvenance, validateProvenance } from '../src/index.ts';

// Bu testlerdeki sayılar yalnızca şema davranışını sınamak için seçilmiş
// yapay değerlerdir; herhangi bir aracın verisi değildir.
const known = new Set(['src-a', 'src-b']);

describe('validateProvenance', () => {
  it('kuralları sağlayan veri setini kabul eder', () => {
    const data = {
      schemaVersion: 1,
      mass: { value: 1000, unit: 'kg', provenance: 'measured', sources: ['src-a'] },
      cogHeight: { value: 0.5, unit: 'm', provenance: 'estimated', note: 'benzer sınıf araçlardan varsayım', uncertainty: 0.03 },
      tireMu: { value: 1.1, unit: '1', provenance: 'calibrated', sources: ['src-b'], note: 'skidpad verisine uyduruldu' },
      gears: { value: [3, 2, 1], unit: '1', provenance: 'measured', sources: ['src-a'] },
    };
    expect(validateProvenance(data, known, { allowBareNumbersAt: new Set(['schemaVersion']) })).toEqual([]);
  });

  it('kaynaksız ölçülmüş veriyi reddeder', () => {
    const issues = validateProvenance({ mass: { value: 1000, unit: 'kg', provenance: 'measured' } }, known);
    expect(issues).toHaveLength(1);
    expect(issues[0]?.path).toBe('mass');
    expect(issues[0]?.message).toMatch(/kaynak/);
  });

  it('notsuz tahmini veriyi reddeder (varsayım belgelenmeli)', () => {
    const issues = validateProvenance({ cog: { value: 0.5, unit: 'm', provenance: 'estimated' } }, known);
    expect(issues.map((i) => i.message)).toContainEqual(expect.stringMatching(/varsayım/));
  });

  it('kalibre veri hem kaynak hem yöntem notu ister', () => {
    const issues = validateProvenance({ mu: { value: 1, unit: '1', provenance: 'calibrated' } }, known);
    expect(issues).toHaveLength(2);
  });

  it('bilinmeyen kaynak kimliğini reddeder', () => {
    const issues = validateProvenance(
      { mass: { value: 1000, unit: 'kg', provenance: 'measured', sources: ['uydurma-kaynak'] } },
      known,
    );
    expect(issues[0]?.message).toMatch(/bilinmeyen kaynak/);
  });

  it('kaynağı belirsiz çıplak sayıları yakalar', () => {
    const issues = validateProvenance({ suspension: { springRate: 80000 } }, known);
    expect(issues).toEqual([{ path: 'suspension.springRate', message: 'kaynağı belirtilmemiş çıplak sayı' }]);
  });

  it('NaN / Infinity değerleri ve dizi içindeki bozuk elemanları yakalar', () => {
    const issues = validateProvenance(
      {
        a: { value: Number.NaN, unit: 'kg', provenance: 'measured', sources: ['src-a'] },
        b: { value: [1, Number.POSITIVE_INFINITY], unit: '1', provenance: 'measured', sources: ['src-a'] },
      },
      known,
    );
    expect(issues.map((i) => i.path)).toEqual(['a.value', 'b.value[1]']);
  });

  it('geçersiz provenance etiketini ve eksik birimi yakalar', () => {
    expect(validateProvenance({ x: { value: 1, unit: 'm', provenance: 'guessed' } }, known)[0]?.message).toMatch(
      /geçersiz provenance/,
    );
    expect(
      validateProvenance({ x: { value: 1, unit: '', provenance: 'estimated', note: 'n' } }, known)[0]?.message,
    ).toMatch(/birim/);
  });
});

describe('summarizeProvenance', () => {
  it('sınıflara göre sayar', () => {
    const s = summarizeProvenance({
      a: { value: 1, unit: 'm', provenance: 'measured', sources: ['src-a'] },
      b: [{ value: 2, unit: 'm', provenance: 'estimated', note: 'n' }, { value: 3, unit: 'm', provenance: 'estimated', note: 'n' }],
      c: { nested: { value: 4, unit: 'm', provenance: 'calibrated', sources: ['src-b'], note: 'n' } },
    });
    expect(s).toEqual({ measured: 1, calibrated: 1, estimated: 2, total: 4 });
  });
});
