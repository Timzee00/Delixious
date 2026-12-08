import crypto from 'crypto';
import { supabaseAdmin } from '../config/supabase.js';

const KEY_PATTERN = /^[A-Za-z0-9._:-]{16,128}$/;

export function validateCheckoutIdempotencyKey(value) {
  if (typeof value !== 'string' || !KEY_PATTERN.test(value)) {
    const error = new Error('A valid Idempotency-Key header is required for checkout.');
    error.code = 'INVALID_IDEMPOTENCY_KEY';
    throw error;
  }
  return value;
}

export function createCheckoutContextHash(input = {}) {
  const context = {
    fulfillment_method: input.fulfillment_method ?? null,
    delivery_address: typeof input.delivery_address === 'string' ? input.delivery_address.trim() : null,
    delivery_state: typeof input.delivery_state === 'string' ? input.delivery_state.trim().toLowerCase().replace(/\\s+/g, ' ') : null,
    delivery_lat: input.delivery_lat == null || input.delivery_lat === '' ? null : Number(input.delivery_lat),
    delivery_lng: input.delivery_lng == null || input.delivery_lng === '' ? null : Number(input.delivery_lng),
  };
  return crypto.createHash('sha256').update(JSON.stringify(context)).digest('hex');
}

function compareValues(left, right) {
  const leftValue = String(left);
  const rightValue = String(right);
  return leftValue < rightValue ? -1 : leftValue > rightValue ? 1 : 0;
}

export function createCheckoutRequestHash(input, checkout) {
  const isPickup = checkout.fulfillmentMethod === 'pickup';
  const carts = checkout.prepared
    .map(({ cart, restaurant, idempotencyItems, foodKobo, deliveryKobo, distanceKm, allocation }) => ({
      cart_id: cart.id,
      restaurant_id: restaurant.id,
      restaurant_name: restaurant.name,
      restaurant_paystack_subaccount_code: restaurant.paystack_subaccount_code,
      items: idempotencyItems
        .map(item => ({
          menu_item_id: item.menu_item_id,
          name: item.name,
          unit_price_kobo: item.unit_price_kobo,
          quantity: item.quantity,
          special_instructions: item.special_instructions,
          line_total_kobo: item.line_total_kobo,
          extras: item.extras
            .map(extra => ({
              extra_id: extra.extra_id,
              name: extra.name,
              unit_price_kobo: extra.unit_price_kobo,
              quantity: extra.quantity,
              line_total_kobo: extra.line_total_kobo,
            }))
            .sort((left, right) => compareValues(left.extra_id, right.extra_id)),
        }))
        .sort((left, right) => compareValues(left.menu_item_id, right.menu_item_id)),
      food_total_kobo: foodKobo,
      delivery_fee_kobo: deliveryKobo,
      distance_km: distanceKm == null ? null : Number(distanceKm.toFixed(3)),
      allocation: {
        customer_total_kobo: allocation.customerTotalKobo,
        customer_delivery_fee_kobo: allocation.customerDeliveryFeeKobo,
        restaurant_commission_kobo: allocation.restaurantCommissionKobo,
        restaurant_delivery_cost_kobo: allocation.restaurantDeliveryCostKobo,
        rider_commission_bps: allocation.riderCommissionBps,
        rider_commission_kobo: allocation.riderCommissionKobo,
        rider_payout_kobo: allocation.riderPayoutKobo,
        restaurant_share_kobo: allocation.restaurantShareKobo,
        platform_gross_commission_kobo: allocation.platformGrossCommissionKobo,
      },
    }))
    .sort((left, right) => (
      compareValues(left.restaurant_id, right.restaurant_id) ||
      compareValues(left.cart_id, right.cart_id)
    ));
  const request = {
    fulfillment_method: checkout.fulfillmentMethod,
    delivery_address: isPickup ? null : input.delivery_address?.trim() ?? null,
    delivery_state: isPickup ? null : checkout.state,
    delivery_lat: isPickup ? null : Number(input.delivery_lat),
    delivery_lng: isPickup ? null : Number(input.delivery_lng),
    restaurant_commission_bps: checkout.settings.restaurant_commission_bps,
    allow_interstate_delivery: checkout.settings.allow_interstate_delivery === true,
    grand_total_kobo: checkout.grandTotalKobo,
    carts,
  };
  return crypto.createHash('sha256').update(JSON.stringify(request)).digest('hex');
}

export async function findCheckoutIdempotency({ userId, key, requestContextHash }) {
  const { data: existing, error } = await supabaseAdmin
    .from('checkout_idempotency')
    .select('id,state,request_hash,request_context_hash,response_payload,checkout_group_id')
    .eq('user_id', userId)
    .eq('idempotency_key', key)
    .maybeSingle();
  if (error) throw error;
  if (!existing) return null;

  if (existing.state === 'initialized' && existing.response_payload) {
    if (existing.request_context_hash !== requestContextHash) return { status: 'conflict' };
    return {
      status: 'initialized',
      response: existing.response_payload,
      checkoutGroupId: existing.checkout_group_id,
    };
  }
  return { status: existing.state };
}

export async function claimCheckoutIdempotency({ userId, key, requestHash, requestContextHash = null }) {
  const { data: inserted, error: insertError } = await supabaseAdmin
    .from('checkout_idempotency')
    .insert({
      user_id: userId,
      idempotency_key: key,
      request_hash: requestHash,
      request_context_hash: requestContextHash,
      state: 'processing',
    })
    .select('id,state,request_hash,request_context_hash,response_payload,checkout_group_id')
    .maybeSingle();

  if (!insertError) {
    if (!inserted) throw new Error('Checkout idempotency claim could not be created.');
    return { status: 'claimed', attempt: inserted };
  }
  if (insertError.code !== '23505') throw insertError;

  const { data: existing, error: lookupError } = await supabaseAdmin
    .from('checkout_idempotency')
    .select('id,state,request_hash,request_context_hash,response_payload,checkout_group_id')
    .eq('user_id', userId)
    .eq('idempotency_key', key)
    .maybeSingle();
  if (lookupError) throw lookupError;
  if (!existing) throw new Error('Existing checkout idempotency claim could not be loaded.');
  if (existing.request_hash !== requestHash) return { status: 'conflict' };
  if (existing.state === 'initialized' && existing.response_payload) {
    return { status: 'initialized', response: existing.response_payload, checkoutGroupId: existing.checkout_group_id };
  }
  return { status: existing.state };
}

export async function linkCheckoutIdempotency(attemptId, checkoutGroupId, paymentReference = null) {
  const { data, error } = await supabaseAdmin
    .from('checkout_idempotency')
    .update({
      checkout_group_id: checkoutGroupId,
      ...(paymentReference ? { payment_reference: paymentReference } : {}),
      updated_at: new Date().toISOString(),
    })
    .eq('id', attemptId)
    .eq('state', 'processing')
    .select('id')
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error('Checkout idempotency claim could not be linked to its payment.');
}

export async function completeCheckoutIdempotency(attemptId, checkoutGroupId, paymentReference, responsePayload) {
  const { data, error } = await supabaseAdmin
    .from('checkout_idempotency')
    .update({
      state: 'initialized',
      checkout_group_id: checkoutGroupId,
      payment_reference: paymentReference,
      response_payload: responsePayload,
      updated_at: new Date().toISOString(),
    })
    .eq('id', attemptId)
    .eq('state', 'processing')
    .select('id')
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error('Checkout idempotency claim was not available to finalize.');
}

export async function failCheckoutIdempotency(attemptId, errorCode, checkoutGroupId = null, paymentReference = null) {
  const { error } = await supabaseAdmin
    .from('checkout_idempotency')
    .update({
      state: 'failed',
      checkout_group_id: checkoutGroupId,
      payment_reference: paymentReference,
      error_code: String(errorCode || 'CHECKOUT_FAILED').slice(0, 100),
      updated_at: new Date().toISOString(),
    })
    .eq('id', attemptId)
    .eq('state', 'processing');
  if (error) throw error;
}
