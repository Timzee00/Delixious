# Paystack and financial processing: unresolved risks

This note records the current payment controls and the risks that remain
intentionally unresolved. No Paystack API requests, transfers, or database
migrations were executed while preparing it.

## Controls checked and hardened

- Checkout derives menu, extras, delivery, commission, and customer totals on
  the server in integer kobo. Payment initialization receives that server
  amount; client totals are not authoritative.
- Checkout requires an `Idempotency-Key`. A unique `(user_id, key)` record and
  request hash prevent retries from creating another order group or Paystack
  reference ([checkout controller](./src/controllers/orders.controller.js),
  [idempotency helper](./src/utils/checkoutIdempotency.js),
  [migration 031](./supabase/Migration/031_checkout_idempotency.sql)). A reused
  key with changed fulfillment details is rejected.
- Paystack verification compares successful status, reference, NGN currency,
  exact kobo amount, and stored test/live environment before fulfillment
  ([payment validation](./src/utils/paymentValidation.js),
  [payment controller](./src/controllers/payments.controller.js)).
- Webhook authentication uses the raw request bytes and a timing-safe HMAC
  comparison. Provider events and financial journals have independent
  idempotency keys ([event inbox](./src/utils/providerEventInbox.js),
  [financial ledger](./src/services/financialLedger.js)); ledger journals must
  balance in integer kobo.
- Paystack secret keys must use a recognized `sk_test_` or `sk_live_` prefix.
  Use test keys for development. No live key, transfer flag, or settlement
  configuration was enabled during this work.

## Unresolved risks and operational controls

1. **Refunds and disputes are manual.** The webhook records refund/dispute
   events for reconciliation but does not call Paystack's refund API, update
   the order to refunded, or post a compensating financial journal
   ([webhook handler](./src/controllers/payments.controller.js)). Do not treat
   a customer refund as complete based only on the provider event; match the
   event to the original charge and obtain an approved refund/reversal journal
   before changing balances. Restaurant rejection now marks a paid order as
   rejected and notifies the customer, but does not refund the charge; support
   must reconcile any refund separately.
2. **Restaurant balances remain pending in the Delixious ledger.** Live
   checkout uses Paystack subaccount splits, while the local order-payment
   journal credits the restaurant's pending wallet bucket. There is no
   restaurant settlement/release workflow that reconciles Paystack settlement
   reports and moves that liability to an available or bank-settled account.
   The pending balance is not proof of a bank settlement
   ([order-payment journal](./src/utils/orderPaymentJournal.js),
   [payment finalization](./src/controllers/payments.controller.js)).
3. **Live subaccount splits can move funds outside Delixious accounting.**
   A live Paystack charge can allocate the restaurant share to a Paystack
   subaccount. That is a provider-side movement, not an implemented Delixious
   settlement confirmation. Keep live payments and transfers disabled for the
   pilot until the restaurant settlement model and reconciliation controls are
   approved ([checkout initialization](./src/controllers/orders.controller.js),
   [Paystack client](./src/utils/paystack.js)). Do not set
   `ENABLE_AUTOMATIC_RIDER_PAYOUTS=true`.
4. **Transfer ambiguity needs human reconciliation.** A transfer request may
   time out after Paystack accepted it. The stable transfer reference and
   processing queue support reconciliation, but a timeout must not be retried
   with a new reference or treated as a failed bank movement
   ([rider payout flow](./src/controllers/delivery.controller.js)).
5. **Checkout initialization failures can be ambiguous.** A network failure
   after Paystack accepted initialization may leave an authorization session
   while the API did not return its URL. The idempotency record is failed and
   cannot be reused; reconcile its stored payment reference before asking the
   customer to start a new checkout.
6. **A process crash can leave a checkout claim processing.** The claim is
   linked to its order group and payment reference as those are created, but
   there is no automatic stale-claim recovery. Verify the provider reference
   and order state before manually allowing a new checkout attempt.

## Safe operating boundary

Use mocked Paystack clients or `sk_test_...` credentials for tests. Do not use
live credentials, execute real transfers, enable automatic payouts, or infer
settlement from a successful charge. Before production money movement, add and
test approved refund/reversal journals, restaurant settlement reconciliation,
and recovery procedures for ambiguous provider responses.
