import { beforeEach, describe, expect, it, vi } from 'vitest';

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
import { verifyPayment } from '../src/controllers/payments.controller.js';

function makeQuery(result, error = null) {
  const query = {
    select: vi.fn(() => query),
    eq: vi.fn(() => query),
    limit: vi.fn(() => query),
    update: vi.fn(() => query),
    maybeSingle: vi.fn().mockResolvedValue({ data: result, error }),
    then: (resolve, reject) => Promise.resolve({ data: result, error }).then(resolve, reject),
  };
  return query;
}

function makeResponse() {
  return {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
  };
}

describe('payment verification state changes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('updates only after provider verification and confirms database writes succeeded', async () => {
    const payment = {
      id: 'payment-1',
      reference: 'delixious_payment_1',
      checkout_group_id: 'group-1',
      payment_environment: 'test',
      status: 'pending',
    };
    const paymentResults = [
      { data: payment, error: null },
      { data: null, error: null },
      { data: { status: 'failed' }, error: null },
    ];
    const orderResults = [
      { data: { user_id: 'customer-1' }, error: null },
      { data: null, error: null },
    ];
    let paymentsQueries = 0;
    let ordersQueries = 0;
    supabaseAdmin.from.mockImplementation(table => {
      if (table === 'payments') {
        const result = paymentResults[paymentsQueries++];
        return makeQuery(result.data, result.error);
      }
      if (table === 'orders') {
        const result = orderResults[ordersQueries++];
        return makeQuery(result.data, result.error);
      }
      throw new Error(`Unexpected table: ${table}`);
    });
    verifyTransaction.mockResolvedValue({
      status: true,
      data: {
        reference: payment.reference,
        status: 'failed',
        domain: 'test',
      },
    });
    const req = {
      params: { reference: payment.reference },
      user: { id: 'customer-1' },
      profile: { role: 'customer' },
    };
    const res = makeResponse();
    const next = vi.fn();

    await verifyPayment(req, res, next);

    expect(verifyTransaction).toHaveBeenCalledWith(payment.reference);
    expect(res.json).toHaveBeenCalledWith({ status: 'failed' });
    expect(next).not.toHaveBeenCalled();
  });

  it('surfaces payment-state persistence errors instead of reporting provider status as stored', async () => {
    const payment = {
      id: 'payment-1',
      reference: 'delixious_payment_1',
      checkout_group_id: 'group-1',
      payment_environment: 'test',
      status: 'pending',
    };
    let paymentsQueries = 0;
    supabaseAdmin.from.mockImplementation(table => {
      if (table === 'payments') {
        paymentsQueries += 1;
        return paymentsQueries === 1
          ? makeQuery(payment)
          : makeQuery(null, { message: 'write failed' });
      }
      if (table === 'orders') return makeQuery({ user_id: 'customer-1' });
      throw new Error(`Unexpected table: ${table}`);
    });
    verifyTransaction.mockResolvedValue({
      status: true,
      data: { reference: payment.reference, status: 'failed', domain: 'test' },
    });
    const req = {
      params: { reference: payment.reference },
      user: { id: 'customer-1' },
      profile: { role: 'customer' },
    };
    const res = makeResponse();
    const next = vi.fn();

    await verifyPayment(req, res, next);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ message: 'write failed' }));
    expect(res.json).not.toHaveBeenCalled();
  });
});
