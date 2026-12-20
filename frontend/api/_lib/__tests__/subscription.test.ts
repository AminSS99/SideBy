import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { getFreeLimits, normalizePlan } from '../subscription.js';

describe('subscription', () => {
  describe('getFreeLimits', () => {
    const originalEnv = process.env;

    beforeEach(() => {
      vi.resetModules();
      process.env = { ...originalEnv };
    });

    afterEach(() => {
      process.env = originalEnv;
    });

    it('returns default limits when env vars are not set', () => {
      // Clear specific env vars
      delete process.env.FREE_COMPARISONS_PER_DAY;
      delete process.env.FREE_FOLLOWUPS_PER_DAY;
      delete process.env.FREE_REFRESHES_PER_DAY;
      delete process.env.FREE_EXPORTS_PER_DAY;
      delete process.env.FREE_WATCHLISTS_PER_DAY;

      const limits = getFreeLimits();

      expect(limits).toEqual({
        comparisonsPerDay: 1,
        followUpsPerDay: 1,
        refreshesPerDay: 1,
        exportsPerDay: 0,
        watchlistsPerDay: 2,
      });
    });

    it('returns limits parsed from env vars when they are set', () => {
      process.env.FREE_COMPARISONS_PER_DAY = '10';
      process.env.FREE_FOLLOWUPS_PER_DAY = '20';
      process.env.FREE_REFRESHES_PER_DAY = '5';
      process.env.FREE_EXPORTS_PER_DAY = '15';
      process.env.FREE_WATCHLISTS_PER_DAY = '8';

      const limits = getFreeLimits();

      expect(limits).toEqual({
        comparisonsPerDay: 10,
        followUpsPerDay: 20,
        refreshesPerDay: 5,
        exportsPerDay: 15,
        watchlistsPerDay: 8,
      });
    });

    it('falls back to safe defaults for non-integer or garbage env values', () => {
       process.env.FREE_COMPARISONS_PER_DAY = '10.5';
       process.env.FREE_FOLLOWUPS_PER_DAY = 'garbage'; // Number('garbage') is NaN

       const limits = getFreeLimits();

       expect(limits.comparisonsPerDay).toBe(1);
       expect(limits.followUpsPerDay).toBe(1);
    });
  });

  describe('normalizePlan', () => {
    const originalEnv = process.env;

    beforeEach(() => {
      vi.resetModules();
      process.env = { ...originalEnv };
    });

    afterEach(() => {
      process.env = originalEnv;
    });

    it('should return "free" when productId is null, undefined, or empty', () => {
      expect(normalizePlan(null)).toBe('free');
      expect(normalizePlan(undefined)).toBe('free');
      expect(normalizePlan('')).toBe('free');
    });

    it('should return "pro" only when productId matches DODO_PULSE_PRODUCT_ID env var', () => {
      delete process.env.DODO_PULSE_PRODUCT_ID;
      expect(normalizePlan('pdt_0Nrzf6obybKr33FbatC7E')).toBe('free');
      process.env.DODO_PULSE_PRODUCT_ID = 'test-pulse-id';
      expect(normalizePlan('test-pulse-id')).toBe('pro');
    });

    it('should return "team" only when productId matches DODO_CORE_PRODUCT_ID env var', () => {
      delete process.env.DODO_CORE_PRODUCT_ID;
      expect(normalizePlan('pdt_0Nrzf73Gpe7AI1SIhwero')).toBe('free');
      process.env.DODO_CORE_PRODUCT_ID = 'test-core-id';
      expect(normalizePlan('test-core-id')).toBe('team');
    });

    it('should return "business" only when productId matches DODO_ORBIT_PRODUCT_ID env var', () => {
      delete process.env.DODO_ORBIT_PRODUCT_ID;
      expect(normalizePlan('pdt_0NfcicJrWuxt3UI16T5Yk')).toBe('free');
      process.env.DODO_ORBIT_PRODUCT_ID = 'test-orbit-id';
      expect(normalizePlan('test-orbit-id')).toBe('business');
    });

    it('should return "free" when productId is unknown or legacy', () => {
      process.env.DODO_PRO_PRODUCT_ID = 'legacy-pro-id';
      expect(normalizePlan('legacy-pro-id')).toBe('free');
      expect(normalizePlan('unknown-id')).toBe('free');
    });
  });
});
