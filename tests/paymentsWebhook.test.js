import crypto from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/config/supabase.js', () => ({ supabaseAdmin: { from: vi.fn() } }));
vi.mock('../src/utils/paystack.js', () => ({
  verifyTransaction: vi.fn(),
  listBanks: vi.fn(),
}));
vi.mock('../src/utils/providerEventInbox.js', () => ({
  beginProviderEvent: vi.fn(),
  finishProviderEvent: vi.fn(),
}));

import { supabaseAdmin } from '../src/config/supabase.js';
import { verifyTransaction } from '../src/utils/paystack.js';
import { beginProviderEvent, finishProviderEvent } from '../src/utils/providerEventInbox.js';
import { paystackWebhook } from '../src/controllers/payments.controller.js';

const secret = 'sk_test_webhook_signing_secret';

function signedRequest(body, rawText = JSON.stringify(body)) {
  const rawBody = Buffer.from(rawText);
  const signature = crypto.createHmac('sha512', secret).update(rawBody).digest('hex');
  return {
    body,
    rawBody,
    headers: { 'x-paystack-signature': signature },
  };
}

function response() {
  return {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
    sendStatus: vi.fn().mockReturnThis(),
  };
}

describe('Paystack webhook safety', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('PAYSTACK_SECRET_KEY', secret);
    beginProviderEvent.mockResolvedValue({ id: 'event-1', claimed: true });
    finishProviderEvent.mockResolvedValue(undefined);
  });
  afterEach(() => vi.unstubAllEnvs());

  it('validates signatures over the original raw bytes and keeps refunds manual', async () => {
    const body = {
      event: 'refund.processed',
      data: { reference: 'delixious_charge', amount: 125000, status: 'processed' },
    };
    const req = signedRequest(body, '{ "event":"refund.processed", "data":{"reference":"delixious_charge","amount":125000,"status":"processed"} }');
    const res = response();

    await paystackWebhook(req, res, vi.fn());

    expect(beginProviderEvent).toHaveBeenCalledWith('refund.processed', body.data, req.rawBody);
    expect(finishProviderEvent).toHaveBeenCalledWith('event-1', 'failed', expect.objectContaining({
      code: 'MANUAL_FINANCIAL_REVIEW_REQUIRED',
    }));
    expect(supabaseAdmin.from).not.toHaveBeenCalled();
    expect(verifyTransaction).not.toHaveBeenCalled();
    expect(res.sendStatus).toHaveBeenCalledWith(200);
  });

  it('rejects invalid signatures before recording or processing provider events', async () => {
    const req = signedRequest({ event: 'charge.success', data: { reference: 'ref' } });
    req.headers['x-paystack-signature'] = '00'.repeat(64);
    const res = response();

    await paystackWebhook(req, res, vi.fn());

    expect(res.status).toHaveBeenCalledWith(401);
    expect(beginProviderEvent).not.toHaveBeenCalled();
    expect(finishProviderEvent).not.toHaveBeenCalled();
  });

  it('acknowledges a previously processed provider event without repeating financial work', async () => {
    beginProviderEvent.mockResolvedValue({ id: 'event-1', duplicate: true, claimed: false });
    const body = { event: 'charge.success', data: { reference: 'delixious_charge' } };
    const req = signedRequest(body);
    const res = response();

    await paystackWebhook(req, res, vi.fn());

    expect(res.sendStatus).toHaveBeenCalledWith(200);
    expect(finishProviderEvent).not.toHaveBeenCalled();
    expect(verifyTransaction).not.toHaveBeenCalled();
    expect(supabaseAdmin.from).not.toHaveBeenCalled();
  });
});
