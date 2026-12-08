// Integer-kobo allocations. Commission applies to food only; delivery funds
// the rider or restaurant according to the selected fulfilment method.
export function calculateOrderAllocation(
  foodTotalKobo,
  deliveryFeeKobo,
  settings,
  fulfillmentMethod = 'rider_delivery',
) {
  const restaurantBps = Number(settings?.restaurant_commission_bps);
  const values = [foodTotalKobo, deliveryFeeKobo, restaurantBps];

  if (
    !values.every(Number.isSafeInteger) ||
    foodTotalKobo <= 0 ||
    deliveryFeeKobo < 0 ||
    deliveryFeeKobo > 2_000_000 ||
    restaurantBps < 0 ||
    restaurantBps > 3_000 ||
    !['pickup', 'restaurant_delivery', 'rider_delivery'].includes(fulfillmentMethod) ||
    (fulfillmentMethod === 'pickup' && deliveryFeeKobo !== 0)
  ) {
    throw new Error('Invalid food total or marketplace fee configuration.');
  }

  const restaurantCommissionKobo = Math.round(foodTotalKobo * restaurantBps / 10_000);
  const restaurantDeliveryCostKobo = fulfillmentMethod === 'restaurant_delivery' ? deliveryFeeKobo : 0;
  const riderPayoutKobo = fulfillmentMethod === 'rider_delivery' ? deliveryFeeKobo : 0;
  const restaurantShareKobo = foodTotalKobo - restaurantCommissionKobo + restaurantDeliveryCostKobo;
  const customerTotalKobo = foodTotalKobo + deliveryFeeKobo;

  if (restaurantShareKobo <= 0 || !Number.isSafeInteger(customerTotalKobo)) {
    throw new Error('The order total or restaurant allocation is invalid.');
  }

  return {
    customerTotalKobo,
    customerDeliveryFeeKobo: deliveryFeeKobo,
    restaurantCommissionKobo,
    deliveryCostKobo: restaurantDeliveryCostKobo,
    restaurantDeliveryCostKobo,
    riderCommissionKobo: 0,
    riderCommissionBps: 0,
    riderPayoutKobo,
    restaurantShareKobo,
    platformGrossCommissionKobo: restaurantCommissionKobo,
  };
}
