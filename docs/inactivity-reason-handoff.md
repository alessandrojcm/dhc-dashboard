# Handoff: Inactivity Reason (cancelled vs payment failed)

## What the owner wants

Today an inactive Member is only `inactive`. Staff need to tell apart Members
who **chose to leave** (the club does not re-engage them) from Members whose
**payment failed** (the club wants to bring them back by reactivating them).
The reason shows in the members list (with a filter) and the member detail
page, and in the Discord Doctor.

`CONTEXT.md` has the agreed wording: the **isActive**, **Inactivity Reason**
and **Discord Doctor** entries. Treat them as the spec and keep moduledocs
consistent with them. Do not say "lapsed": that word belongs to Intakes.

Stripe facts, with sources, are in
`docs/research/stripe-subscription-inactivity-reasons.md`. Read its
"Current codebase" section first.

## Decisions (settled with the owner, do not reopen)

1. **A failed payment keeps access while Stripe retries.** `past_due`
   counts as covering, in both the Stripe sync and the reactivation guard.
   A failed payment makes a Member inactive only when the subscription
   is `canceled` with reason `payment_failed`, or is `unpaid`.
2. **Stripe settings (already changed by the owner, 2026-12-03).** When all
   retries fail, the subscription is **cancelled** and the invoice is
   **marked uncollectible**. Subscriptions that were already `unpaid`
   before the change were left alone, so the code must still read `unpaid`
   as payment failed. Do not cancel them by script: Stripe would record
   `cancellation_requested` and misclassify those Members as cancelled.
3. **Values:** `cancelled | payment_failed | unknown`, set only when the
   Member is inactive (null when active or paused).
   - `cancellation_requested` → `cancelled`. Members cancel in the billing
     portal; the committee sometimes cancels at a Member's request. Both
     mean "chose to leave".
   - `payment_disputed` → `cancelled` (no re-engagement after a chargeback).
   - `payment_failed`, or status `unpaid` → `payment_failed`.
   - Anything else (null reason on old subscriptions, no subscription,
     legacy) → `unknown`. Never guess.
4. **Several subscriptions.** For each membership price (monthly, annual),
   take the **most recently ended** subscription, ignoring
   `incomplete_expired`. Then combine the two: **cancelled wins**. So a
   Member who cancelled only their monthly subscription while the annual is
   still paid is `cancelled`; one who cancelled in 2023, rejoined, and
   failed in 2026 is `payment_failed`.
5. **Storage.** A projection next to `user_profiles.is_active`, written only
   by the Stripe sync (`mark_inactive` / `mark_active` / `mark_paused`). It is
   not admin-settable. Webhooks already re-sync the customer, so nothing new
   is routed.
6. **Backfill.** One run of the existing sync over every inactive Member's
   customer. The sync already lists every subscription per price with
   `status: "all"` (`stripe_sync.ex:229`), so history is there.
7. **Reactivation.** Before creating subscriptions, cancel any leftover
   `unpaid` membership subscription (and void or mark uncollectible its open
   invoices). Old debt is written off and duplicate subscriptions cannot
   appear. A failed reactivation must not turn the Member into `cancelled`:
   the cancel happens only on the path that goes on to create the new
   subscriptions, and it must be idempotent on retry. Reactivation stays
   available for every inactive Member; the reason does not gate it.
8. **Members list.** A reason badge on inactive rows, filter values for
   inactive: cancelled / payment failed / unknown, and the reason on the
   member detail page beside the status. Staff only; the Member's own
   profile shows nothing new. No outreach action: Stripe's failed-payment
   emails already cover that.
9. **Discord Doctor.** Keep the one "Linked – inactive" bucket. Its status
   pill shows the reason. Bulk-kick selection **pre-ticks only cancelled and
   unknown** rows; payment-failed rows are listed but unticked, and staff
   may still tick them.
10. **No ADR.** Every decision is easy to reverse. Put the reasoning in a
    comment on the covering-statuses rule and in the sync moduledoc.

## Where it plugs in (read these first)

- `apps/phoenix/lib/dhc/stripe_sync.ex`: `@covering_statuses` (line 21)
  gains `past_due`. `sync_customer/3` (around 267) only logs a reason today
  (`format_inactive_reason`), so derive the Inactivity Reason there from all
  the customer's subscriptions (decision 4), not from `List.first`.
  `mark_inactive/3` passes it on. Put the derivation in a small pure module
  (e.g. `Dhc.Membership.InactivityReason`) so it can be tested without
  Stripe.
- `apps/phoenix/lib/dhc/stripe_sync/repository.ex`: `mark_customer_inactive/1`
  (line 86) calls `Auth.apply_member_access/2`. Write the reason in the same
  step, and clear it in `mark_customer_active` and `mark_customer_paused`.
  `apply_member_access(_, false)` refuses to run inside a transaction
  (`auth.ex:659`), so keep that ordering in mind.
- Migration: a nullable reason column on `user_profiles`, constrained to
  the three values. `UserProfile` schema (`user_profiles/user_profile.ex`).
- `apps/phoenix/lib/dhc/membership.ex`: `@covering_statuses` (line 39)
  gains `past_due`. `ensure_reactivatable/2` (around 291) and
  `Dhc.Membership.Reactivation` handle the leftover-`unpaid` cancel
  (decision 7). Use a deterministic idempotency key, as the module already
  does for creates.
- `apps/phoenix/lib/dhc/members.ex`: the status filter
  (`@allowed_membership_statuses`, line 29; `status_clause`, line 641) and
  the `membership_status` CASE (line 706). Add the reason to the list and
  detail rows and to the filter.
- `apps/phoenix/lib/dhc/discord.ex`: rows get `membership_status` around
  lines 361, 467, 500 and 532. Add the reason there.
  `apps/phoenix/lib/dhc/discord/doctor_kick.ex` row type (line 26) too.
- `apps/phoenix/priv/api/openapi.yaml`: add an `inactivityReason` enum
  (nullable) to the member list/detail and Doctor row schemas, and the
  filter values. Then `mise run api-gen` (must stay idempotent) and
  regenerate `packages/api-client`. Update `members_json.ex` and
  `discord_doctor_json.ex`.
- Frontend: `apps/web/src/routes/dashboard/members/` (`members-table.svelte`,
  `member-table.types.ts`, `member-details.svelte`, the `[memberId]` page)
  and `apps/web/src/routes/dashboard/discord-doctor/kick-review.svelte.ts`
  (bulk pre-selection) plus `+page.svelte` (pill). Use `#lib/components/ui`
  primitives (Badge) per `AGENTS.md`.

## Tests

- Pure reason derivation: every row of decision 3 and the scenarios in
  decision 4 (mixed kinds, rejoin history, `incomplete_expired` ignored,
  null reason → unknown, `unpaid` → payment_failed).
- Sync: `past_due` keeps the Member active; `canceled`/`payment_failed`
  and `unpaid` make them inactive with `payment_failed`; the reason is
  cleared on reactivation, resume and pause.
- Reactivation: a leftover `unpaid` subscription is cancelled once and a
  retry does not cancel or create twice; `past_due` coverage is now
  refused as `:membership_active`.
- Members filter and JSON; Doctor JSON; `kick-review.svelte.browser.test.ts`
  pre-ticks only cancelled and unknown.

## Check during implementation

The research could not confirm two things from Stripe's docs. Check them
with a test clock in Stripe test mode:

- A Portal cancellation records `cancellation_details.reason =
  cancellation_requested`.
- Whether `reason` is filled in while a cancellation is only scheduled
  (`cancel_at_period_end`). It does not change the design, because the
  reason is read only once the Member is inactive.

## Out of scope (noticed, not decided)

- Member Announcements with "include inactive" still email cancelled
  Members. A later filter could exclude them.
- No marker for an active Member with a scheduled cancellation, and none
  for one whose payment Stripe is retrying (the owner declined the nudge).
