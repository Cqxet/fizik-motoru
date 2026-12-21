import { describe, expect, it } from 'vitest';
import { DriverInput, defaultDriverInputParams } from '../src/input/driver-input.ts';

const mk = () => new DriverInput(defaultDriverInputParams(8, 6));
function hold(d: DriverInput, seconds: number, hz: number, speed = 0) {
  let c = d.update(0, speed);
  for (let i = 0; i < Math.round(seconds * hz); i++) c = d.update(1 / hz, speed);
  return c;
}

describe('klavye sürüş girdisi', () => {
  it('gaz rampası: 0.25 s\'de tam gaz; sonuç fizik frekansından bağımsız', () => {
    const a = mk(), b = mk();
    a.keys.throttle = b.keys.throttle = true;
    a.gear = b.gear = 1;
    expect(hold(a, 0.125, 240).throttle).toBeCloseTo(0.5, 9);
    expect(hold(b, 0.125, 960).throttle).toBeCloseTo(0.5, 9);
    expect(hold(a, 0.2, 240).throttle).toBe(1);
  });

  it('direksiyon: hızla birlikte en büyük açı ve dönüş hızı azalır; bırakınca merkeze döner', () => {
    const d = mk();
    d.keys.left = true;
    const s0 = hold(d, 5, 240, 0).steering;
    const d2 = mk(); d2.keys.left = true;
    const s30 = hold(d2, 5, 240, 30).steering;
    expect(s0).toBeCloseTo(8, 9);
    expect(s30).toBeCloseTo(8 * 25 / 55, 9);
    d.keys.left = false;
    expect(hold(d, 5, 240, 0).steering).toBe(0);
  });

  it('vites: değişimden sonra 0.25 s debriyaj basılı ve gaz kesik; vites sınırları −1..6', () => {
    const d = mk();
    d.keys.throttle = true;
    d.shiftUp();
    const c = d.update(1 / 240, 0);
    expect(c.gear).toBe(1); expect(c.clutch).toBe(1); expect(c.throttle).toBe(0);
    const after = hold(d, 0.3, 240);
    expect(after.clutch).toBe(0); expect(after.throttle).toBeGreaterThan(0);
    for (let i = 0; i < 10; i++) d.shiftUp();
    expect(d.gear).toBe(6);
    for (let i = 0; i < 10; i++) d.shiftDown();
    expect(d.gear).toBe(-1);
  });

  it('boşta debriyaj basılı; fren ve el freni rampalı', () => {
    const d = mk();
    d.keys.brake = true; d.keys.handbrake = true;
    const c = hold(d, 1, 240);
    expect(c.clutch).toBe(1);
    expect(c.brake).toBe(1); expect(c.handbrake).toBe(1);
  });
});
