# This file is responsible for configuring your application
# and its dependencies with the aid of the Config module.
#
# This configuration file is loaded before any dependency and
# is restricted to this project.

# General application configuration
import Config

# Keyed, non-reversible audit fingerprint for terminal invitation-acceptance
# continuations. Production overrides this from runtime configuration.
config :dhc,
       :invitation_acceptance_subject_fingerprint_secret,
       "dev-only-acceptance-subject-fingerprint-secret"

config :dhc,
  ecto_repos: [Dhc.Repo],
  generators: [timestamp_type: :utc_datetime]

# ALE-318: the IANA time-zone database behind Dhc.ClubCalendar's
# Europe/Dublin civil-time work (today/on_date/to_utc).
config :elixir, :time_zone_database, Tz.TimeZoneDatabase

config :dhc, :cors_allowed_origins, []
config :dhc, :discord_oauth_strategy, Assent.Strategy.Discord
config :dhc, :discord_adapter, Dhc.Discord.Adapter.Nostrum
config :dhc, :auth_session_secure, true
config :dhc, :auth_session_same_site, "Lax"

config :dhc,
       :invitation_acceptance_discord_redirect_uri,
       "https://127.0.0.1:5173/auth/discord/acceptance/callback"

# Salt namespace for short-lived public invitation verification tokens. The
# Endpoint secret_key_base remains the signing secret; this salt is configurable
# so deployments can rotate the token namespace without code changes.

config :dhc, :invitation_payment_processor, Dhc.Invitations.StripePayment
config :dhc, :onboarding_stripe_adapter, Dhc.Onboarding.StripeAdapter.Live
config :dhc, :workshop_stripe_adapter, Dhc.Workshops.StripeAdapter.Live

# How many days an Invitation stays valid from the moment it is issued or
# re-armed (see Dhc.Invitations.Validity, the single owner of this window).
# The invite email copy states the same number.
config :dhc, :invitation_validity_days, 7

# Private Stripe coupon IDs backing invitation pricing tiers (see
# Dhc.Invitations.Pricing.tier_coupon_id/1). These coupons are applied directly
# by the backend: coach = percent_off 100 / duration forever; student =
# percent_off 20 / duration forever / monthly membership product only.
config :dhc,
       :membership_tier_coupons,
       coach: "DHC_COACH_TIER",
       student: "DHC_STUDENT_TIER"

# Transactional email transport seam (ADR 0021). The adapter itself is chosen
# per environment: Swoosh.Adapters.Resend (prod), Swoosh.Adapters.Mailpit (dev),
# Swoosh.Adapters.Test (test) — see Dhc.Email.Mailer.
#
# All adapters run over Finch, wrapped by Dhc.Email.ApiClient so every provider
# request carries an Idempotency-Key header derived from the Oban job id.
config :swoosh,
  api_client: Dhc.Email.ApiClient

config :swoosh, :finch_name, Swoosh.Finch

# Sender and reply-to address on outgoing messages. Providers render the real
# sender from their templates; these values show up in the dev Mailpit inbox
# and satisfy Swoosh's addressing requirements.
config :dhc, :email_from, "dev@dhc.local"
config :dhc, :email_reply_to, "contact@dublinhemaclub.com"
# Optional until Resend Inbound is configured; unset keeps Intake Emails on
# the shared contact address.
config :dhc, :intake_reply_domain, nil
# Intake Replies (ALE-409): where replies are forwarded, and the Resend
# receiving API the forward reads them from (authenticated with the
# full-access RESEND_API_KEY unless RESEND_RECEIVING_API_KEY overrides it;
# RESEND_WEBHOOK_SIGNING_SECRET is set in runtime.exs).
config :dhc, :intake_reply_forward_to, "contact@dublinhemaclub.com"
config :dhc, :resend_api_url, "https://api.resend.com"

# ALE-414: Intake Replies is switched on — reply addresses are minted and the
# Resend webhook records and forwards replies. Only `cant_make_date` and
# `wants_to_join` act (see ReplyActions below); the money-moving intents stay
# off until they have enough labelled replies.
config :dhc, Dhc.BeginnersWorkshops.IntakeReplies, enabled: true

# ALE-410: pin evaluation to a concrete Jev release so measured confidence
# thresholds do not silently drift when the provider updates its aliases.
config :dhc,
  typesafe_model: "jev-1.13.0",
  typesafe_api_url: "https://api.typesafe.ai"

# ALE-411: Reply Actions, one switch per intent. `cant_make_date` is on from
# the offline eval (ALE-414, `mix dhc.intake_replies.eval`): 0 wrong actions
# across 15 labelled examples, and a decline/defer is reversible. The
# money-moving intents stay off until they have enough labelled replies; there
# is no shadow mode. `money_back` reads Jev's "asking for their money back?"
# answer: at or above `yes` is yes, at or below `no` is no, between them
# unclear (a Deferral on "can't make it", the coordinator on "leaving"). See
# IntakeReplies.ReplyActions.
config :dhc, Dhc.BeginnersWorkshops.IntakeReplies.ReplyActions,
  intents: %{
    "cant_make_date" => [enabled: true, threshold: 0.9],
    "leaving_waitlist" => [enabled: false, threshold: 0.9],
    "wants_refund" => [enabled: false, threshold: 0.9],
    "link_problem" => [enabled: false, threshold: 0.9],
    # The owner's decision: a Follow-up reply saying they want to join sends
    # an Invitable adult's Invitation automatically.
    "wants_to_join" => [enabled: true, threshold: 0.9]
  },
  money_back: [yes: 0.8, no: 0.2]

# Configure Oban for background job processing
config :dhc, Oban,
  repo: Dhc.Repo,
  prefix: "public",
  # The default notifier LISTENs on a session, which production's
  # transaction-mode pooler does not keep. Distributed Erlang needs neither.
  notifier: Oban.Notifiers.PG,
  # Queue concurrency is a ceiling on jobs running at once per node (here 38),
  # and every job draws from the same Ecto pool as HTTP requests and Oban's own
  # notifier/plugins (POOL_SIZE, 10 in fly.toml). Jobs only hold a connection
  # while querying, and most of them wait on Stripe/Discord/email HTTP, so the
  # sum may exceed the pool; raise POOL_SIZE before raising a queue. `default`
  # only runs the hourly/daily cron passes, so 5 is plenty.
  queues: [
    default: 5,
    emails: 5,
    discord: 5,
    announcements: 5,
    training_announcements: 1,
    stripe: 5,
    invitations: 5,
    workshop_calendar: 2,
    # ALE-299: Web Push fan-out, one job per committed notification.
    notifications: 5
  ],
  plugins: [
    {Oban.Plugins.Pruner, max_age: 60 * 60 * 24 * 7},
    Oban.Plugins.Lifeline,
    {Oban.Plugins.Reindexer, schedule: "@weekly"},
    {Oban.Plugins.Cron,
     crontab: [
       {"0 0 * * *", Dhc.StripeSync.Worker},
       # Oban's existing crontab is UTC. Both possible Dublin-midnight slots
       # wake this worker; it ignores the other slot without changing other jobs.
       {"0 0,23 * * *", Dhc.TrainingCalendar.Workers.SyncWorker},
       # Deletes notifications older than three months (read or unread).
       {"0 0 * * *", Dhc.Notifications.Workers.RetentionWorker},
       {"0 * * * *", Dhc.Discord.Workers.JoinGrantCleanupWorker},
       {"*/15 * * * *", Dhc.Workshops.Workers.RefundReconciliationWorker},
       {"*/5 * * * *", Dhc.WorkshopCalendar.Workers.RepairWorker},
       {"* * * * *", Dhc.Onboarding.Workers.DiscordContinuationExpiryWorker},
       # ALE-287: hourly rather than daily so a missed window is repaired
       # within the hour. A pass in an unchanged state delivers nothing.
       {"0 * * * *", Dhc.Inventory.Workers.LoanReminderWorker},
       # ALE-380: the one Beginners' Workshop sweep. Batches go out at 10:00
       # Dublin time, so a 5-minute tick sends them by 10:05.
       {"*/5 * * * *", Dhc.BeginnersWorkshops.Workers.SweepWorker},
       # ALE-382: repairs missed Beginners' Workshop checkout and refund
       # events (the Workshop refund reconciliation shape, offset by 7 min).
       {"7,22,37,52 * * * *", Dhc.BeginnersWorkshops.Workers.ReconcileWorker},
       # ALE-319: daily refresh of the Irish bank-holiday cache (current +
       # next Dublin year; upserts by date, deletes dates the source no
       # longer returns). Failures keep cached rows and are repaired by the
       # next pass, so 02:30 keeps clear of the midnight Stripe sync.
       {"30 2 * * *", Dhc.ClubCalendar.Workers.HolidayRefreshWorker},
       {"30 3 * * *", Dhc.TrainingAnnouncements.Workers.DeliveryPruneWorker},
       # Deletes expired principal_tokens and stale magic-link rate-limit
       # windows in batches; 04:10 keeps clear of the other nightly passes.
       {"10 4 * * *", Dhc.Auth.Workers.TokenRetentionWorker}
     ]}
  ]

# Configure the endpoint
config :dhc, DhcWeb.Endpoint,
  url: [host: "localhost"],
  adapter: Bandit.PhoenixAdapter,
  render_errors: [
    formats: [json: DhcWeb.ErrorJSON],
    layout: false
  ],
  pubsub_server: Dhc.PubSub,
  live_view: [signing_salt: "waaLZGuC"]

# Configure Elixir's Logger
config :logger, :default_formatter,
  format: "$time $metadata[$level] $message\n",
  metadata: [
    :active,
    :active_price_ids,
    :announcement_id,
    :announcement_type,
    :attempt_id,
    :body,
    :charge_id,
    :continuation_ids,
    :covered_price_ids,
    :created_by,
    :customer_id,
    :delivered,
    :discord_jobs,
    :email,
    :email_jobs,
    :error,
    :errors,
    :event_id,
    :event_type,
    :expected_price_ids,
    :failed,
    :failure_stage,
    :found_count,
    :grant_id,
    :inactive,
    :inactive_reason,
    :input_count,
    :invitation_id,
    :invite_count,
    :kind,
    :last_payment_date,
    :lookup_key,
    :lookup_keys,
    :pricing_tier,
    :receipt,
    :provider_status,
    :stripe_endpoint,
    :stripe_method,
    :stripe_error_code,
    :stripe_error_type,
    :stripe_request_id,
    :discord_code,
    :manual_customer_count,
    :manual_customer_ids_provided,
    :matched_customers,
    :member_id,
    :missing_count,
    :missing_customer_ids,
    :missing_price_ids,
    :oban_attempt,
    :oban_job_id,
    :oban_queue,
    :oban_worker,
    :object_id,
    :outcome,
    :paused,
    :price_ids,
    :profile_id,
    :processed,
    :provider,
    :reason,
    :recipient_count,
    :request_id,
    :resend_email_id,
    :resume_date,
    :scanned,
    :stale_before,
    :status,
    :stripe_error,
    :stripe_subscriptions_scanned,
    :subscription_id,
    :target_count,
    :target_customers,
    :transactional_id,
    :unchanged,
    :updated,
    :workshop_id,
    :year
  ]

# Sentry baseline config (DSN/secrets are loaded in config/runtime.exs).
# The SDK is enabled only when SENTRY_DSN is present.
config :sentry,
  dsn: System.get_env("SENTRY_DSN"),
  # Redacts Intake link tokens from every event and transaction (ALE-381).
  before_send: {DhcWeb.SentryPrivacy, :before_send},
  environment_name: config_env(),
  enable_source_code_context: true,
  root_source_code_paths: [File.cwd!()],
  in_app_otp_apps: [:dhc],
  sample_rate: 1.0,
  enable_logs: true,
  logs: [
    level: :info,
    metadata: [
      :request_id,
      :customer_id,
      :stripe_customer_id,
      :inactive_reason,
      :inactive_updated_count,
      :subscription_id,
      :subscription_status,
      :subscription_created_at,
      :target_customers,
      :processed,
      :updated,
      :failed,
      :inactive,
      :paused,
      :profile_id,
      :active,
      :unchanged,
      # Member Announcements delivery worker
      :announcement_id,
      :recipient_count,
      # Email worker
      :email,
      :transactional_id,
      :provider_status,
      :receipt,
      :reason,
      :validation_errors,
      :http_error,
      # Oban job context
      :oban_job_id,
      :oban_attempt,
      :oban_queue,
      :oban_worker,
      # Bulk invite worker
      :created_by,
      :total_count,
      :success_count,
      :failure_count,
      :invitation_id,
      :pricing_tier,
      :processing_time_ms,
      # Workshop announcements worker
      :workshop_id,
      :announcement_type,
      :discord_jobs,
      :email_jobs,
      # Discord guild-join worker (Dhc.Discord.Workers.GuildJoinWorker)
      :grant_id,
      :attempt_id,
      :status,
      # Intake Reply forwarding (Dhc.BeginnersWorkshops.IntakeReplies)
      :resend_email_id
    ]
  ]

# Use Jason for JSON parsing in Phoenix
config :phoenix, :json_library, Jason

# Phoenix 1.8 defaults to ["password", "token"]. Extend that list so Web Push
# subscription material (endpoint URL, p256dh/auth, nested keys) cannot land
# in Plug.Logger / router debug "Parameters:" lines.
config :phoenix, :filter_parameters, [
  "password",
  "token",
  "success_url",
  "cancel_url",
  "endpoint",
  "p256dh",
  "auth",
  "keys"
]

# OpenTelemetry: route spans to Sentry's span processor and sampler.
# See lib/dhc/application.ex for the instrumentation setup calls.
config :opentelemetry,
  span_processor: {Sentry.OpenTelemetry.SpanProcessor, []},
  sampler: {Sentry.OpenTelemetry.Sampler, []}

# Irish bank-holiday source (ALE-319). Overridden from OPENHOLIDAYS_API_URL
# in runtime (prod) and dev config; tests point it at a Bypass stub.
config :dhc, :openholidays_api_url, "https://openholidaysapi.org"

# Stripe API — pinned to match the version used by the Deno edge functions
# and the generated OpenAPI client. Update this + re-run `mise run stripe-gen`
# when Stripe releases a new API version.
config :dhc, :stripe_api_version, "2025-10-29.clover"

# Stripe webhook signing secret — set STRIPE_WEBHOOK_SIGNING_SECRET in runtime.
# Supports a single string or a list of strings for secret rotation.
config :dhc, :stripe_webhook_secret, System.get_env("STRIPE_WEBHOOK_SIGNING_SECRET")

# OpenAPI code generator profile for Stripe (dev-only dependency).
# Used by `mix api.gen stripe` (triggered via `mise run stripe-gen`).
# The processor filters to only the operations we need.
# When Stripe updates their API, re-run `mise run stripe-gen` to regenerate.
config :oapi_generator,
  stripe: [
    processor: Dhc.Stripe.Processor,
    ignore: [:deprecated],
    output: [
      base_module: Dhc.Stripe,
      location: "lib/dhc/stripe/generated",
      default_client: Dhc.Stripe.Client,
      field_casing: :snake
    ]
  ],
  typesafe: [
    output: [
      base_module: Dhc.TypeSafe,
      location: "lib/dhc/typesafe/generated",
      default_client: Dhc.TypeSafe.Client,
      field_casing: :snake
    ]
  ]

# Import environment specific config. This must remain at the bottom
# of this file so it overrides the configuration defined above.
import_config "#{config_env()}.exs"
