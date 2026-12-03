# Why did a membership subscription end? — Stripe research

**Research date:** 2026-12-03
**Question:** From Stripe's own data, can we tell *why* a membership
subscription ended or became inactive, and tell apart (a) a voluntary
cancellation (Customer Portal, our API on the member's request, or staff),
(b) an end caused by failed payment (dunning exhausted, expired card), and
(c) other cases (`incomplete_expired` at signup, paused, Dashboard
cancellation, dispute or fraud)?

Sources are Stripe primary sources only: the docs.stripe.com API reference,
guides and changelog, the Stripe OpenAPI spec
(`github.com/stripe/openapi`, spec version `2026-09-30.endive` at fetch time),
and the stripe-node CHANGELOG. This note does not authorize implementation.

## Conclusion

Partly. Stripe gives one documented reason field, and it is enough only when
the subscription actually reaches `canceled`:

- **`subscription.cancellation_details.reason`** separates
  `cancellation_requested` (any explicit cancel through the API or
  Dashboard, which includes the Customer Portal and our own API calls) from
  `payment_failed` (Stripe cancelled after dunning) and `payment_disputed`
  (Stripe cancelled after a dispute). A fourth value,
  `canceled_by_retention_policy`, appears only on test-mode subscriptions.
- It **cannot** tell a member's own cancellation from a staff one. Both are
  `cancellation_requested`. The only signals that separate them are
  `feedback`/`comment`, which the Portal survey fills in and an API caller can
  set, and our own record of who made the call.
- **A failed payment does not always produce `canceled`.** The Dashboard
  setting for when all retries fail can also leave the subscription `unpaid`,
  `past_due` or `paused`. In those cases there is no `cancellation_details`
  at all, and the status itself is the signal.
- `incomplete_expired` is its own terminal status (the first payment was not
  completed within 23 hours) and needs no reason field.
- On the pinned API version (`2025-10-29.clover`), a pause caused by payment
  failure is not visible as such. `status_details.paused.subscription.type`
  (`final_payment_failure`, `first_payment_failure`, `pause_requested`, …)
  exists only from `2026-09-30.endive`.

A reliable classifier therefore reads `status` first, then
`cancellation_details.reason` for `canceled`, and supplements it with our own
audit of who called cancel.

## 1. `cancellation_details`

Shape, from the [Subscription object reference](https://docs.stripe.com/api/subscriptions/object.md?query=cancellation_details)
and the OpenAPI `CancellationDetails` schema
([spec3.json](https://github.com/stripe/openapi/blob/master/openapi/spec3.json)):

| Field | Type | Meaning |
| --- | --- | --- |
| `reason` | enum, nullable | "Why this subscription was canceled." Set by Stripe and **not settable** by the API. |
| `feedback` | enum, nullable | The customer's survey answer: `customer_service`, `low_quality`, `missing_features`, `other`, `switched_service`, `too_complex`, `too_expensive`, `unused`. Present only "if the subscription was canceled explicitly by the user". |
| `comment` | string, nullable (≤ 5000) | Free-text comment, under the same condition. |
| `feedback_option` | string or expandable `billing.feedback_option` | Custom Portal survey reason. |

`reason` values, with Stripe's own descriptions
([object reference](https://docs.stripe.com/api/subscriptions/object.md?query=cancellation_details)):

- `cancellation_requested`: "Canceled explicitly through the API or
  Dashboard."
- `payment_failed`: "Canceled automatically after payment failure, according
  to your billing settings."
- `payment_disputed`: "Canceled automatically after a dispute was opened,
  according to your billing settings."
- `canceled_by_retention_policy`: Stripe's test-data retention policy expired
  a `livemode: false` subscription. Added in `2026-03-25.dahlia`. Before that
  version, the same cancellations reported `cancellation_requested`
  ([changelog](https://docs.stripe.com/changelog/dahlia/2026-03-25/adds-new-cancellation-reason-subscription-test-retention-policy.md)).
  This cannot happen in live mode.

The OpenAPI spec has exactly these four values; there is no
`fraud`, `admin` or `portal` reason.

**How each source sets it**

- **Our API.** The Cancel endpoint (`DELETE /v1/subscriptions/:id`) and
  Update (`POST /v1/subscriptions/:id`) both accept a `cancellation_details`
  param with only `comment`, `feedback` and `feedback_option`; `reason` is not
  a param (OpenAPI `cancellation_details_param`; [Cancel reference](https://docs.stripe.com/api/subscriptions/cancel.md?query=cancellation_details)).
  The Cancel reference's example response shows
  `"reason": "cancellation_requested"` on a plain API cancel
  ([Cancel reference](https://docs.stripe.com/api/subscriptions/cancel.md)).
- **After cancellation**, `metadata` and `cancellation_details` remain
  editable ([Cancel reference](https://docs.stripe.com/api/subscriptions/cancel.md);
  [Cancel guide](https://docs.stripe.com/billing/subscriptions/cancel.md)), so
  staff tooling could add a `comment` after the fact.
- **Dashboard.** The `cancellation_requested` description names the Dashboard
  explicitly ([object reference](https://docs.stripe.com/api/subscriptions/object.md?query=cancellation_details)),
  so a staff cancellation in the Dashboard looks the same as an API cancel.
- **Customer Portal.** The cancellation survey stores the customer's answer
  as cancellation feedback. Stripe says to read it in the Dashboard, in Sigma,
  or by listening for `customer.subscription.updated`
  ([Portal cancellation page](https://docs.stripe.com/customer-management/cancellation-page.md)).
  The survey is optional, and customers "can cancel without selecting a
  reason", so `feedback` can be null on a voluntary Portal cancellation. The
  docs do not state the `reason` value for a Portal cancellation directly.
  It is an explicit cancellation, so `cancellation_requested` is the only
  documented value that fits. **Not verified;** confirm in test mode.
- **Dunning.** `payment_failed` is set only when the "all retries fail"
  setting is **Cancel the subscription** (§2).
- **Disputes.** `payment_disputed` appears only if the Dashboard setting
  "Manage disputed payments" cancels subscriptions. It covers only card
  payments where the dispute is at least the original amount, and it does not
  work with test clocks. It can cancel immediately or at period end; at period
  end it sets `cancel_at_period_end=true`
  ([Cancel guide — dispute](https://docs.stripe.com/billing/subscriptions/cancel.md#configure-automatic-cancellation-after-a-dispute)).
  Radar early fraud warnings have no reason of their own: the integration must
  handle `radar.early_fraud_warning.created` and cancel the subscription
  itself, which then reads `cancellation_requested`
  ([Subscription webhooks — risk events](https://docs.stripe.com/billing/subscriptions/webhooks.md#refund-events)).

**History.** stripe-node added `cancellation_details` to `Subscription`,
`SubscriptionCancelParams` and `SubscriptionUpdateParams` in v11.14.0
(2023-03-09), and `feedback_option` in v22.6.0 (2026-08-26)
([stripe-node CHANGELOG](https://github.com/stripe/stripe-node/blob/master/CHANGELOG.md)).
It was an additive change, so every API version pinned since then, including
ours, returns it. **Not documented:** whether subscriptions cancelled before
about March 2023 were backfilled. The example payloads show the object as
present with every field `null`
([object reference](https://docs.stripe.com/api/subscriptions/object.md)), so
treat `reason: null` on a `canceled` subscription as "unknown". It is not
evidence of a voluntary cancellation.

## 2. Statuses and the "all retries fail" setting

Status semantics, from the [Subscription object](https://docs.stripe.com/api/subscriptions/object.md)
and [Subscription webhooks — status table](https://docs.stripe.com/billing/subscriptions/webhooks.md#state-changes):

| Status | What it tells us about why |
| --- | --- |
| `incomplete` → `incomplete_expired` | The first invoice was not paid within 23 hours. Terminal: the invoice is voided and no more invoices are created. This always means the signup payment was never completed. |
| `past_due` | Payment on the latest finalized invoice failed or was not attempted. Retries may still be running. |
| `unpaid` | Retries are exhausted and the setting is **Mark the subscription as unpaid**. Invoices keep being created, but payment is not attempted. Stripe says to revoke access. Not terminal: paying, or marking uncollectible, returns it to `active`. |
| `canceled` | Terminal. Read `cancellation_details.reason`. |
| `paused` | Collection, billing and servicing are stopped (`status_details`, §6). Different from `pause_collection`, which leaves `status` unchanged. |

What happens when retries are exhausted is the Dashboard setting
([Smart Retries](https://docs.stripe.com/billing/revenue-recovery/smart-retries.md#custom-retry-schedule)):

| Setting | Observed end state | `cancellation_details.reason` |
| --- | --- | --- |
| Cancel the subscription | `canceled` + `customer.subscription.deleted` | `payment_failed` |
| Mark the subscription as unpaid | `unpaid` (stays a live subscription) | none: not cancelled |
| Leave the subscription past-due | `past_due` indefinitely, still invoicing | none |
| Pause the subscription (flexible billing mode, eligible subscriptions) | `paused` | none; `status_details.paused.subscription.type = final_payment_failure` on `2026-09-30.endive`+ |

So with **unpaid** or **past-due**, a payment failure never becomes
`canceled`. "Inactive because payment failed" then has to be read from
`status in (past_due, unpaid)`. Stripe's own wording is that `past_due` does
not guarantee another attempt
([status table](https://docs.stripe.com/billing/subscriptions/webhooks.md#state-changes)).

Other relevant facts:

- New accounts get Smart Retries by default: up to 8 retries within 2 weeks
  ([Smart Retries](https://docs.stripe.com/billing/revenue-recovery/smart-retries.md#smart-retries)).
  The Cancel guide says subscriptions "cancel automatically after up to eight
  unsuccessful attempts" ([Cancel guide](https://docs.stripe.com/billing/subscriptions/cancel.md)).
  That holds only if the setting is Cancel.
- No retries happen when there is no payment method or the issuer returns a
  hard decline (`lost_card`, `stolen_card`, `authentication_required`, …).
  Retries stay scheduled, but run only once a new payment method appears
  ([Smart Retries — hard declines](https://docs.stripe.com/billing/revenue-recovery/smart-retries.md#non-retryable-decline-codes)).
  Expired cards are not called out separately. Stripe gives no "card expired"
  reason at subscription level. The decline is visible only on the failed
  invoice's PaymentIntent/Charge (`last_payment_error`) and in
  `invoice.payment_failed`.
- Some local payment methods (Cash App Pay, Amazon Pay) are never retried and
  move straight to the "all retries fail" outcome
  ([Smart Retries — local payment methods](https://docs.stripe.com/billing/revenue-recovery/smart-retries.md#direct-debit-retries)).
- "Changing your subscription settings only affects future retries"
  ([Smart Retries](https://docs.stripe.com/billing/revenue-recovery/smart-retries.md#custom-retry-schedule)),
  so historical subscriptions may reflect an older setting.

## 3. Scheduled cancellations (`cancel_at_period_end` / `cancel_at`)

- `cancel_at_period_end` means the subscription "will (if `status=active`) or
  did (if `status=canceled`) cancel at the end of the current billing period".
  `canceled_at` "reflect[s] the time of the most recent update request, not
  the end of the subscription period"
  ([object reference](https://docs.stripe.com/api/subscriptions/object.md)).
  On an ended subscription, `canceled_at < ended_at` together with
  `cancel_at_period_end=true` or `cancel_at` therefore marks a scheduled
  voluntary cancellation, or a dispute cancellation set to period end (§1).
- Customer Portal cancellations depend on billing mode. In **classic** mode
  they set `cancel_at_period_end=true` and `cancel_at=current_period_end`. In
  **flexible** mode they set `cancel_at_period_end=false` and use `cancel_at`
  ([billing mode comparison](https://docs.stripe.com/billing/subscriptions/billing-mode/compare.md#cancellations-in-the-customer-portal)).
  Check both fields.
- Stripe tells integrators to read Portal feedback from
  `customer.subscription.updated`
  ([Portal cancellation page](https://docs.stripe.com/customer-management/cancellation-page.md)).
  The update that schedules the cancellation is an `updated` event, not
  `deleted`, so `feedback`/`comment` are expected while the subscription is
  still `active`. **Not documented:** whether `reason` is set at scheduling
  time or only when the subscription actually ends. Verify with a test clock
  before relying on it. `cancel_at`/`cancel_at_period_end` plus Portal
  feedback are the documented pre-end signals.
- A scheduled cancellation can be reversed (`cancel_at_period_end=false`)
  until period end ([Cancel guide](https://docs.stripe.com/billing/subscriptions/cancel.md#stop-a-pending-cancellation)),
  so any stored "pending reason" must be cleared when that happens.
- Subscription schedules with `end_behavior=cancel` set `cancel_at` in their
  last phase. `subscription_schedule.aborted` is sent when "payment
  delinquency terminated the related subscription"
  ([Cancel guide](https://docs.stripe.com/billing/subscriptions/cancel.md#cancel-after-scheduled-changes-or-future-billing-periods);
  [webhooks](https://docs.stripe.com/billing/subscriptions/webhooks.md)).

## 4. Webhook events

From [Using webhooks with subscriptions](https://docs.stripe.com/billing/subscriptions/webhooks.md)
and the [Cancel guide](https://docs.stripe.com/billing/subscriptions/cancel.md#identify-cancellation-events):

| Event | Use for the "why" question |
| --- | --- |
| `customer.subscription.updated` | Any change, including setting `cancel_at_period_end`/`cancel_at`, Portal feedback, and status moves to `past_due`/`unpaid`. |
| `customer.subscription.deleted` | The subscription ended: an immediate cancel, or a scheduled one reaching its date. Its object carries the final `cancellation_details`. |
| `customer.subscription.paused` / `.resumed` | `status` changed to/from `paused`. Not sent for `pause_collection`. |
| `invoice.payment_failed` | Each failed attempt. `attempt_count` gives the number so far; the PaymentIntent status is `requires_payment_method` or `requires_action` ([Smart Retries — webhooks](https://docs.stripe.com/billing/revenue-recovery/smart-retries.md#webhook-events)). With automations, `next_payment_attempt` arrives in `invoice.updated`, not here. |
| `invoice.payment_action_required` | The customer must authenticate (SCA). |
| `charge.dispute.created`, `radar.early_fraud_warning.created`, `charge.refunded` | Risk events; resolve the subscription through the invoice (§6, basil). |
| `subscription_schedule.aborted` | A schedule was ended by payment delinquency. |

`previous_attributes`: on `*.updated` events, `data.previous_attributes`
holds "the names of the updated attributes and their values prior to the
event". If any element of an array changed, it holds the entire array
(OpenAPI `notification_event_data.previous_attributes`,
[spec3.json](https://github.com/stripe/openapi/blob/master/openapi/spec3.json)).
A transition is detectable as `previous_attributes.status` present together
with the new `data.object.status`, for example `active → past_due` or
`past_due → unpaid`. Likewise, `previous_attributes.cancel_at_period_end ==
false` with the new value `true` marks the moment a cancellation was
scheduled. This history exists only in events; the Subscription object keeps
no status history apart from `status_details.paused` on endive.

## 5. Historical backfill

Possible through the API, with gaps:

- `GET /v1/subscriptions` by default omits cancelled subscriptions. Pass
  `status=canceled` (which includes subscriptions of deleted customers),
  `status=ended` (`canceled` plus `incomplete_expired`) or `status=all`.
  Filters include `customer`, `price` and `created`; `limit` is at most 100;
  pagination uses `starting_after`
  ([List subscriptions](https://docs.stripe.com/api/subscriptions/list.md)).
- Each returned object carries `cancellation_details`, `canceled_at`,
  `ended_at`, `cancel_at`, `cancel_at_period_end` and `status`, so a one-off
  pass can classify ended subscriptions. Add
  `expand[]=data.latest_invoice` to read the last invoice's status and
  attempt count for `unpaid`/`past_due` and for `canceled` with
  `reason = null`.
- Limits: the reason may be `null` on old cancellations (§1, not
  documented). There is no history of `past_due → unpaid` transitions beyond
  the current status. `/v1/events` keeps only the last 30 days (per Stripe's
  List events reference; not fetched for this note), so old
  `previous_attributes` are gone. Stripe Sigma can query cancellation reasons
  across subscriptions
  ([Portal cancellation page](https://docs.stripe.com/customer-management/cancellation-page.md#review-cancellation-survey-responses)).

## 6. API version caveats

The repo pins `2025-10-29.clover` (see below). Changes that matter:

| Version | Change | Effect for us |
| --- | --- | --- |
| ~2023-03 (additive) | `cancellation_details` added ([stripe-node 11.14.0](https://github.com/stripe/stripe-node/blob/master/CHANGELOG.md)) | Available on clover. |
| `2025-03-31.basil` | Invoice↔Subscription link moved: use `invoice.parent.subscription_details.subscription`; `charge.invoice` is gone, so resolve through invoice payments ([webhooks — risk events](https://docs.stripe.com/billing/subscriptions/webhooks.md#refund-events)). `current_period_*` lives on subscription items ([object reference](https://docs.stripe.com/api/subscriptions/object.md)). | Already in effect on clover; dispute→subscription lookups must use the basil path. |
| `2025-07-30.basil` | `cancel_at` enum helpers (`min_period_end`/`max_period_end`) ([cancel-at changelog link](https://docs.stripe.com/changelog/basil/2025-07-30/cancel-at-enums.md), via the [billing mode comparison](https://docs.stripe.com/billing/subscriptions/billing-mode/compare.md)) | Only if we set `cancel_at` ourselves. |
| `2026-03-25.dahlia` | `canceled_by_retention_policy` reason (breaking enum addition) ([changelog](https://docs.stripe.com/changelog/dahlia/2026-03-25/adds-new-cancellation-reason-subscription-test-retention-policy.md)) | Test mode only; on clover these show as `cancellation_requested`. |
| `2026-05-27.dahlia` | Pause endpoint; `paused` status with `status_details` ([search result: changelog](https://docs.stripe.com/changelog/dahlia/2026-05-27/pause-subscriptions)) | Not on clover. |
| `2026-09-30.endive` | `status_details` on Subscription and Invoice (stripe-node 23.0.0); pause on payment failure with `first_payment_failure`/`final_payment_failure` ([changelog](https://docs.stripe.com/changelog/endive/2026-09-30/pause-on-payment-failure.md)), flexible billing mode only | Needed to tell a payment-failure pause from a requested pause. |

Webhook payload shape follows the **webhook endpoint's** API version, set in
Stripe, not the `Stripe-Version` header the app sends (see "Upgrade the API
version used for webhook endpoints" in each changelog entry above).

## Suggested classification (for a later design)

1. `incomplete_expired` → signup payment never completed.
2. `canceled`, using `cancellation_details.reason`:
   - `payment_failed` → dunning exhausted.
   - `payment_disputed` → dispute.
   - `cancellation_requested` → voluntary *or* staff. Disambiguate with our
     own audit of who called cancel. Portal `feedback`/`comment` means the
     member used the survey.
   - `null` → unknown (legacy or undocumented case). Fall back to
     `latest_invoice.status`/`attempt_count`.
3. `unpaid` / `past_due` → payment failure (in progress or exhausted,
   depending on the Dashboard setting).
4. `paused` → only endive's `status_details` can say why.
5. `active` with `cancel_at`/`cancel_at_period_end` → cancellation scheduled
   but not yet ended.

## Current codebase

- **API version:** `config :dhc, :stripe_api_version, "2025-10-29.clover"`,
  at `apps/phoenix/config/config.exs:368`, `config/dev.exs:108`,
  `config/test.exs:106` and `config/runtime.exs:252`, sent as the
  `stripe-version` header at `apps/phoenix/lib/dhc/stripe/client.ex:83` with
  the default at `client.ex:238-239`.
- **Generated types already have the field:** `Dhc.Stripe.Subscription` has
  `cancellation_details` (`apps/phoenix/lib/dhc/stripe/generated/subscription.ex:20,78,135`)
  and the status enum including `incomplete_expired`, `past_due` and `unpaid`
  (`subscription.ex:174-178`). `Dhc.Stripe.CancellationDetails` covers
  `comment`/`feedback`/`reason` with all four reasons
  (`apps/phoenix/lib/dhc/stripe/generated/cancellation_details.ex`), but has
  no `feedback_option` and no `status_details`. Nothing outside `generated/`
  reads `cancellation_details`.
- **Webhooks:** `Dhc.StripeWebhooks` is the only routing table
  (`apps/phoenix/lib/dhc/stripe_webhooks.ex:68-93`). All
  `customer.subscription.*` events (created/updated/deleted/paused/resumed/…)
  and the invoice events `invoice.payment_failed` and
  `invoice.payment_action_required` (`stripe_webhooks.ex:69-87`) go to
  `:acceptance` and `{:stripe_sync, …}`. The Membership target calls
  `Dhc.StripeSync.run_sync([customer_id])` (`stripe_webhooks.ex:193-211`),
  which re-fetches subscriptions from Stripe. **The event payload, including
  `previous_attributes`, is not used**, so transitions are not observed, only
  the current state. Disputes and early fraud warnings are not routed.
- **Membership status derivation:** `Dhc.StripeSync.sync_customer/3`
  (`apps/phoenix/lib/dhc/stripe_sync.ex:267-311`) treats only
  `@covering_statuses ["active", "trialing"]` (`stripe_sync.ex:21`) as
  coverage. Anything else, whether `past_due`, `unpaid`, `canceled` or
  `incomplete_expired`, and whatever the reason, gives `mark_inactive`.
  "Paused" means `pause_collection` is set (`stripe_sync.ex:287`), not
  `status = paused`. The inactive reason is internal
  (`:no_membership_subscription` / `{:missing_active_subscriptions, …}`) and
  appears only in logs, alongside `subscription_status` from the first
  subscription (`stripe_sync.ex:320-359`). `Repository.mark_customer_inactive/1`
  flips member access without persisting any reason
  (`apps/phoenix/lib/dhc/stripe_sync/repository.ex:86-93`). Subscriptions are
  listed with `status: "all"` and `expand: data.latest_invoice`
  (`stripe_sync.ex:210,229`), the same call a backfill would use.
- **Other status checks:** `Dhc.Membership` has
  `@terminal_statuses ["canceled", "incomplete_expired"]`
  (`apps/phoenix/lib/dhc/membership.ex:45`), used by the
  `paused_membership_subscription?/1` reactivation logic (`membership.ex:351-355`).
- **Our own cancel calls:** only Invitation Acceptance cleanup cancels
  subscriptions, via `DELETE` with `invoice_now: false, prorate: false` and
  **no `cancellation_details`**
  (`apps/phoenix/lib/dhc/invitations/stripe_payment.ex:125-166`). Those would
  read `cancellation_requested`, the same as a Portal or Dashboard
  cancellation. Member self-service goes through the Stripe Billing Portal
  (`Dhc.Membership.create_billing_portal_session/2`,
  `apps/phoenix/lib/dhc/membership.ex:207-220`), so voluntary member
  cancellations happen in Stripe, outside our code.
- **Not in the repo:** the Dashboard "all retries fail" and "Manage disputed
  payments" settings, whether the Portal cancellation survey is on, and the
  webhook endpoint's API version. Check these in the Stripe Dashboard before
  designing a classifier.
