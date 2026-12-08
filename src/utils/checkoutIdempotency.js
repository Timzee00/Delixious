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

export function createCheckoutRequestHash(input) {
  const isPickup = input.fulfillment_method === 'pickup';
  const request = {
    fulfillment_method: input.fulfillment_method,
    delivery_address: isPickup ? null : input.delivery_address?.trim() ?? null,
    delivery_state: isPickup ? null : input.delivery_state?.trim() ?? null,
    delivery_lat: isPickup ? null : Number(input.delivery_lat),
    delivery_lng: isPickup ? null : Number(input.delivery_lng),
  };
  return crypto.createHash('sha256').update(JSON.stringify(request)).digest('hex');
}

export async function claimCheckoutIdempotency({ userId, key, requestHash }) {
  const { data: inserted, error: insertError } = await supabaseAdmin
    .from('checkout_idempotency')
    .insert({
      user_id: userId,
      idempotency_key: key,
      request_hash: requestHash,
      state: 'processing',
    })
    .select('id,state,request_hash,response_payload,checkout_group_id')
    .maybeSingle();

  if (!insertError) {
    if (!inserted) throw new Error('Checkout idempotency claim could not be created.');
    return { status: 'claimed', attempt: inserted };
  }
  if (insertError.code !== '23505') throw insertError;

  const { data: existing, error: lookupError } = await supabaseAdmin
    .from('checkout_idempotency')
    .select('id,state,request_hash,response_payload,checkout_group_id')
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
