import { normalizeNigerianState } from './nigeriaStates.js';

export function haversineKm(lat1, lng1, lat2, lng2) {
  const values = [lat1, lng1, lat2, lng2].map(Number);
  const validLatitude = value => value >= -90 && value <= 90;
  const validLongitude = value => value >= -180 && value <= 180;

  if (
    !values.every(Number.isFinite) ||
    !validLatitude(values[0]) ||
    !validLatitude(values[2]) ||
    !validLongitude(values[1]) ||
    !validLongitude(values[3])
  ) {
    throw new Error('A valid delivery location is required.');
  }

  const [aLat, aLng, bLat, bLng] = values.map(value => value * Math.PI / 180);
  const dLat = bLat - aLat;
  const dLng = bLng - aLng;
  const h = Math.sin(dLat / 2) ** 2 +
    Math.cos(aLat) * Math.cos(bLat) * Math.sin(dLng / 2) ** 2;

  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function calculateDeliveryFeeKobo(zone, distanceKm) {
  const base = Number(zone?.base_fee_kobo);
  const perKm = Number(zone?.per_km_fee_kobo);
  const included = Number(zone?.included_distance_km || 0);
  const max = Number(zone?.max_distance_km);
  const values = [base, perKm, included, max, distanceKm];

  if (
    !zone?.is_active ||
    !values.every(Number.isFinite) ||
    base < 0 ||
    perKm < 0 ||
    included < 0 ||
    max <= 0 ||
    distanceKm < 0 ||
    distanceKm > max
  ) {
    throw new Error('Delivery is outside the active service zone or its configured distance limit.');
  }

  const fee = Math.ceil(base + Math.max(0, distanceKm - included) * perKm);
  if (!Number.isSafeInteger(fee) || fee < 0 || fee > 2_000_000) {
    throw new Error('The configured delivery fee is invalid.');
  }

  return fee;
}

export function assertRestaurantDeliveryArea({
  restaurant,
  destinationState,
  deliveryLat,
  deliveryLng,
  zone,
  allowInterstate,
}) {
  const destination = normalizeNigerianState(destinationState);
  const origin = normalizeNigerianState(restaurant?.state);

  if (!destination || !origin) {
    throw new Error('Select a valid Nigerian state and ensure the restaurant has submitted its operating state.');
  }
  if (!restaurant.service_area_verified || restaurant.lat == null || restaurant.lng == null) {
    throw new Error('This restaurant has not completed service-area verification.');
  }
  if (destination !== origin && !allowInterstate) {
    throw new Error('This restaurant does not currently deliver outside its state.');
  }

  const restaurantRadius = Number(restaurant.service_radius_km);
  if (!Number.isFinite(restaurantRadius) || restaurantRadius <= 0) {
    throw new Error('This restaurant has not completed service-area verification.');
  }

  const distanceKm = haversineKm(restaurant.lat, restaurant.lng, deliveryLat, deliveryLng);
  if (distanceKm > restaurantRadius) {
    throw new Error('This delivery address is outside the restaurant’s configured service radius.');
  }

  return {
    destinationState: destination,
    distanceKm,
    deliveryFeeKobo: calculateDeliveryFeeKobo(zone, distanceKm),
  };
}
