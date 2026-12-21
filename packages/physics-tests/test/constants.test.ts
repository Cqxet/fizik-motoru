import { describe, expect, it } from 'vitest';
import { STANDARD_GRAVITY as CORE_G } from '@ccs/physics-core';
import { STANDARD_GRAVITY as UNITS_G } from '@ccs/units';

describe('paketler arası sabit tutarlılığı', () => {
  it('physics-core ve units aynı g₀ değerini kullanır (bilinçli tekrar, bkz. constants.ts)', () => {
    expect(CORE_G).toBe(UNITS_G);
    expect(CORE_G).toBe(9.80665);
  });
});
