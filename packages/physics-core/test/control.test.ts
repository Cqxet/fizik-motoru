/**
 * ABS ve TCS denetleyicilerinin birim testleri (yalnızca tekerlek hızı
 * algılayıcısı girdileriyle; araçla kapalı çevrim testleri
 * vehicle-brakes-aero.test.ts içinde).
 */
import { describe, expect, it } from 'vitest';
import { Abs, Tcs, validateAbs, validateTcs } from '../src/index.ts';
import { TEST_ABS, TEST_TCS } from './fixtures.ts';

const R = [0.3, 0.3, 0.3, 0.3];
const dt = 1 / 240;

describe('ABS', () => {
  it('kayma yokken modülatör sürücü basıncını aynen geçirir', () => {
    const abs = new Abs(TEST_ABS);
    const out = new Float64Array(4);
    const w = 30 / 0.3;
    for (let i = 0; i < 100; i++) abs.step(dt, [w, w, w, w], R, [5e6, 5e6, 3e6, 3e6], out);
    expect(Array.from(out)).toEqual([5e6, 5e6, 3e6, 3e6]);
    expect(abs.mode.every((m) => m === 'build' || m === 'off')).toBe(true);
  });

  it('kilitlenen tekerlekte basıncı boşaltır; diğerleri etkilenmez; basınç hiç sürücü basıncını aşmaz', () => {
    const abs = new Abs(TEST_ABS);
    const out = new Float64Array(4);
    const w = 30 / 0.3;
    for (let i = 0; i < 24; i++) abs.step(dt, [w, w, w, w], R, [5e6, 5e6, 5e6, 5e6], out);
    let maxOut = 0;
    for (let i = 0; i < 24; i++) {
      abs.step(dt, [0, w, w, w], R, [5e6, 5e6, 5e6, 5e6], out);
      maxOut = Math.max(maxOut, ...out);
    }
    expect(abs.mode[0]).toBe('dump');
    // 0.1 s × 300 MPa/s ≥ 5 MPa: tamamen boşalmış olmalı (ilk örneklemeye kadar ≤ 1/120 s gecikme).
    expect(out[0]).toBe(0);
    expect(out[1]).toBe(5e6);
    expect(maxOut).toBeLessThanOrEqual(5e6);
  });

  it('referans hız: bütün tekerlekler kilitlense de en çok a_ref,maks ile düşer', () => {
    const abs = new Abs(TEST_ABS);
    const out = new Float64Array(4);
    const w = 30 / 0.3;
    abs.step(dt, [w, w, w, w], R, [5e6, 5e6, 5e6, 5e6], out);
    for (let i = 0; i < 120; i++) abs.step(dt, [0, 0, 0, 0], R, [5e6, 5e6, 5e6, 5e6], out);
    // 0.5 s sonra: 30 − 14·0.5 = 23 m/s (örnekleme ayrıklığı ±1/120 s).
    expect(abs.referenceSpeed).toBeGreaterThan(23 - 14 / 120 - 1e-9);
    expect(abs.referenceSpeed).toBeLessThan(23 + 14 / 120 + 1e-9);
    expect(abs.slip[0]).toBeCloseTo(1, 12);
  });

  it('en düşük hızın altında ve kapatıldığında devre dışı: sürücü basıncı geçer', () => {
    const abs = new Abs(TEST_ABS);
    const out = new Float64Array(4);
    for (let i = 0; i < 50; i++) abs.step(dt, [1 / 0.3, 0, 0, 0], R, [5e6, 5e6, 5e6, 5e6], out);
    expect(out[1]).toBe(5e6);
    const off = new Abs(TEST_ABS);
    off.enabled = false;
    const w = 30 / 0.3;
    for (let i = 0; i < 50; i++) off.step(dt, [w, 0, w, w], R, [5e6, 5e6, 5e6, 5e6], out);
    expect(out[1]).toBe(5e6);
    expect(off.active).toBe(false);
  });

  it('doğrulama: slipLower < slipUpper < 1', () => {
    expect(() => validateAbs({ ...TEST_ABS, slipLower: 0.2 })).toThrow();
    expect(() => validateAbs({ ...TEST_ABS, sampleRate: 0 })).toThrow();
  });
});

describe('TCS', () => {
  const RWD = [false, false, true, true];

  it('kayma hedefin altında: gaz çarpanı 1, fren müdahalesi yok', () => {
    const tcs = new Tcs(TEST_TCS);
    const v = 20 / 0.3;
    for (let i = 0; i < 50; i++) tcs.step(dt, [v, v, v * 1.05, v * 1.05], R, RWD);
    expect(tcs.throttleFactor).toBe(1);
    expect(Array.from(tcs.brakePressure)).toEqual([0, 0, 0, 0]);
  });

  it('iki arka tekerlek patinajda: gaz çarpanı oransal-integral düşer (zamanla azalır), fren yok', () => {
    const tcs = new Tcs(TEST_TCS);
    const v = 20 / 0.3;
    tcs.step(dt, [v, v, v * 1.3, v * 1.3], R, RWD);
    tcs.step(dt, [v, v, v * 1.3, v * 1.3], R, RWD);
    const first = tcs.throttleFactor;
    // e = 0.3 − 0.1 = 0.2 → 1 − 3·0.2 − 10·0.2·(1/120)
    expect(first).toBeCloseTo(1 - 3 * 0.2 - 10 * 0.2 / 120, 9);
    for (let i = 0; i < 20; i++) tcs.step(dt, [v, v, v * 1.3, v * 1.3], R, RWD);
    expect(tcs.throttleFactor).toBeLessThan(first);
    expect(tcs.brakePressure[2]).toBe(0);
    expect(tcs.active).toBe(true);
  });

  it('tek tekerlek patinajı (açık diferansiyel): yalnızca o tekerleğe fren basıncı', () => {
    const tcs = new Tcs(TEST_TCS);
    const v = 10 / 0.3;
    for (let i = 0; i < 4; i++) tcs.step(dt, [v, v, v * 1.0, v * 1.4], R, RWD);
    expect(tcs.brakePressure[3]).toBeCloseTo(Math.min(30e6 * (0.4 - 0.1), 4e6), 6);
    expect(tcs.brakePressure[2]).toBe(0);
    expect(tcs.brakePressure[0]).toBe(0);
  });

  it('önden çekişte referans arka tekerleklerden alınır', () => {
    const tcs = new Tcs(TEST_TCS);
    const v = 20 / 0.3;
    for (let i = 0; i < 4; i++) tcs.step(dt, [v * 1.5, v * 1.5, v, v], R, [true, true, false, false]);
    expect(tcs.slip[0]).toBeCloseTo(0.5, 9);
    expect(tcs.throttleFactor).toBeLessThan(1);
  });

  it('doğrulama', () => {
    expect(() => validateTcs({ ...TEST_TCS, sampleRate: 0 })).toThrow();
    expect(() => validateTcs({ ...TEST_TCS, kp: -1 })).toThrow();
  });
});
