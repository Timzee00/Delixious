const STORAGE_KEY = 'delixious-checkout-attempt';

function createKey() {
  if (!globalThis.crypto?.randomUUID) {
    throw new Error('Secure checkout idempotency keys are not supported in this browser.');
  }
  return globalThis.crypto.randomUUID();
}

export function checkoutRequestFingerprint(request, cart) {
  const items = (cart?.items || []).map(item => ({
    id: item.id,
    quantity: item.quantity,
    selected_extras: item.selected_extras || item.selected_extras_snapshot || [],
  })).sort((left, right) => String(left.id).localeCompare(String(right.id)));
  return JSON.stringify({ request, items });
}

export function getCheckoutIdempotencyKey(fingerprint, forceNew = false, storage = globalThis.sessionStorage) {
  const savedValue = storage.getItem(STORAGE_KEY);
  let saved = null;
  if (savedValue) {
    try {
      saved = JSON.parse(savedValue);
    } catch {
      storage.removeItem(STORAGE_KEY);
    }
  }
  if (!forceNew && saved?.fingerprint === fingerprint && typeof saved.key === 'string') return saved.key;
  const key = createKey();
  storage.setItem(STORAGE_KEY, JSON.stringify({ fingerprint, key }));
  return key;
}
