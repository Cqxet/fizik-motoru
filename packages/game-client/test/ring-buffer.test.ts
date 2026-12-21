import { describe, expect, it } from 'vitest';
import { TelemetryRing } from '../src/telemetry/ring-buffer.ts';

describe('TelemetryRing', () => {
  it('kapasite dolmadan sırayı korur', () => {
    const r = new TelemetryRing(4, 2);
    r.push(0, [1, 10]);
    r.push(1, [2, 20]);
    expect(r.toArrays()).toEqual({ t: [0, 1], ch: [[1, 2], [10, 20]] });
  });

  it('taşınca en eski örnekleri atar, sıra eskiden yeniye', () => {
    const r = new TelemetryRing(3, 1);
    for (let i = 0; i < 7; i++) r.push(i, [i * i]);
    expect(r.length).toBe(3);
    expect(r.toArrays()).toEqual({ t: [4, 5, 6], ch: [[16, 25, 36]] });
  });

  it('kanal sayısı uyuşmazsa hata verir; clear boşaltır', () => {
    const r = new TelemetryRing(3, 2);
    expect(() => r.push(0, [1])).toThrow();
    r.push(0, [1, 2]);
    r.clear();
    expect(r.toArrays().t).toEqual([]);
  });
});
