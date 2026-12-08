import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/config/supabase.js', () => ({ supabaseAdmin: { from: vi.fn() } }));

import { supabaseAdmin } from '../src/config/supabase.js';
import { updateOrderStatus } from '../src/controllers/orders.controller.js';
import { updateOrderStatusSchema } from '../src/schemas/orders.schema.js';

const OWNER_ID = 'restaurant-owner';

function configureStatusUpdate(order, { updateResult = true } = {}) {
  const lookup = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    single: vi.fn().mockResolvedValue({ data: order, error: null }),
  };
  let patch;
  const update = {
    update: vi.fn(value => {
      patch = value;
      return update;
    }),
    eq: vi.fn().mockReturnThis(),
    is: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockImplementation(() => Promise.resolve({
      data: updateResult ? { ...order, ...patch } : null,
      error: null,
    })),
  };
  let orderCalls = 0;
  supabaseAdmin.from.mockImplementation(table => {
    if (table !== 'orders') throw new Error(`Unexpected table: ${table}`);
    return orderCalls++ === 0 ? lookup : update;
  });
  return { update };
}

function request(order, status, { userId = OWNER_ID, role = 'restaurant_owner' } = {}) {
  return {
    params: { id: order.id },
    body: { status },
    user: { id: userId },
    profile: { role },
  };
}

function response() {
  return { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() };
}

async function transition(order, status) {
  const { update } = configureStatusUpdate(order);
  const res = response();
  const next = vi.fn();

  await updateOrderStatus(request(order, status), res, next);

  expect(next).not.toHaveBeenCalled();
  expect(res.status).not.toHaveBeenCalled();
  expect(update.update).toHaveBeenCalledWith({ status });
  return res.json.mock.calls[0][0].order;
}

function paidOrder(fulfillment_method, status = 'pending') {
  return {
    id: `${fulfillment_method}-order`,
    status,
    payment_status: 'paid',
    payment_reference: 'paystack-reference',
    fulfillment_method,
    user_id: 'customer',
    restaurants: { owner_id: OWNER_ID },
  };
}

describe('restaurant order lifecycle', () => {
  beforeEach(() => vi.clearAllMocks());

  it('accepts, prepares, marks pickup ready, then records collection', async () => {
    let order = paidOrder('pickup');
    order = await transition(order, 'confirmed');
    order = await transition(order, 'preparing');
    order = await transition(order, 'ready_for_pickup');
    order = await transition(order, 'delivered');

    expect(order.status).toBe('delivered');
  });

  it('accepts, prepares, dispatches, and completes restaurant-managed delivery', async () => {
    let order = paidOrder('restaurant_delivery');
    order = await transition(order, 'confirmed');
    order = await transition(order, 'preparing');
    order = await transition(order, 'out_for_delivery');
    order = await transition(order, 'delivered');

    expect(order.status).toBe('delivered');
  });

  it('allows the restaurant to reject a paid pending order', async () => {
    const order = await transition(paidOrder('pickup'), 'rejected');
    expect(order.status).toBe('rejected');
  });

  it('keeps independent rider delivery under rider control after preparation', async () => {
    let order = paidOrder('rider_delivery');
    order = await transition(order, 'confirmed');
    order = await transition(order, 'preparing');

    const { update } = configureStatusUpdate(order);
    const res = response();
    await updateOrderStatus(request(order, 'out_for_delivery'), res, vi.fn());

    expect(res.status).toHaveBeenCalledWith(400);
    expect(update.update).not.toHaveBeenCalled();
  });

  it('blocks rejection while payment is pending to avoid racing authorization', async () => {
    const order = { ...paidOrder('pickup'), payment_status: 'pending' };
    const { update } = configureStatusUpdate(order);
    const res = response();

    await updateOrderStatus(request(order, 'rejected'), res, vi.fn());

    expect(res.status).toHaveBeenCalledWith(409);
    expect(update.update).not.toHaveBeenCalled();
  });

  it('rejects updates from a different restaurant owner', async () => {
    const order = paidOrder('pickup');
    const { update } = configureStatusUpdate(order);
    const res = response();

    await updateOrderStatus(request(order, 'confirmed', { userId: 'another-owner' }), res, vi.fn());

    expect(res.status).toHaveBeenCalledWith(403);
    expect(update.update).not.toHaveBeenCalled();
  });

  it('prevents duplicate or stale status updates with compare-and-set', async () => {
    const order = paidOrder('pickup', 'confirmed');
    const { update } = configureStatusUpdate(order, { updateResult: false });
    const res = response();

    await updateOrderStatus(request(order, 'preparing'), res, vi.fn());

    expect(res.status).toHaveBeenCalledWith(409);
    expect(update.update).toHaveBeenCalledWith({ status: 'preparing' });
  });

  it('rejects skipped or fulfillment-incompatible transitions', async () => {
    const order = paidOrder('pickup');
    const { update } = configureStatusUpdate(order);
    const res = response();

    await updateOrderStatus(request(order, 'delivered'), res, vi.fn());

    expect(res.status).toHaveBeenCalledWith(400);
    expect(update.update).not.toHaveBeenCalled();
  });

  it('accepts lifecycle states and rejects unknown statuses at the API boundary', () => {
    expect(updateOrderStatusSchema.safeParse({ status: 'ready_for_pickup' }).success).toBe(true);
    expect(updateOrderStatusSchema.safeParse({ status: 'rejected' }).success).toBe(true);
    expect(updateOrderStatusSchema.safeParse({ status: 'finished' }).success).toBe(false);
  });
});
