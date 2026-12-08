import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('axios', () => ({ default: { create: vi.fn() } }));

import axios from 'axios';
import { getPaystackEnvironment, initializeTransaction } from '../src/utils/paystack.js';

describe('Paystack client safeguards', () => {
  const post = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('PAYSTACK_SECRET_KEY', 'sk_test_local-only');
    vi.stubEnv('PAYSTACK_EXPECTED_ENVIRONMENT', '');
    axios.create.mockReturnValue({ post });
    post.mockResolvedValue({ data: { status: true } });
  });
  afterEach(() => vi.unstubAllEnvs());

  it('classifies only recognizable Paystack test and live keys', () => {
    expect(getPaystackEnvironment('sk_test_example')).toBe('test');
    expect(getPaystackEnvironment('sk_live_example')).toBe('live');
    expect(() => getPaystackEnvironment('')).toThrow(/valid Paystack/);
    expect(() => getPaystackEnvironment('not-a-paystack-key')).toThrow(/valid Paystack/);
  });

  it('rejects a live key when the deployment is restricted to test mode', () => {
    vi.stubEnv('PAYSTACK_EXPECTED_ENVIRONMENT', 'test');
    expect(getPaystackEnvironment('sk_test_example')).toBe('test');
    expect(() => getPaystackEnvironment('sk_live_example')).toThrow(/must use a Paystack test key/);
  });

  it('initializes the exact server-calculated integer-kobo amount and split', async () => {
    await initializeTransaction({
      email: 'customer@example.com',
      amountKobo: 250000,
      reference: 'delixious_checkout_123',
      callback_url: 'https://delixious.example/order-confirmation',
      metadata: { checkout_group_id: 'group-1' },
      splitSubaccounts: [{ subaccount: 'SUB_test', shareKobo: 230000 }],
    });

    expect(axios.create).toHaveBeenCalledWith(expect.objectContaining({
      baseURL: 'https://api.paystack.co',
      headers: expect.objectContaining({ Authorization: 'Bearer sk_test_local-only' }),
    }));
    expect(post).toHaveBeenCalledWith('/transaction/initialize', expect.objectContaining({
      amount: 250000,
      reference: 'delixious_checkout_123',
      split: {
        type: 'flat',
        bearer_type: 'account',
        subaccounts: [{ subaccount: 'SUB_test', share: 230000 }],
      },
    }));
  });

  it.each([
    { amountKobo: 0 },
    { amountKobo: 10.5 },
    { amountKobo: Number.MAX_SAFE_INTEGER + 1 },
  ])('rejects invalid kobo before making a provider request', async override => {
    await expect(initializeTransaction({
      email: 'customer@example.com',
      amountKobo: 250000,
      reference: 'delixious_checkout_123',
      callback_url: 'https://delixious.example/order-confirmation',
      splitSubaccounts: [],
      ...override,
    })).rejects.toThrow(/initialization details/);
    expect(axios.create).not.toHaveBeenCalled();
  });

  it('rejects split over-allocation and duplicate subaccounts before contacting Paystack', async () => {
    const request = {
      email: 'customer@example.com',
      amountKobo: 250000,
      reference: 'delixious_checkout_123',
      callback_url: 'https://delixious.example/order-confirmation',
    };
    await expect(initializeTransaction({
      ...request,
      splitSubaccounts: [{ subaccount: 'SUB_test', shareKobo: 250001 }],
    })).rejects.toThrow(/exceed/);
    await expect(initializeTransaction({
      ...request,
      splitSubaccounts: [
        { subaccount: 'SUB_test', shareKobo: 100000 },
        { subaccount: 'SUB_test', shareKobo: 100000 },
      ],
    })).rejects.toThrow(/split configuration/);
    expect(axios.create).not.toHaveBeenCalled();
  });
});
