import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/config/supabase.js', () => ({ supabaseAdmin: { from: vi.fn() } }));
vi.mock('../src/utils/paystack.js', () => ({
  getPaystackEnvironment: vi.fn(() => 'test'),
  initializeTransaction: vi.fn(),
}));
vi.mock('../src/utils/checkoutIdempotency.js', () => ({
  claimCheckoutIdempotency: vi.fn(async () => ({ status: 'claimed', attempt: { id: 'attempt-1' } })),
  completeCheckoutIdempotency: vi.fn(async () => undefined),
  createCheckoutContextHash: vi.fn(() => 'b'.repeat(64)),
  createCheckoutRequestHash: vi.fn(() => 'a'.repeat(64)),
  failCheckoutIdempotency: vi.fn(async () => undefined),
  findCheckoutIdempotency: vi.fn(async () => null),
  linkCheckoutIdempotency: vi.fn(async () => undefined),
  validateCheckoutIdempotencyKey: vi.fn(key => {
    if (typeof key !== 'string') {
      const error = new Error('A valid Idempotency-Key header is required for checkout.');
      error.code = 'INVALID_IDEMPOTENCY_KEY';
      throw error;
    }
    return key;
  }),
}));

import { supabaseAdmin } from '../src/config/supabase.js';
import { getPaystackEnvironment, initializeTransaction } from '../src/utils/paystack.js';
import {
  claimCheckoutIdempotency,
  completeCheckoutIdempotency,
  createCheckoutContextHash,
  createCheckoutRequestHash,
  failCheckoutIdempotency,
  findCheckoutIdempotency,
  linkCheckoutIdempotency,
} from '../src/utils/checkoutIdempotency.js';
import { checkout } from '../src/controllers/orders.controller.js';
import { checkoutSchema } from '../src/schemas/orders.schema.js';
import { buildOrderPaymentJournal } from '../src/utils/orderPaymentJournal.js';

const deliveryDetails = {
  delivery_address: '12 Allen Avenue, Ikeja',
  delivery_state: 'Lagos',
  delivery_lat: 6.6018,
  delivery_lng: 3.3515,
};

function makeQuery(result, onInsert) {
  const query = {
    select: vi.fn(() => query),
    eq: vi.fn(() => query),
    insert: vi.fn(value => {
      if (onInsert) onInsert(value);
      return query;
    }),
    update: vi.fn(() => query),
    delete: vi.fn(() => query),
    single: vi.fn().mockImplementation(() => Promise.resolve(typeof result === 'function' ? result() : result)),
    maybeSingle: vi.fn().mockImplementation(() => Promise.resolve(typeof result === 'function' ? result() : result)),
    then: (resolve, reject) => Promise.resolve(typeof result === 'function' ? result() : result).then(resolve, reject),
  };
  return query;
}

function configureCheckout(method, replayOrders = null, cartItemOverrides = {}) {
  const inserted = { orders: [], orderItems: [], tracking: [], payments: [] };
  let orderQueryCount = 0;
  const restaurant = {
    id: 'restaurant-1',
    name: 'Lagos Kitchen',
    is_open: true,
    approval_status: 'approved',
    paystack_subaccount_code: 'SUB_test',
    state: method === 'pickup' ? null : 'Lagos',
    lat: method === 'pickup' ? null : 6.6018,
    lng: method === 'pickup' ? null : 3.3515,
    service_radius_km: method === 'pickup' ? null : 20,
    service_area_verified: method !== 'pickup',
  };

  supabaseAdmin.from.mockImplementation(table => {
    if (table === 'carts') {
      return makeQuery({ data: cartItemOverrides.emptyCart ? [] : [{ id: 'cart-1', restaurant_id: 'restaurant-1' }], error: null });
    }
    if (table === 'wallet_settings') {
      return makeQuery({ data: { restaurant_commission_bps: 1000, allow_interstate_delivery: false }, error: null });
    }
    if (table === 'delivery_zones') {
      return makeQuery({
        data: { state: 'Lagos', is_active: true, base_fee_kobo: 50000, per_km_fee_kobo: 0, included_distance_km: 0, max_distance_km: 20 },
        error: null,
      });
    }
    if (table === 'cart_items') {
      return makeQuery({
        data: [{
          quantity: cartItemOverrides.quantity ?? 2,
          special_instructions: cartItemOverrides.special_instructions ?? null,
          selected_extras: cartItemOverrides.selected_extras ?? [],
          menu_items: { id: 'item-1', name: 'Jollof rice', price: cartItemOverrides.price ?? '1000.00', is_available: cartItemOverrides.available ?? true, restaurant_id: 'restaurant-1', extras: [] },
        }],
        error: null,
      });
    }
    if (table === 'restaurants') return makeQuery({ data: restaurant, error: null });
    if (table === 'orders') {
      if (replayOrders) return makeQuery({ data: replayOrders, error: null });
      orderQueryCount += 1;
      if (orderQueryCount === 1) {
        return makeQuery(() => ({ data: { id: 'order-1', ...inserted.orders[0] }, error: null }), value => inserted.orders.push(value));
      }
      return makeQuery({ error: null });
    }
    if (table === 'order_items') {
      return makeQuery({ error: null }, value => inserted.orderItems.push(value));
    }
    if (table === 'delivery_tracking') {
      return makeQuery({ error: null }, value => inserted.tracking.push(value));
    }
    if (table === 'payments') {
      return makeQuery({ error: null }, value => inserted.payments.push(value));
    }
    throw new Error(`Unexpected table: ${table}`);
  });

  initializeTransaction.mockResolvedValue({
    status: true,
    data: { authorization_url: 'https://paystack.test/authorize', access_code: 'access-test' },
  });

  return inserted;
}

async function submitCheckout(fulfillment_method) {
  const inserted = configureCheckout(fulfillment_method);
  const req = {
    get: vi.fn(() => 'checkout-attempt-0001'),
    body: fulfillment_method === 'pickup'
      ? { fulfillment_method }
      : { fulfillment_method, ...deliveryDetails },
    user: { id: 'customer-1', email: 'customer@example.com' },
  };
  const res = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
  };
  const next = vi.fn();

  await checkout(req, res, next);

  expect(next).not.toHaveBeenCalled();
  expect(res.status).toHaveBeenCalledWith(201);
  expect(claimCheckoutIdempotency).toHaveBeenCalledWith(expect.objectContaining({
    userId: 'customer-1',
    key: 'checkout-attempt-0001',
    requestHash: 'a'.repeat(64),
  }));
  expect(createCheckoutRequestHash).toHaveBeenCalledWith(req.body, expect.objectContaining({
    prepared: expect.arrayContaining([expect.objectContaining({
      idempotencyItems: expect.arrayContaining([expect.objectContaining({
        menu_item_id: 'item-1',
        quantity: 2,
        unit_price_kobo: 100000,
        line_total_kobo: 200000,
      })]),
    })]),
  }));
  expect(createCheckoutRequestHash.mock.invocationCallOrder[0])
    .toBeLessThan(claimCheckoutIdempotency.mock.invocationCallOrder[0]);
  expect(completeCheckoutIdempotency).toHaveBeenCalledOnce();
  expect(failCheckoutIdempotency).not.toHaveBeenCalled();
  expect(linkCheckoutIdempotency).toHaveBeenCalledTimes(2);
  expect(initializeTransaction).toHaveBeenCalledOnce();
  return { inserted, res };
}

function expectJournalReconciles(order, reference) {
  const journal = buildOrderPaymentJournal({
    reference,
    checkout_group_id: order.checkout_group_id,
    amount: order.total_amount,
  }, [{
    ...order,
    restaurant_wallet_account_id: 'a0b1c2d3-e4f5-4678-9abc-def012345678',
  }]);
  expect(journal.lines.reduce((sum, line) => sum + (line.side === 'debit' ? line.amountKobo : -line.amountKobo), 0)).toBe(0);
  return journal;
}

describe('checkout fulfilment options', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getPaystackEnvironment.mockReturnValue('test');
    claimCheckoutIdempotency.mockResolvedValue({ status: 'claimed', attempt: { id: 'attempt-1' } });
    completeCheckoutIdempotency.mockResolvedValue(undefined);
    failCheckoutIdempotency.mockResolvedValue(undefined);
    linkCheckoutIdempotency.mockResolvedValue(undefined);
    createCheckoutContextHash.mockReturnValue('b'.repeat(64));
    createCheckoutRequestHash.mockReturnValue('a'.repeat(64));
    findCheckoutIdempotency.mockResolvedValue(null);
  });

  it('creates pickup orders without delivery location, zone checks, or rider tracking', async () => {
    const { inserted } = await submitCheckout('pickup');
    const order = inserted.orders[0];

    expect(order).toMatchObject({
      fulfillment_method: 'pickup',
      delivery_address: null,
      delivery_lat: null,
      delivery_lng: null,
      delivery_zone_state: null,
      destination_state: null,
      delivery_distance_km: null,
      delivery_fee: 0,
      customer_delivery_fee_kobo: 0,
      rider_payout_amount: 0,
      restaurant_delivery_cost_kobo: 0,
      total_amount: 2000,
      restaurant_net_amount: 1800,
    });
    expect(inserted.payments[0].amount).toBe(2000);
    expect(initializeTransaction).toHaveBeenCalledWith(expect.objectContaining({
      amountKobo: 200000,
      splitSubaccounts: [{ subaccount: 'SUB_test', shareKobo: 180000 }],
    }));
    expectJournalReconciles(order, 'delixious_pickup_payment');
    expect(supabaseAdmin.from).not.toHaveBeenCalledWith('delivery_zones');
    expect(supabaseAdmin.from).not.toHaveBeenCalledWith('delivery_tracking');
  });

  it('allocates restaurant-managed delivery charges to the restaurant without a rider', async () => {
    const { inserted } = await submitCheckout('restaurant_delivery');
    const order = inserted.orders[0];

    expect(order).toMatchObject({
      fulfillment_method: 'restaurant_delivery',
      delivery_address: deliveryDetails.delivery_address,
      delivery_fee: 500,
      customer_delivery_fee_kobo: 50000,
      rider_payout_amount: 0,
      restaurant_delivery_cost_kobo: 50000,
      total_amount: 2500,
      restaurant_net_amount: 2300,
    });
    expect(inserted.payments[0].amount).toBe(2500);
    expect(initializeTransaction).toHaveBeenCalledWith(expect.objectContaining({
      amountKobo: 250000,
      splitSubaccounts: [{ subaccount: 'SUB_test', shareKobo: 230000 }],
    }));
    expectJournalReconciles(order, 'delixious_restaurant_delivery_payment');
    expect(supabaseAdmin.from).toHaveBeenCalledWith('delivery_zones');
    expect(supabaseAdmin.from).not.toHaveBeenCalledWith('delivery_tracking');
  });

  it('preserves independent rider dispatch and payout allocation', async () => {
    const { inserted } = await submitCheckout('rider_delivery');
    const order = inserted.orders[0];

    expect(order).toMatchObject({
      fulfillment_method: 'rider_delivery',
      delivery_address: deliveryDetails.delivery_address,
      delivery_fee: 500,
      rider_payout_amount: 500,
      restaurant_delivery_cost_kobo: 0,
      total_amount: 2500,
      restaurant_net_amount: 1800,
    });
    expect(inserted.payments[0].amount).toBe(2500);
    expect(initializeTransaction).toHaveBeenCalledWith(expect.objectContaining({
      amountKobo: 250000,
      splitSubaccounts: [{ subaccount: 'SUB_test', shareKobo: 180000 }],
    }));
    expectJournalReconciles(order, 'delixious_rider_delivery_payment');
    expect(inserted.tracking).toEqual([{ order_id: 'order-1', status: 'pending' }]);
  });

  it('replays an initialized checkout without creating another Paystack transaction', async () => {
    const storedResponse = {
      message: 'Orders created. Redirect the customer to Paystack to complete payment.',
      checkout_group_id: 'group-1',
      quote: { fulfillment_method: 'pickup', total_amount: 2000 },
      payment: { reference: 'delixious_existing', authorization_url: 'https://paystack.test/authorize' },
    };
    configureCheckout('pickup', [{ id: 'order-1', checkout_group_id: 'group-1', user_id: 'customer-1' }]);
    claimCheckoutIdempotency.mockResolvedValue({
      status: 'initialized',
      response: storedResponse,
      checkoutGroupId: 'group-1',
    });
    const req = {
      get: vi.fn(() => 'checkout-attempt-0001'),
      body: { fulfillment_method: 'pickup' },
      user: { id: 'customer-1', email: 'customer@example.com' },
    };
    const res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn().mockReturnThis(),
    };

    await checkout(req, res, vi.fn());

    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.json).toHaveBeenCalledWith({
      ...storedResponse,
      orders: [{ id: 'order-1', checkout_group_id: 'group-1', user_id: 'customer-1' }],
    });
    expect(initializeTransaction).not.toHaveBeenCalled();
    expect(completeCheckoutIdempotency).not.toHaveBeenCalled();
  });

  it('replays the initialized payment after successful payment cleanup empties the cart', async () => {
    const storedResponse = {
      message: 'Orders created. Redirect the customer to Paystack to complete payment.',
      checkout_group_id: 'group-1',
      quote: { fulfillment_method: 'pickup', total_amount: 2000 },
      payment: { reference: 'delixious_existing', authorization_url: 'https://paystack.test/authorize' },
    };
    const storedOrders = [{ id: 'order-1', checkout_group_id: 'group-1', user_id: 'customer-1' }];
    configureCheckout('pickup', storedOrders, { emptyCart: true });
    findCheckoutIdempotency.mockResolvedValue({
      status: 'initialized',
      response: storedResponse,
      checkoutGroupId: 'group-1',
    });
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() };

    await checkout({
      get: vi.fn(() => 'checkout-attempt-0001'),
      body: { fulfillment_method: 'pickup' },
      user: { id: 'customer-1', email: 'customer@example.com' },
    }, res, vi.fn());

    expect(findCheckoutIdempotency).toHaveBeenCalledWith({
      userId: 'customer-1',
      key: 'checkout-attempt-0001',
      requestContextHash: 'b'.repeat(64),
    });
    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.json).toHaveBeenCalledWith({ ...storedResponse, orders: storedOrders });
    expect(initializeTransaction).not.toHaveBeenCalled();
    expect(completeCheckoutIdempotency).not.toHaveBeenCalled();
  });

  it('replays the initialized payment when the original cart item is no longer available', async () => {
    const storedResponse = {
      message: 'Orders created. Redirect the customer to Paystack to complete payment.',
      checkout_group_id: 'group-1',
      quote: { fulfillment_method: 'pickup', total_amount: 2000 },
      payment: { reference: 'delixious_existing', authorization_url: 'https://paystack.test/authorize' },
    };
    const storedOrders = [{ id: 'order-1', checkout_group_id: 'group-1', user_id: 'customer-1' }];
    configureCheckout('pickup', storedOrders, { available: false });
    findCheckoutIdempotency.mockResolvedValue({
      status: 'initialized',
      response: storedResponse,
      checkoutGroupId: 'group-1',
    });
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() };

    await checkout({
      get: vi.fn(() => 'checkout-attempt-0001'),
      body: { fulfillment_method: 'pickup' },
      user: { id: 'customer-1', email: 'customer@example.com' },
    }, res, vi.fn());

    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.json).toHaveBeenCalledWith({ ...storedResponse, orders: storedOrders });
    expect(initializeTransaction).not.toHaveBeenCalled();
  });

  it('rejects a retry when the server-calculated menu price has changed', async () => {
    let firstRequestHash;
    createCheckoutRequestHash.mockImplementation((input, result) => String(
      result.prepared[0].idempotencyItems[0].unit_price_kobo
    ));
    claimCheckoutIdempotency.mockImplementation(async ({ requestHash }) => {
      if (firstRequestHash === undefined) {
        firstRequestHash = requestHash;
        return { status: 'claimed', attempt: { id: 'attempt-1' } };
      }
      return requestHash === firstRequestHash ? { status: 'initialized', response: {}, checkoutGroupId: 'group-1' } : { status: 'conflict' };
    });

    configureCheckout('pickup', null, { price: '1000.00' });
    const firstRes = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() };
    await checkout({
      get: vi.fn(() => 'checkout-attempt-0001'),
      body: { fulfillment_method: 'pickup' },
      user: { id: 'customer-1', email: 'customer@example.com' },
    }, firstRes, vi.fn());
    expect(firstRes.status).toHaveBeenCalledWith(201);

    configureCheckout('pickup', null, { price: '1200.00' });
    const retryRes = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() };
    await checkout({
      get: vi.fn(() => 'checkout-attempt-0001'),
      body: { fulfillment_method: 'pickup' },
      user: { id: 'customer-1', email: 'customer@example.com' },
    }, retryRes, vi.fn());

    expect(retryRes.status).toHaveBeenCalledWith(409);
    expect(initializeTransaction).toHaveBeenCalledOnce();
  });

  it('rejects reuse of a key when the server cart contents have changed', async () => {
    let firstRequestHash;
    createCheckoutRequestHash.mockImplementation((input, result) => JSON.stringify(
      result.prepared.flatMap(row => row.idempotencyItems)
    ));
    claimCheckoutIdempotency.mockImplementation(async ({ requestHash }) => {
      if (firstRequestHash === undefined) {
        firstRequestHash = requestHash;
        return { status: 'claimed', attempt: { id: 'attempt-1' } };
      }
      return requestHash === firstRequestHash ? { status: 'claimed', attempt: { id: 'attempt-2' } } : { status: 'conflict' };
    });

    configureCheckout('pickup', null, { quantity: 2 });
    const firstResponse = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn().mockReturnThis(),
    };
    await checkout({
      get: vi.fn(() => 'checkout-attempt-0001'),
      body: { fulfillment_method: 'pickup' },
      user: { id: 'customer-1', email: 'customer@example.com' },
    }, firstResponse, vi.fn());
    expect(firstResponse.status).toHaveBeenCalledWith(201);

    configureCheckout('pickup', null, { quantity: 3 });
    supabaseAdmin.from.mockClear();
    const secondResponse = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn().mockReturnThis(),
    };
    await checkout({
      get: vi.fn(() => 'checkout-attempt-0001'),
      body: { fulfillment_method: 'pickup' },
      user: { id: 'customer-1', email: 'customer@example.com' },
    }, secondResponse, vi.fn());

    expect(secondResponse.status).toHaveBeenCalledWith(409);
    expect(createCheckoutRequestHash.mock.calls[0][1].prepared[0].idempotencyItems[0].quantity).toBe(2);
    expect(createCheckoutRequestHash.mock.calls[1][1].prepared[0].idempotencyItems[0].quantity).toBe(3);
    expect(supabaseAdmin.from).not.toHaveBeenCalledWith('orders');
    expect(supabaseAdmin.from).not.toHaveBeenCalledWith('payments');
    expect(initializeTransaction).toHaveBeenCalledOnce();
  });

  it('rejects a checkout without an idempotency key before creating orders or payments', async () => {
    configureCheckout('pickup');
    const req = {
      get: vi.fn(() => undefined),
      body: { fulfillment_method: 'pickup' },
      user: { id: 'customer-1', email: 'customer@example.com' },
    };
    const res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn().mockReturnThis(),
    };

    await checkout(req, res, vi.fn());

    expect(res.status).toHaveBeenCalledWith(400);
    expect(supabaseAdmin.from).not.toHaveBeenCalledWith('orders');
    expect(supabaseAdmin.from).not.toHaveBeenCalledWith('payments');
    expect(initializeTransaction).not.toHaveBeenCalled();
  });

  it('fails and links a checkout attempt when Paystack initialization fails', async () => {
    configureCheckout('pickup');
    initializeTransaction.mockRejectedValue(new Error('provider timeout'));
    const req = {
      get: vi.fn(() => 'checkout-attempt-0001'),
      body: { fulfillment_method: 'pickup' },
      user: { id: 'customer-1', email: 'customer@example.com' },
    };
    const res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn().mockReturnThis(),
    };
    const next = vi.fn();

    await checkout(req, res, next);

    expect(res.status).toHaveBeenCalledWith(502);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'PAYSTACK_INITIALIZATION_FAILED' }));
    expect(failCheckoutIdempotency).toHaveBeenCalledWith(
      'attempt-1',
      'PAYSTACK_INITIALIZATION_FAILED',
      expect.any(String),
      expect.stringMatching(/^delixious_/),
    );
    expect(next).not.toHaveBeenCalled();
  });

  it('accepts each supported option and rejects missing or conflicting delivery details', () => {
    expect(checkoutSchema.safeParse({ fulfillment_method: 'pickup' }).success).toBe(true);
    expect(checkoutSchema.safeParse({ fulfillment_method: 'restaurant_delivery', ...deliveryDetails }).success).toBe(true);
    expect(checkoutSchema.safeParse({ fulfillment_method: 'rider_delivery', ...deliveryDetails }).success).toBe(true);
    const clientPriced = checkoutSchema.safeParse({
      fulfillment_method: 'rider_delivery',
      ...deliveryDetails,
      subtotal: 1,
      delivery_fee: 0,
      total_amount: 1,
    });
    expect(clientPriced.success).toBe(true);
    expect(clientPriced.data).not.toHaveProperty('total_amount');

    for (const invalid of [
      { fulfillment_method: 'pickup', delivery_address: deliveryDetails.delivery_address },
      { fulfillment_method: 'pickup', delivery_lat: deliveryDetails.delivery_lat },
      { fulfillment_method: 'restaurant_delivery' },
      { fulfillment_method: 'rider_delivery', ...deliveryDetails, delivery_lng: undefined },
      { fulfillment_method: 'rider_delivery', ...deliveryDetails, delivery_lat: true },
      { fulfillment_method: 'bike_delivery', ...deliveryDetails },
    ]) {
      expect(checkoutSchema.safeParse(invalid).success).toBe(false);
    }
  });
});
