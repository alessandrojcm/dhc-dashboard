defmodule Dhc.MixProject do
  use Mix.Project

  def project do
    [
      app: :dhc,
      version: "0.1.0",
      elixir: "~> 1.20",
      elixirc_paths: elixirc_paths(Mix.env()),
      start_permanent: Mix.env() == :prod,
      releases: [dhc: [include_erts: true]],
      aliases: aliases(),
      deps: deps(),
      listeners: [Phoenix.CodeReloader],
      # Generated clients would otherwise drown the code we write. They share
      # their namespace with ours, so ours is what the patterns name.
      test_coverage: [
        ignore_modules: [
          ~r/^Dhc\.Stripe\.(?!(Client|Failure|LookupKeys|ReturnUrl|SubscriptionPayment|Webhook)$)/,
          ~r/^Dhc\.TypeSafe\.(?!Client$)/
        ]
      ]
    ]
  end

  # Configuration for the OTP application.
  #
  # Type `mix help compile.app` for more information.
  def application do
    [
      mod: {Dhc.Application, []},
      extra_applications: [:logger, :runtime_tools, :gun],
      included_applications: [:nostrum]
    ]
  end

  def cli do
    [
      preferred_envs: [precommit: :test]
    ]
  end

  # Specifies which paths to compile per environment.
  defp elixirc_paths(:test), do: ["lib", "test/support"]
  defp elixirc_paths(:dev), do: ["lib", "dev"]
  defp elixirc_paths(_), do: ["lib"]

  # Specifies your project dependencies.
  #
  # Type `mix help deps` for examples and options.
  defp deps do
    [
      # 1.8.17 fixes CVE-2026-129344 (a client-selected V1 serializer crashes
      # shared broadcast dispatch) and CVE-2026-128361 (an unsanitized
      # Presence key crashes the tracker).
      {:phoenix, "~> 1.8.17"},
      # Plug and DBConnection are transitive (Phoenix, Ecto); direct floor
      # constraints because `mix deps.update` has no per-version form.
      # Plug 1.20.4 fixes CVE-2026-120287 (multipart `:length` not charged for
      # part and header framing); DBConnection 2.10.3 fixes CVE-2026-133555
      # (code execution via the `:log` option of a forged stream struct).
      {:plug, "~> 1.21"},
      {:db_connection, "~> 2.10.3"},
      {:phoenix_ecto, "~> 4.5"},
      # Floor Ecto at 3.14.3 for CVE-2026-118391 (query-cache growth from
      # interpolated JSON paths and splice lists).
      {:ecto, "~> 3.14.3"},
      {:ecto_sql, "~> 3.13"},
      {:postgrex, "~> 0.23.1"},
      {:telemetry_metrics, "~> 1.0"},
      {:telemetry_poller, "~> 1.0"},
      {:jason, "~> 1.2"},
      {:dns_cluster, "~> 0.2.0"},
      {:bandit, "~> 1.14.1"},
      {:oban, "~> 2.19"},
      {:sentry, "~> 13.4"},
      {:opentelemetry, "~> 1.5"},
      {:opentelemetry_api, "~> 1.4"},
      {:opentelemetry_exporter, "~> 1.8"},
      {:opentelemetry_semantic_conventions, "~> 1.27"},
      {:opentelemetry_phoenix, "~> 2.0"},
      {:opentelemetry_bandit, "~> 0.3"},
      {:opentelemetry_ecto, "~> 1.2"},
      {:opentelemetry_logger_metadata, "~> 0.2"},
      # Testcontainers' Docker Unix-socket transport. Hackney 4 fixes
      # CVE-2026-47069/47071/47075/47076/115693 and lets idna resolve to 8.0
      # (CVE-2026-117678). Keep it test-only; production HTTP is Req/Finch.
      {:hackney, "~> 4.12", only: :test},
      # Finch and Mint, its HTTP transport, move together: Mint 1.11 stopped
      # closing connections on receive timeouts, which needs the pool fix in
      # Finch 0.24 (finch#397). Mint is transitive; the direct constraint is a
      # floor, because `mix deps.update` has no per-version form. 1.12.0 fixes
      # CVE-2026-144982 (hostname check skipped for a pinned end-entity
      # certificate) and CVE-2026-140329 (HTTP/2 header memory exhaustion).
      {:finch, "~> 0.25.0"},
      {:mint, "~> 1.12"},
      {:req, "~> 0.7.2"},
      # ALE-318: IANA time-zone database for Europe/Dublin civil-time work
      # (ClubCalendar today/on_date/to_utc). Compile-time data, no updater
      # process. The app's one sanctioned date/time dependency.
      {:tz, "~> 0.28"},
      {:nostrum, "~> 0.10.4"},
      # Gun is Nostrum's REST/WebSocket transport, transitive through the entry
      # above. Direct floor constraint because `mix deps.update` has no
      # per-version form: 2.7.0 pulls in Cowlib 2.21, the fixed release for
      # CVE-2026-43971 (Link-header directive smuggling, fixed in Cowlib
      # 2.20.0) and CVE-2026-43969 (Cookie-header injection, fixed in Cowlib
      # 2.21.0), and gun 2.4+ rejects CR/LF in outgoing request headers by
      # default (`invalid_request_headers`), the client-side guard for
      # CVE-2026-43966. Note gun 2.7 defaults `max_frame_size` to 1MB on
      # incoming WebSocket frames; the Discord gateway (Nostrum's consumer)
      # is not used here — only the REST API — so the cap cannot bite.
      {:gun, "~> 2.7"},
      # Cowlib (Gun's, and Cowboy's in tests) floored at 2.22.0: it fixes
      # CVE-2026-113431 (unbounded decoded HTTP/2 header lists, HPACK
      # amplification) and CVE-2026-43966 (response splitting through
      # `cow_http_struct_hd:escape_string/2`). Cowboy, test-only through
      # Bypass's plug_cowboy, is floored at 2.21.0 for CVE-2026-115701
      # (unbounded buffering of pipelined HTTP/1.1 data).
      {:cowlib, "~> 2.22"},
      {:cowboy, "~> 2.21", only: :test},
      {:assent, "~> 0.3.2"},
      # Floor transitive OAuth and certificate-verification dependencies at
      # their patched releases.
      {:jose, "~> 1.11.13"},
      {:ssl_verify_fun, "~> 1.1.9"},
      # Email transport seam for transactional emails (ADR 0021). First-party
      # adapters per environment: Resend in prod, Mailpit over HTTP in dev,
      # Swoosh.Adapters.Test in tests. 1.30 is the first release that accepts
      # idna 8 (CVE-2026-117678; Swoosh encodes recipient domains with idna).
      {:swoosh, "~> 1.30"},
      # ALE-299: RFC 8291 (aes128gcm) payload encryption + RFC 8292 VAPID for
      # Web Push. Deliberately a "build the request" library: it returns
      # endpoint/headers/body and Req (the sanctioned HTTP client) sends it.
      {:web_push_ex, "~> 0.2.0"},
      # Fakerer: maintained fork of elixirs/faker. OTP app stays `:faker`,
      # Hex package is `:fakerer`. Dev-only (used by seeding mix tasks).
      # NOT `runtime: false`: seed tasks call `Mix.Task.run("app.start")`,
      # which starts :faker + its transitive dep :makeup automatically.
      {:faker, "~> 1.0", hex: :fakerer, only: :dev},
      # Mix tasks live under lib/mix/tasks and are compiled as part of releases.
      # Keep their compile-time dependencies available in prod, but out of the
      # runtime application list.
      {:yaml_elixir, "~> 2.11", runtime: false},
      {:open_api_spex, "~> 3.22", runtime: false},
      {:oapi_generator, "~> 0.4.0", only: :dev, runtime: false},
      # Bypass must be present in test for HTTP stubbing; --no-start in the
      # test alias disables its autostart, so test_helper.exs starts it
      # explicitly via Application.ensure_all_started(:bypass) before any
      # Bypass.open() call. See ADR 0006.
      {:bypass, "~> 2.1", only: :test},
      # testcontainers-elixir drives the Docker Compose test harness. The
      # compose module (Testcontainers.DockerCompose +
      # Testcontainers.Compose.ComposeEnvironment) landed in 2.3.x (PR #247).
      # See ADR 0006 for the lifecycle: test_helper.exs starts the db profile,
      # reads the dynamic port, then starts the app + runs migrations.
      # Pinned to the merged Hackney 4 Unix-socket support (PR #280) because
      # the latest Hex release (2.4.0) still requires Hackney ~> 1.20. Return
      # to a Hex requirement once a release includes that commit.
      {:testcontainers,
       github: "testcontainers/testcontainers-elixir",
       ref: "5ed40540001f20be31473cfdd62cbe398ee63540",
       only: :test},
      {:credo, "~> 1.7", only: [:dev, :test], runtime: false},
      {:ex_slop, "~> 0.1", only: [:dev, :test], runtime: false},
      # Reach: program dependence graph + architecture policy checks driven by
      # .reach.exs (layer/forbidden-call rules). Static analysis only, never part
      # of the release. Listed for :test too because the precommit alias (pinned
      # to :test via preferred_envs) runs `reach.check --arch`.
      {:reach, "~> 2.8", only: [:dev, :test], runtime: false}
    ]
  end

  # Aliases are shortcuts or tasks specific to the current project.
  # For example, to install dependencies and perform other setup tasks, run:
  #
  #     $ mix setup
  #
  # See the documentation for `Mix` for more info on aliases.
  defp aliases do
    [
      setup: ["deps.get", "ecto.setup"],
      "ecto.setup": ["ecto.create", "ecto.migrate", "run priv/repo/seeds.exs"],
      "ecto.reset": ["ecto.drop", "ecto.setup"],
      # --no-start is the critical seam for the testcontainers harness: it
      # stops Mix from auto-starting :dhc (and :bypass) before test_helper.exs
      # runs, so test_helper.exs can start compose, read the dynamic DB port,
      # and put_env it BEFORE Application.ensure_all_started(:dhc) starts the
      # Repo. ecto.create/ecto.migrate are deliberately NOT in the test alias
      # — test_helper.exs owns the full compose→migrate→sandbox lifecycle now
      # (ADR 0006). `mix test path/to/file.exs` still routes through here.
      test: ["test --no-start"],
      precommit: [
        # Run archived Hex tasks before dependency-provided tasks, which unload
        # them from the current Mix process during project analysis.
        "hex.audit",
        "credo",
        # Architecture policy from .reach.exs (layer/forbidden-call rules).
        # Findings not in .reach-baseline.json fail the build.
        "reach.check --arch",
        "compile --warnings-as-errors",
        "deps.unlock --unused",
        "format",
        "test"
      ]
    ]
  end
end
