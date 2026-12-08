import { describe, expect, it } from 'vitest';
import { assertRestaurantDeliveryArea } from '../src/utils/deliveryAreas.js';

const restaurant = {
  state: 'Lagos',
  lat: 6.5244,
  lng: 3.3792,
  service_radius_km: 5,
  service_area_verified: true,
};

const zone = {
  is_active: true,
  base_fee_kobo: 1000,
  per_km_fee_kobo: 100,
  included_distance_km: 0,
  max_distance_km: 10,
};

describe('restaurant delivery area', () => {
  it('allows a destination within the verified restaurant radius', () => {
    const result = assertRestaurantDeliveryArea({
      restaurant,
      destinationState: 'Lagos',
      deliveryLat: 6.53,
      deliveryLng: 3.38,
      zone,
      allowInterstate: false,
    });

    expect(result.destinationState).toBe('Lagos');
    expect(result.distanceKm).toBeLessThan(5);
    expect(result.deliveryFeeKobo).toBeGreaterThan(1000);
  });

  it('rejects destinations outside the restaurant radius', () => {
    expect(() => assertRestaurantDeliveryArea({
      restaurant,
      destinationState: 'Lagos',
      deliveryLat: 6.6,
      deliveryLng: 3.38,
      zone,
      allowInterstate: false,
    })).toThrow(/outside the restaurant’s configured service radius/);
  });

  it('rejects restaurants without a configured radius', () => {
    expect(() => assertRestaurantDeliveryArea({
      restaurant: { ...restaurant, service_radius_km: null },
      destinationState: 'Lagos',
      deliveryLat: 6.53,
      deliveryLng: 3.38,
      zone,
      allowInterstate: false,
    })).toThrow(/service-area verification/);
  });
});
