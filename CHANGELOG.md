# Changelog

All notable changes to Lazarus. This project started as a rebuild of
`bsnk-dev/bar3-server` 1.1.1 (MIT, 2022).

## 2.7.0 — 2026-12-09

### Added

- **Cerberus Treasury tax panel** (`Taxes` view).
  - Reads incoming alliance bank records through the official v3 `bankrecs`
    query; no scraping and no third-party finance backend.
  - Cash and resource totals, daily cash/resource chart, member breakdown with
    chart selection, and a filterable record table.
  - Ranges: today, 7 days, 30 days. Kinds: all, taxes, deposits, other.
  - Ten-minute `tax-cache.json` cache with a forced refresh button and stale
    fallback.
- `GET /api/taxes` with `range`, `kind`, and `refresh` parameters.
- Classification from `tax_id` and bank-record notes (`#deposit`, `#ignore`).
- Tax aggregation tests.

### Changed

- Data directory now also contains `tax-cache.json` (gitignored).

## 2.6.2 — 2026-12-07

### Changed

- Nation names in the Console queue, recent transmissions, and the Transmissions
  page now link to their Politics & War nation pages.

## 2.6.1 — 2026-12-07

### Changed

- Default queue window lowered from 5 minutes to **3 minutes 30 seconds**. The
  composer/settings select now offers `210000` directly. Existing installs keep
  their saved `queueTime`; this only changes the default for new configs.

## 2.6.0 — 2026-12-06

### Added

- **Multi-template sending**, gated by a setting and off by default.
  - Three slots, RM1/RM2/RM3, each with its own subject, HTML, weight, lock
    checklist, and preview.
  - **Even** rotation with a persistent cursor, or **weighted** rotation by
    per-slot weight.
  - Each nation receives exactly one template; the 60-hour ledger is unchanged.
  - **All three slots must be ready.** A lock, empty body, or invite placeholder
    in any slot blocks sweeps and sends.
  - Composer `Single / Multi` switch above the preview and MT tabs.
- **Durable send queue.** `queue.json` stores queued nations, retry state, and
  the assigned template; the queue now survives restarts.
- **Per-template analytics.** Template pixels, template-scoped link records, and
  per-slot sent counters; the Telemetry view gains a **By template** table.
- **Discord template controls**: template names in notifications, `/templates`,
  `/editor template:<rm1|rm2|rm3>`, `/test ... template:<...>`, and a settings
  row for multi on/off, even/weighted mode, and editing RM1–RM3.

### Changed

- Config version is `v2.6`; older configs seed all three slots from the existing
  single template.
- Queue entries carry a template id and are persisted to `queue.json`.
- `queue.json` is gitignored.

## 2.5.0 — 2026-12-05

### Added

- **Role pings for transmission notifications.** One role mention per post, not
  per nation, and never for test-only batches. Batch summaries list each nation
  on its own line with a Politics & War link.
- **Global ping switch** in the Discord settings panel, persisted as
  `discordPingsEnabled`.
- **`/pings state:<on|off>`** adds or removes the ping role for the caller — the
  role itself is the opt-out.
- **Ping role provisioning.** `DISCORD_PING_ROLE_ID` is used when set; otherwise
  the bot resolves a role by `DISCORD_PING_ROLE_NAME` (default
  `Recruitment Pings`) and creates a mentionable one if it has Manage Roles.
- `DISCORD_PING_ROLE_ID` and `DISCORD_PING_ROLE_NAME` in `.env.example` and both
  compose files.

### Changed

- Config version is `v2.5`.

## 2.4.3 — 2026-12-05

### Added

- Discord embeds now link every nation to its Politics & War page:
  `https://politicsandwar.com/nation/id=<id>`. Single transmissions hyperlink the
  nation name; batch summaries and failure lists hyperlink each nation too.
  Markdown characters in nation names are escaped.

## 2.4.2 — 2026-12-05

### Fixed

- Discord rejected command registration because `/test` declared its required
  `confirm` option after the optional name options. Required options are now
  ordered first, with a regression test over every command definition.

## 2.4.1 — 2026-12-05

### Added

- **`.env` loading.** Lazarus reads `.env` from its working directory, then the
  launch directory, without overriding real shell or Docker variables.
- **`.env.example`** with every Discord and privacy-casing variable documented.
- `.env` is gitignored.

## 2.4.0 — 2026-12-05

### Added

- **Optional Discord bot** in the same process, using only the Guilds intent.
  - Transmission posts in `all`, `batch`, or `off` mode; batched bursts collapse
    into one summary after a quiet window.
  - Scheduled analytics every six hours, plus `/analytics` on demand.
  - Slash commands: `/status`, `/analytics`, `/queue`, `/sweep`, `/relay`,
    `/clearqueue`, `/settings`, `/editor`, `/test`, `/help`.
  - Admin settings panel with relay, telemetry, editor, and refresh buttons.
  - Modal editor for subject and HTML (split into two 4,000-character parts).
  - Admin gating by role or user id, falling back to the guild owner.
- In-process transmission event bus so the bot stays optional.
- Discord environment pass-through in both compose files.

### Changed

- Adds `discord.js` 14.
- Config version is `v2.4`.

## 2.3.0 — 2026-12-04

### Added

- **Privacy casing.** `docker-compose.privacy.yml` and `Caddyfile.privacy` put
  Caddy in front of Lazarus: TLS, only `/t/*` public, no access log, forwarding
  headers stripped, and the dashboard bound to host loopback.
- **`behindProxy` config** and `PUBLIC_BASE_URL` / `BEHIND_PROXY` environment
  overrides, so the compose file configures the relay without editing
  `config.json`.
- **Hard telemetry gate.** Tracking is refused unless analytics is enabled, the
  public base URL is reachable, and the proxy declaration is set.

### Changed

- Config version is `v2.3`.
- The telemetry settings panel gains the proxy declaration and explains why it
  is required.

## 2.2.1 — 2026-12-03

### Fixed

- The whole lock row is clickable now — label included — not just the 24 px
  circle. Pending rows highlight on hover; completed rows ignore clicks.

## 2.2.0 — 2026-12-03

Locks became a workflow instead of a wall of tags.

### Added

- **Interactive lock checklist** in the composer: each lock is a row with a
  circle button. Press it to remove that lock's block and auto-save.
- **Locks grouped above the message** instead of interleaved with the copy, so
  the template reads cleanly and the review list is in one place.
- **Preview shows the lock notes** above the message while locked, with a
  "review notes · not sent" label. They disappear as each lock is cleared.
- **Permanent fan-project disclaimer** at the end of the message itself, so the
  sent copy always carries it.
- Ready / unsaved states in the lock banner when all locks are cleared but the
  transmission has not been saved.

### Changed

- Clearing a lock auto-saves the transmission; clearing by hand still requires
  **Save transmission**.
- Config version is `v2.2`.

## 2.1.0 — 2026-12-03

Safety release: no unreviewed message can leave the relay.

### Added

- **Locked templates.** `<lock data-lock="...">` blocks are editor-only
  instructions. The server refuses to sweep or send while any remain, and the
  preview strips them, so a recipient never sees them.
- **A default template with four locks:** read-first guidance, invite
  verification, claims/link verification, and a compliance and disclaimer
  review. It ships with the standard Cerberus recruitment ad.
- **Composer lock banner** with the lock count, each lock's label, disabled
  test/send actions, and an explanation that locks are editor-only.
- **Placeholder guard.** `REPLACE_WITH_INVITE` and `REPLACE_ME` block sends and
  sweeps even after the locks are removed.
- `GET /api/appData` now reports `locks` and `placeholders`.

### Fixed

- **DNS and connect failures no longer burn a cooldown.** `ENOTFOUND`,
  `EAI_AGAIN`, `ECONNREFUSED`, and unreachable-host errors release the reserved
  60-hour entry, because the request never left the machine. Timeouts and 5xx
  still keep it.

### Changed

- Default subject is `The Normandy Calls \(nation)`.
- Config version is `v2.1`.

## 2.0.0 — 2026-12-02

First release that runs end to end. Renamed from Bar 3 to Lazarus and re-themed
for the Cerberus alliance from *Mass Effect 2*.

### Added

- Complete dashboard (`public/`): relay console, composer with token expansion
  and live preview, local telemetry, transmission log, settings, first-run
  activation, responsive mobile layout.
- Cerberus brand assets: banner, emblem sizes, favicon, flag, and
  `scripts/make_brand_assets.py` to regenerate them.
- Local open/click telemetry: campaign pixels and redirects served by the
  instance itself (`/t/p/:id.gif`, `/t/l/:id`).
- `LAN` access via `--host`, plus a Dockerfile and compose file.
- 55 tests across the relay, config, database, HTML compaction, and HTTP API;
  ESLint configuration.
- `GET /healthz`, `POST /api/sweep`, `POST /api/queue/clear`,
  `GET/POST /api/campaigns`.

### Fixed

- **The v3 sweep actually works.** The previous query asked for
  `vacation_mode_turns`, which is not a field on `Nation`; it is `vmode`. The
  sweep now orders by `DATE DESC`, pages only while results are inside the
  24-hour window, and reads the rate-limit headers.
- **The dashboard exists.** `public/` was gitignored upstream, so the server
  served a missing `index.html`.
- **P&W errors are surfaced.** `general_message` is returned as an array for
  validation failures; the relay only accepted a string and showed a generic
  rejection. Both forms are flattened now.
- **Subjects fit.** P&W caps subjects at 50 characters after token expansion.
  Subjects are clamped at a word boundary, and the composer shows the expanded
  count.
- **Messages render correctly in game.** P&W turns source newlines into `<br>`,
  which inflated spacing and split padded links. Source newlines are collapsed
  immediately before sending; explicit `<br>` tags are preserved.
- `getAllCampaigns()` called a NeDB method that does not exist.
- The databases ignored `--workingdir` and opened in `process.cwd()`.
- Partial or older `config.json` files produced `undefined` fields; configs now
  merge over defaults.
- Startup used the default sweep interval before the saved config loaded.
- The API key was returned to the dashboard; it is now masked.

### Changed

- **Cooldowns are reserved before send.** The 60-hour entry is written before
  the request and cleared only on a definitive P&W rejection. Timeouts, 5xx,
  and unreadable responses keep it, so an ambiguous failure cannot cause a
  duplicate.
- **Test sends obey the cooldown** and start it. They still allow allied
  nations so the composer can be tested.
- Dependencies updated for Node 20: Express 4.21, TypeScript 5.7, superagent 8.
- `npm start` builds first; `npm run dev` uses `tsx watch`.

### Removed

- The `t.bsnk.dev` telemetry dependency.
- `pkg` / Node 12 packaging.
- The CORS-open API surface and the third-party analytics service.
