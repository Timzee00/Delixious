import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/config/supabase.js', () => ({ supabaseAdmin: { from: vi.fn(), rpc: vi.fn() } }));
vi.mock('../src/utils/paystack.js', () => ({ initiateTransfer: vi.fn() }));

import { supabaseAdmin } from '../src/config/supabase.js';
import { listAvailableDeliveries, listMyDeliveries, listMyDeliveryHistory } from '../src/controllers/delivery.controller.js';

function response() {
  return { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() };
}
function queryWith(result) {
  const query = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    neq: vi.fn().mockReturnThis(),
    is: vi.fn().mockReturnThis(),
    in: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    range: vi.fn().mockResolvedValue(result),
  };
  supabaseAdmin.from.mockReturnValue(query);
  return query;
}

describe('rider discovery pagination and authorization', () => {
  beforeEach(() => vi.clearAllMocks());

  it('rejects unapproved riders without reading customer delivery addresses', async () => {
    const req = { profile: { role: 'delivery_agent', rider_approval_status: 'pending' }, query: { page: 1, limit: 20 } };
    const res = response();
    const next = vi.fn();
    await listAvailableDeliveries(req, res, next);
    expect(res.status).toHaveBeenCalledWith(403);
    expect(supabaseAdmin.from).not.toHaveBeenCalled();
  });

  it('uses the verified-area RPC to return only eligible paid rider orders', async () => {
    supabaseAdmin.rpc.mockResolvedValue({
      data: [{
        order_id: 'order1',
        status: 'pending',
        updated_at: '2026-01-01T00:00:00.000Z',
        orders: { id: 'order1', fulfillment_method: 'rider_delivery' },
        total_count: 35,
      }],
      error: null,
    });
    const res = response();
    const next = vi.fn();
    await listAvailableDeliveries({
      user: { id: 'rider1' },
      profile: {
        role: 'delivery_agent',
        rider_approval_status: 'approved',
        rider_service_area_verified: true,
      },
      query: { page: 2, limit: 20 },
    }, res, next);
    expect(supabaseAdmin.rpc).toHaveBeenCalledWith('list_available_deliveries', {
      p_rider_id: 'rider1',
      p_page: 2,
      p_limit: 20,
    });
    expect(supabaseAdmin.from).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith({
      deliveries: [{
        order_id: 'order1',
        status: 'pending',
        updated_at: '2026-01-01T00:00:00.000Z',
        orders: { id: 'order1', fulfillment_method: 'rider_delivery' },
      }],
      total: 35,
      page: 2,
      limit: 20,
    });
    expect(next).not.toHaveBeenCalled();
  });
  it('bounds active rider deliveries to the requested database page', async () => {
    const query = queryWith({ data: [{ order_id: 'active1' }], count: 41, error: null });
    const res = response();
    await listMyDeliveries({ user: { id: 'rider1' }, query: { page: 2, limit: 20 } }, res, vi.fn());
    expect(query.eq).toHaveBeenCalledWith('delivery_agent_id', 'rider1');
    expect(query.range).toHaveBeenCalledWith(20, 39);
    expect(res.json).toHaveBeenCalledWith({ deliveries: [{ order_id: 'active1' }], total: 41, page: 2, limit: 20 });
  });

  it('bounds completed rider history instead of returning the entire history', async () => {
    const query = queryWith({ data: [{ order_id: 'done1' }], count: 63, error: null });
    const res = response();
    await listMyDeliveryHistory({ user: { id: 'rider1' }, query: { page: 3, limit: 20 } }, res, vi.fn());
    expect(query.eq).toHaveBeenCalledWith('status', 'delivered');
    expect(query.range).toHaveBeenCalledWith(40, 59);
    expect(res.json).toHaveBeenCalledWith({ deliveries: [{ order_id: 'done1' }], total: 63, page: 3, limit: 20 });
  });

});
