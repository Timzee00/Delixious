import { beforeEach, describe, expect, it, vi } from 'vitest';
import { checkoutRequestFingerprint, getCheckoutIdempotencyKey } from '../src/lib/checkoutIdempotency.js';

function createStorage() {
  const entries = new Map();
  return {
    getItem: key => entries.get(key) || null,
    setItem: (key, value) => entries.set(key, value),
    removeItem: key => entries.delete(key),
  };
}

describe('checkout idempotency key persistence', () => {
  let storage;

  beforeEach(() => {
    storage = createStorage();
    vi.stubGlobal('crypto', {
      randomUUID: vi.fn()
        .mockReturnValueOnce('attempt-1')
        .mockReturnValueOnce('attempt-2')
        .mockReturnValueOnce('attempt-3'),
    });
  });

  it('reuses a key for retries and rotates it when checkout details change', () => {
    const request = { fulfillment_method: 'pickup' };
    const cart = { items: [{ id: 'line-1', quantity: 2, selected_extras: [] }] };
    const fingerprint = checkoutRequestFingerprint(request, cart);

    expect(getCheckoutIdempotencyKey(fingerprint, false, storage)).toBe('attempt-1');
    expect(getCheckoutIdempotencyKey(fingerprint, false, storage)).toBe('attempt-1');
    expect(getCheckoutIdempotencyKey(checkoutRequestFingerprint({ ...request, fulfillment_method: 'rider_delivery' }, cart), false, storage)).toBe('attempt-2');
  });

  it('creates a new key only when explicitly requested after a failed attempt', () => {
    const fingerprint = checkoutRequestFingerprint({ fulfillment_method: 'pickup' }, { items: [] });
    expect(getCheckoutIdempotencyKey(fingerprint, false, storage)).toBe('attempt-1');
    expect(getCheckoutIdempotencyKey(fingerprint, true, storage)).toBe('attempt-2');
  });
});
