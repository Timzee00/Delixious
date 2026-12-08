import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/config/supabase.js', () => ({ supabaseAdmin: { from: vi.fn() } }));

import { supabaseAdmin } from '../src/config/supabase.js';
import {
  claimCheckoutIdempotency,
  completeCheckoutIdempotency,
  createCheckoutRequestHash,
  failCheckoutIdempotency,
  linkCheckoutIdempotency,
  validateCheckoutIdempotencyKey,
} from '../src/utils/checkoutIdempotency.js';

describe('checkout idempotency', () => {
  beforeEach(() => vi.clearAllMocks());

  it('requires a sufficiently long, safe idempotency key', () => {
    expect(validateCheckoutIdempotencyKey('checkout-attempt-001')).toBe('checkout-attempt-001');
    expect(() => validateCheckoutIdempotencyKey('short')).toThrow(/Idempotency-Key/);
    expect(() => validateCheckoutIdempotencyKey('invalid key with spaces')).toThrow(/Idempotency-Key/);
  });

  it('hashes fulfilment details without trusting client price fields', () => {
    const request = {
      fulfillment_method: 'restaurant_delivery',
      delivery_address: '12 Main St',
      delivery_state: 'Lagos',
      delivery_lat: 6.5,
      delivery_lng: 3.4,
    };
    const hash = createCheckoutRequestHash(request);
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
    expect(createCheckoutRequestHash({ ...request, total_amount: 1 })).toBe(hash);
    expect(createCheckoutRequestHash({ ...request, delivery_lat: 6.6 })).not.toBe(hash);
  });

  it('claims a new key and returns the existing initialized response on an exact retry', async () => {
    const response = { checkout_group_id: 'group-1', payment: { reference: 'delixious_reference' } };
    const query = {
      insert: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn()
        .mockResolvedValueOnce({
          data: { id: 'attempt-1', state: 'processing', request_hash: 'hash-1' },
          error: null,
        })
        .mockResolvedValueOnce({
          data: null,
          error: { code: '23505' },
        })
        .mockResolvedValueOnce({
          data: {
            id: 'attempt-1',
            state: 'initialized',
            request_hash: 'hash-1',
            response_payload: response,
            checkout_group_id: 'group-1',
          },
          error: null,
        }),
    };
    supabaseAdmin.from.mockReturnValue(query);

    const first = await claimCheckoutIdempotency({ userId: 'customer-1', key: 'checkout-attempt-001', requestHash: 'hash-1' });
    const retry = await claimCheckoutIdempotency({ userId: 'customer-1', key: 'checkout-attempt-001', requestHash: 'hash-1' });

    expect(first).toMatchObject({ status: 'claimed', attempt: { id: 'attempt-1' } });
    expect(retry).toMatchObject({ status: 'initialized', response, checkoutGroupId: 'group-1' });
    expect(supabaseAdmin.from).toHaveBeenCalledTimes(3);
  });

  it('rejects reusing a key for changed checkout contents', async () => {
    const query = {
      insert: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn()
        .mockResolvedValueOnce({ data: null, error: { code: '23505' } })
        .mockResolvedValueOnce({
          data: { id: 'attempt-1', state: 'initialized', request_hash: 'old-hash' },
          error: null,
        }),
    };
    supabaseAdmin.from.mockReturnValue(query);

    const result = await claimCheckoutIdempotency({
      userId: 'customer-1',
      key: 'checkout-attempt-001',
      requestHash: 'new-hash',
    });

    expect(result).toEqual({ status: 'conflict' });
  });

  it('finalizes a claimed checkout with its stable payment reference and response', async () => {
    const query = {
      update: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({ data: { id: 'attempt-1' }, error: null }),
    };
    supabaseAdmin.from.mockReturnValue(query);

    await completeCheckoutIdempotency('attempt-1', 'group-1', 'delixious_payment_1', {
      checkout_group_id: 'group-1',
      payment: { reference: 'delixious_payment_1', authorization_url: 'https://paystack.test/authorize' },
    });

    expect(query.update).toHaveBeenCalledWith(expect.objectContaining({
      state: 'initialized',
      checkout_group_id: 'group-1',
      payment_reference: 'delixious_payment_1',
    }));
    expect(query.eq).toHaveBeenNthCalledWith(2, 'state', 'processing');
  });

  it('links the idempotency claim to the order group and provider reference before initialization', async () => {
    const query = {
      update: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({ data: { id: 'attempt-1' }, error: null }),
    };
    supabaseAdmin.from.mockReturnValue(query);

    await linkCheckoutIdempotency('attempt-1', 'group-1', 'delixious_payment_1');

    expect(query.update).toHaveBeenCalledWith(expect.objectContaining({
      checkout_group_id: 'group-1',
      payment_reference: 'delixious_payment_1',
    }));
    expect(query.eq).toHaveBeenNthCalledWith(2, 'state', 'processing');
  });

  it('marks failed attempts terminal so an ambiguous retry cannot create a second charge', async () => {
    const query = {
      update: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      then: resolve => Promise.resolve({ error: null }).then(resolve),
    };
    supabaseAdmin.from.mockReturnValue(query);

    await failCheckoutIdempotency('attempt-1', 'PAYSTACK_INITIALIZATION_FAILED', 'group-1', 'delixious_payment_1');

    expect(query.update).toHaveBeenCalledWith(expect.objectContaining({
      state: 'failed',
      checkout_group_id: 'group-1',
      payment_reference: 'delixious_payment_1',
      error_code: 'PAYSTACK_INITIALIZATION_FAILED',
    }));
    expect(query.eq).toHaveBeenNthCalledWith(2, 'state', 'processing');
  });
});
