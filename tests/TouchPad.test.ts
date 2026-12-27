import { describe, expect, it } from 'vitest';
import { stickKeys } from '../src/ui/TouchPad';

describe('touch stick', () => {
  it('ignores a resting thumb', () => {
    expect(stickKeys(0, 0)).toEqual([]);
    expect(stickKeys(8, -8)).toEqual([]);
  });

  it('holds one key for a straight push', () => {
    expect(stickKeys(0, -40)).toEqual(['KeyW']);
    expect(stickKeys(40, 5)).toEqual(['KeyD']);
  });

  it('holds two keys for a diagonal push', () => {
    expect(stickKeys(-30, 30)).toEqual(['KeyS', 'KeyA']);
  });

  it('never holds opposite keys', () => {
    for (let a = 0; a < 360; a += 5) {
      const keys = stickKeys(Math.cos((a * Math.PI) / 180) * 40, Math.sin((a * Math.PI) / 180) * 40);
      expect(keys.length).toBeGreaterThan(0);
      expect(keys.includes('KeyW') && keys.includes('KeyS')).toBe(false);
      expect(keys.includes('KeyA') && keys.includes('KeyD')).toBe(false);
    }
  });
});
