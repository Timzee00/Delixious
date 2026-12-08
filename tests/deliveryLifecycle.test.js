import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/config/supabase.js', () => ({ supabaseAdmin: { from: vi.fn() } }));

import { supabaseAdmin } from '../src/config/supabase.js';
import { updateDeliveryStatus } from '../src/controllers/delivery.controller.js';

function configureLifecycle(order, tracking, { trackingUpdateResult = true } = {}) {
  const state = { order: { ...order }, tracking: { ...tracking } };
  let trackingCalls = 0;
  let orderCalls = 0;

  supabaseAdmin.from.mockImplementation(table => {
    if (table === 'delivery_tracking') {
      if (trackingCalls++ % 2 === 0) {
        const query = {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          single: vi.fn().mockImplementation(async () => ({ data: state.tracking, error: null })),
        };
        return query;
      }

      let patch;
      const query = {
        update: vi.fn(value => {
          patch = value;
          return query;
        }),
        eq: vi.fn().mockReturnThis(),
        select: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockImplementation(async () => {
          if (!trackingUpdateResult) return { data: null, error: null };
          state.tracking = { ...state.tracking, ...patch };
          return { data: state.tracking, error: null };
        }),
      };
      return query;
    }

    if (table === 'orders') {
      if (orderCalls++ % 2 === 0) {
        const query = {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          single: vi.fn().mockImplementation(async () => ({ data: state.order, error: null })),
        };
        return query;
      }

      let patch;
      const query = {
        update: vi.fn(value => {
          patch = value;
          return query;
        }),
        eq: vi.fn().mockReturnThis(),
        in: vi.fn().mockReturnThis(),
        select: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockImplementation(async () => {
          state.order = { ...state.order, ...patch };
          return { data: state.order, error: null };
        }),
      };
      return query;
    }

    throw new Error(`Unexpected table: ${table}`);
  });

  return state;
}

function response() {
  return { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() };
}

async function update(state, status, userId = 'rider-1') {
  const res = response();
  const next = vi.fn();
  await updateDeliveryStatus({
    params: { orderId: state.order.id },
    body: { status },
    user: { id: userId },
    profile: { role: 'delivery_agent' },
  }, res, next);
  expect(next).not.toHaveBeenCalled();
  return res;
}

describe('independent rider delivery lifecycle', () => {
  beforeEach(() => vi.clearAllMocks());

  it('preserves assigned, picked-up, en-route, and delivered rider progression', async () => {
    const state = configureLifecycle({
      id: 'rider-order',
      status: 'preparing',
      payment_status: 'paid',
      payment_environment: 'test',
      rider_payout_amount: 0,
      fulfillment_method: 'rider_delivery',
    }, {
      order_id: 'rider-order',
      status: 'assigned',
      delivery_agent_id: 'rider-1',
    });

    for (const [status, orderStatus] of [
      ['picked_up', 'out_for_delivery'],
      ['en_route', 'out_for_delivery'],
      ['delivered', 'delivered'],
    ]) {
      const res = await update(state, status);
      expect(res.status).not.toHaveBeenCalled();
      expect(state.tracking.status).toBe(status);
      expect(state.order.status).toBe(orderStatus);
    }
  });

  it('rejects updates from anyone other than the assigned rider', async () => {
    const state = configureLifecycle({
      id: 'rider-order',
      status: 'preparing',
      payment_status: 'paid',
      fulfillment_method: 'rider_delivery',
    }, {
      order_id: 'rider-order',
      status: 'assigned',
      delivery_agent_id: 'rider-1',
    });

    const res = await update(state, 'picked_up', 'rider-2');

    expect(res.status).toHaveBeenCalledWith(403);
    expect(state.tracking.status).toBe('assigned');
    expect(state.order.status).toBe('preparing');
  });

  it('does not apply an order transition when a duplicate tracking update loses compare-and-set', async () => {
    const state = configureLifecycle({
      id: 'rider-order',
      status: 'preparing',
      payment_status: 'paid',
      fulfillment_method: 'rider_delivery',
    }, {
      order_id: 'rider-order',
      status: 'assigned',
      delivery_agent_id: 'rider-1',
    }, { trackingUpdateResult: false });

    const res = await update(state, 'picked_up');

    expect(res.status).toHaveBeenCalledWith(409);
    expect(state.order.status).toBe('preparing');
  });
});
