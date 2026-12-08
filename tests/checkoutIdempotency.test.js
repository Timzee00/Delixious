import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/config/supabase.js', () => ({ supabaseAdmin: { from: vi.fn() } }));

import { supabaseAdmin } from '../src/config/supabase.js';
import {
  claimCheckoutIdempotency,
  completeCheckoutIdempotency,
  createCheckoutContextHash,
  createCheckoutRequestHash,
  failCheckoutIdempotency,
  findCheckoutIdempotency,
  linkCheckoutIdempotency,
  validateCheckoutIdempotencyKey,
} from '../src/utils/checkoutIdempotency.js';

function makeCheckoutQuote({
  cartId = 'cart-1',
  restaurantId = 'restaurant-1',
  menuItemId = 'item-1',
  quantity = 2,
  specialInstructions = null,
} = {}) {
  const foodKobo = 100000 * quantity;
  const commissionKobo = Math.round(foodKobo / 10);
  return {
    fulfillmentMethod: 'pickup',
    state: null,
    settings: { restaurant_commission_bps: 1000, allow_interstate_delivery: false },
    grandTotalKobo: foodKobo,
    prepared: [{
      cart: { id: cartId },
      restaurant: {
        id: restaurantId,
        name: 'Lagos Kitchen',
        paystack_subaccount_code: 'SUB_test',
      },
      idempotencyItems: [{
        menu_item_id: menuItemId,
        name: 'Jollof rice',
        unit_price_kobo: 100000,
        quantity,
        special_instructions: specialInstructions,
        line_total_kobo: foodKobo,
        extras: [],
      }],
      foodKobo,
      deliveryKobo: 0,
      distanceKm: null,
      allocation: {
        customerTotalKobo: foodKobo,
        customerDeliveryFeeKobo: 0,
        restaurantCommissionKobo: commissionKobo,
        restaurantDeliveryCostKobo: 0,
        riderCommissionBps: 0,
        riderCommissionKobo: 0,
        riderPayoutKobo: 0,
        restaurantShareKobo: foodKobo - commissionKobo,
        platformGrossCommissionKobo: commissionKobo,
      },
    }],
  };
}

describe('checkout idempotency', () => {
  beforeEach(() => vi.clearAllMocks());

  it('requires a sufficiently long, safe idempotency key', () => {
    expect(validateCheckoutIdempotencyKey('checkout-attempt-001')).toBe('checkout-attempt-001');
    expect(() => validateCheckoutIdempotencyKey('short')).toThrow(/Idempotency-Key/);
    expect(() => validateCheckoutIdempotencyKey('invalid key with spaces')).toThrow(/Idempotency-Key/);
  });

  it('hashes normalized fulfilment context independently from server-calculated prices', () => {
    const request = {
      fulfillment_method: 'restaurant_delivery',
      delivery_address: '  12 Allen Avenue, Ikeja  ',
      delivery_state: '  Lagos  ',
      delivery_lat: '6.6018',
      delivery_lng: '3.3515',
    };
    const hash = createCheckoutContextHash(request);

    expect(hash).toMatch(/^[a-f0-9]{64}$/);
    expect(createCheckoutContextHash({
      ...request,
      delivery_address: '12 Allen Avenue, Ikeja',
      delivery_state: 'lagos',
      delivery_lat: 6.6018,
      delivery_lng: 3.3515,
    })).toBe(hash);
    expect(createCheckoutContextHash({ ...request, delivery_address: 'Different address' })).not.toBe(hash);
    expect(createCheckoutContextHash({ ...request, fulfillment_method: 'pickup' })).not.toBe(hash);
  });

  it('only replays an initialized checkout when the fulfilment context matches', async () => {
    const response = { checkout_group_id: 'group-1', payment: { reference: 'delixious_reference' } };
    const query = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn()
        .mockResolvedValueOnce({
          data: { id: 'attempt-1', state: 'initialized', request_context_hash: 'context-hash', response_payload: response, checkout_group_id: 'group-1' },
          error: null,
        })
        .mockResolvedValueOnce({
          data: { id: 'attempt-1', state: 'initialized', request_context_hash: 'different-context', response_payload: response, checkout_group_id: 'group-1' },
          error: null,
        })
        .mockResolvedValueOnce({
          data: { id: 'attempt-1', state: 'initialized', request_context_hash: null, response_payload: response, checkout_group_id: 'group-1' },
          error: null,
        }),
    };
    supabaseAdmin.from.mockReturnValue(query);

    const replay = await findCheckoutIdempotency({ userId: 'customer-1', key: 'checkout-attempt-001', requestContextHash: 'context-hash' });
    const conflict = await findCheckoutIdempotency({ userId: 'customer-1', key: 'checkout-attempt-001', requestContextHash: 'context-hash' });
    const legacyAttempt = await findCheckoutIdempotency({ userId: 'customer-1', key: 'checkout-attempt-001', requestContextHash: 'context-hash' });

    expect(replay).toMatchObject({ status: 'initialized', response, checkoutGroupId: 'group-1' });
    expect(conflict).toEqual({ status: 'conflict' });
    expect(legacyAttempt).toEqual({ status: 'conflict' });
    expect(supabaseAdmin.from).toHaveBeenCalledTimes(3);
  });

  it('hashes server cart contents and calculated totals without trusting client price fields', () => {
    const request = {
      fulfillment_method: 'pickup',
      total_amount: 1,
    };
    const checkout = makeCheckoutQuote();
    const hash = createCheckoutRequestHash(request, checkout);

    expect(hash).toMatch(/^[a-f0-9]{64}$/);
    expect(createCheckoutRequestHash({ ...request, total_amount: 999999 }, checkout)).toBe(hash);
    expect(createCheckoutRequestHash(request, makeCheckoutQuote({ quantity: 3 }))).not.toBe(hash);
    expect(createCheckoutRequestHash(request, makeCheckoutQuote({ specialInstructions: 'No onions' }))).not.toBe(hash);
    expect(createCheckoutRequestHash(request, {
      ...checkout,
      grandTotalKobo: checkout.grandTotalKobo + 100,
    })).not.toBe(hash);
  });

  it('produces the same hash when the database returns carts in a different order', () => {
    const request = { fulfillment_method: 'pickup' };
    const first = makeCheckoutQuote({ cartId: 'cart-a', restaurantId: 'restaurant-a', menuItemId: 'item-a' });
    const second = makeCheckoutQuote({ cartId: 'cart-b', restaurantId: 'restaurant-b', menuItemId: 'item-b', quantity: 1 });
    const checkout = {
      ...first,
      grandTotalKobo: first.grandTotalKobo + second.grandTotalKobo,
      prepared: [...first.prepared, ...second.prepared],
    };
    const reordered = { ...checkout, prepared: [...checkout.prepared].reverse() };

    expect(createCheckoutRequestHash(request, reordered)).toBe(createCheckoutRequestHash(request, checkout));
  });

  it('hashes normalized fulfilment details without trusting client price fields', () => {
    const request = {
      fulfillment_method: 'restaurant_delivery',
      delivery_address: '12 Main St',
      delivery_state: 'Lagos',
      delivery_lat: 6.5,
      delivery_lng: 3.4,
    };
    const checkout = makeCheckoutQuote();
    checkout.fulfillmentMethod = 'restaurant_delivery';
    checkout.state = 'Lagos';
    checkout.grandTotalKobo += 50000;
    checkout.prepared[0].deliveryKobo = 50000;
    checkout.prepared[0].distanceKm = 2.5;
    checkout.prepared[0].allocation.customerTotalKobo += 50000;
    checkout.prepared[0].allocation.customerDeliveryFeeKobo = 50000;
    checkout.prepared[0].allocation.riderPayoutKobo = 50000;
    const hash = createCheckoutRequestHash(request, checkout);

    expect(hash).toMatch(/^[a-f0-9]{64}$/);
    expect(createCheckoutRequestHash({ ...request, total_amount: 1 }, checkout)).toBe(hash);
    expect(createCheckoutRequestHash({ ...request, delivery_lat: 6.6 }, checkout)).not.toBe(hash);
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
