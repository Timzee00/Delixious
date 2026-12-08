import axios from 'axios';

const PAYSTACK_BASE_URL = 'https://api.paystack.co';

export function getPaystackEnvironment(secretKey = process.env.PAYSTACK_SECRET_KEY) {
  const environment = typeof secretKey === 'string' && secretKey.startsWith('sk_test_') ? 'test'
    : typeof secretKey === 'string' && secretKey.startsWith('sk_live_') ? 'live'
    : null;
  if (!environment) {
    throw new Error('PAYSTACK_SECRET_KEY must be a valid Paystack test or live secret key.');
  }

  const expectedEnvironment = process.env.PAYSTACK_EXPECTED_ENVIRONMENT;
  if (expectedEnvironment && !['test', 'live'].includes(expectedEnvironment)) {
    throw new Error('PAYSTACK_EXPECTED_ENVIRONMENT must be "test" or "live".');
  }
  if (expectedEnvironment && environment !== expectedEnvironment) {
    throw new Error(`PAYSTACK_SECRET_KEY must use a Paystack ${expectedEnvironment} key.`);
  }
  return environment;
}

function client() {
  getPaystackEnvironment();
  return axios.create({
    baseURL: PAYSTACK_BASE_URL,
    headers: {
      Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`,
      'Content-Type': 'application/json',
    },
  });
}

/**
 * @param {object} params
 * @param {{ subaccount: string, shareKobo: number }[]} [params.splitSubaccounts]
 *   When provided, initializes a Paystack "dynamic split" - the listed
 *   subaccounts each get a flat kobo share, and whatever's left of the
 *   total amount stays with the main (platform) account automatically.
 */
export async function initializeTransaction({ email, amountKobo, reference, callback_url, metadata, splitSubaccounts }) {
  let callbackUrl;
  try {
    callbackUrl = new URL(callback_url);
  } catch {
    callbackUrl = null;
  }
  if (typeof email !== 'string' || !email.includes('@') ||
      !Number.isSafeInteger(amountKobo) || amountKobo <= 0 ||
      typeof reference !== 'string' || !/^[A-Za-z0-9._-]{8,100}$/.test(reference) ||
      !callbackUrl || !['http:', 'https:'].includes(callbackUrl.protocol)) {
    throw new Error('Invalid Paystack transaction initialization details.');
  }

  const payload = { email, amount: amountKobo, reference, callback_url, metadata };

  if (splitSubaccounts?.length) {
    const seenSubaccounts = new Set();
    let splitTotalKobo = 0;
    for (const share of splitSubaccounts) {
      const subaccountCode = typeof share?.subaccount === 'string' ? share.subaccount.trim() : '';
      if (!subaccountCode ||
          !Number.isSafeInteger(share.shareKobo) || share.shareKobo <= 0 ||
          seenSubaccounts.has(subaccountCode)) {
        throw new Error('Invalid Paystack split configuration.');
      }
      seenSubaccounts.add(subaccountCode);
      splitTotalKobo += share.shareKobo;
      if (!Number.isSafeInteger(splitTotalKobo) || splitTotalKobo > amountKobo) {
        throw new Error('Paystack split shares exceed the transaction amount.');
      }
    }
    payload.split = {
      type: 'flat',
      bearer_type: 'account', // platform absorbs Paystack's transaction fee
      subaccounts: splitSubaccounts.map((s) => ({ subaccount: s.subaccount.trim(), share: s.shareKobo })),
    };
  }

  const { data } = await client().post('/transaction/initialize', payload);
  return data;
}

export async function verifyTransaction(reference) {
  const { data } = await client().get(`/transaction/verify/${encodeURIComponent(reference)}`);
  return data;
}

export async function listBanks() {
  const { data } = await client().get('/bank?country=nigeria&currency=NGN');
  return data;
}

export async function createSubaccount({ businessName, bankCode, accountNumber, percentageCharge }) {
  const { data } = await client().post('/subaccount', {
    business_name: businessName,
    settlement_bank: bankCode,
    account_number: accountNumber,
    percentage_charge: percentageCharge,
  });
  return data;
}

export async function createTransferRecipient({ name, bankCode, accountNumber }) {
  const { data } = await client().post('/transferrecipient', {
    type: 'nuban',
    name,
    account_number: accountNumber,
    bank_code: bankCode,
    currency: 'NGN',
  });
  return data;
}

export async function initiateTransfer({ amountKobo, recipientCode, reason, reference }) {
  if (!Number.isSafeInteger(amountKobo) || amountKobo <= 0 ||
      typeof recipientCode !== 'string' || !recipientCode.trim() ||
      typeof reference !== 'string' || !/^[A-Za-z0-9._-]{8,100}$/.test(reference)) {
    throw new Error('Invalid Paystack transfer details.');
  }
  const { data } = await client().post('/transfer', {
    source: 'balance',
    amount: amountKobo,
    recipient: recipientCode,
    reason,
    reference,
  });
  return data;
    }
