import { describe, it, expect } from 'vitest';
import { calculateOrderAllocation } from '../src/utils/walletPricing.js';

const settings = {
  restaurant_commission_bps: 1000,
};

describe('customer-funded delivery allocation', () => {
  it('adds the delivery fee to the customer total and pays it to the rider', () => {
    const quote = calculateOrderAllocation(500000, 20000, settings);
    expect(quote.customerTotalKobo).toBe(520000);
    expect(quote.customerDeliveryFeeKobo).toBe(20000);
    expect(quote.restaurantShareKobo).toBe(450000);
    expect(quote.riderPayoutKobo).toBe(20000);
    expect(quote.platformGrossCommissionKobo).toBe(50000);
    expect(quote.restaurantShareKobo + quote.riderPayoutKobo + quote.platformGrossCommissionKobo).toBe(quote.customerTotalKobo);
  });

  it('rejects commission rates above the configured maximum', () => {
    expect(() => calculateOrderAllocation(100, 0, {
      restaurant_commission_bps: 3001,
    })).toThrow(/Invalid/);
  });

  it('rejects negative and fractional money', () => {
    expect(() => calculateOrderAllocation(-1, 0, settings)).toThrow(/Invalid/);
    expect(() => calculateOrderAllocation(50000.5, 0, settings)).toThrow(/Invalid/);
    expect(() => calculateOrderAllocation(50000, -1, settings)).toThrow(/Invalid/);
  });

  it('supports zero commission and zero delivery', () => {
    const quote = calculateOrderAllocation(190000, 0, {
      restaurant_commission_bps: 0,
    });
    expect(quote.restaurantShareKobo).toBe(190000);
    expect(quote.riderPayoutKobo).toBe(0);
  });
});
