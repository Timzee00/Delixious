import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/config/supabase.js', () => ({ supabaseAdmin: { from: vi.fn() } }));
vi.mock('../src/utils/paystack.js', () => ({ createSubaccount: vi.fn() }));

import { supabaseAdmin } from '../src/config/supabase.js';
import { createRestaurant, updateRestaurant } from '../src/controllers/restaurants.controller.js';

function response() {
  return {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
  };
}

describe('restaurant opening-hours persistence', () => {
  beforeEach(() => vi.clearAllMocks());

  it('stores the submitted schedule when a restaurant application is created', async () => {
    const opening_hours = { monday: { open: '09:00', close: '17:00' }, sunday: null };
    const savedRestaurant = { id: 'restaurant-1', opening_hours };
    const single = vi.fn().mockResolvedValue({ data: savedRestaurant, error: null });
    const select = vi.fn().mockReturnValue({ single });
    const insert = vi.fn().mockReturnValue({ select });
    supabaseAdmin.from.mockReturnValue({ insert });
    const res = response();

    await createRestaurant({
      body: { name: 'Lagos Kitchen', opening_hours },
      user: { id: 'owner-1' },
    }, res, vi.fn());

    expect(insert).toHaveBeenCalledWith(expect.objectContaining({
      owner_id: 'owner-1',
      opening_hours,
    }));
    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
      restaurant: expect.objectContaining({ opening_hours }),
    }));
  });

  it('updates only the owner-submitted schedule without invalidating the service area', async () => {
    const opening_hours = { friday: { open: '10:00', close: '22:00' } };
    const savedRestaurant = { id: 'restaurant-1', opening_hours };
    const query = {
      update: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({ data: savedRestaurant, error: null }),
    };
    supabaseAdmin.from.mockReturnValue(query);
    const res = response();

    await updateRestaurant({
      body: { opening_hours },
      restaurant: {
        id: 'restaurant-1',
        state: 'Lagos',
        lat: 6.5,
        lng: 3.4,
        service_radius_km: 10,
      },
    }, res, vi.fn());

    expect(query.update).toHaveBeenCalledWith({ opening_hours });
    expect(query.eq).toHaveBeenCalledWith('id', 'restaurant-1');
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
      restaurant: expect.objectContaining({ opening_hours }),
    }));
  });
});
