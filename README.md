# LAZARUS

**The Cerberus Network recruitment relay for Politics & War.**

![Lazarus — Cerberus Network recruitment relay](docs/lazarus-banner.png)

[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Node.js](https://img.shields.io/badge/Node.js-20+-339933?style=flat-square&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![P&W API v3](https://img.shields.io/badge/Politics%20%26%20War-API%20v3-FF6B1A?style=flat-square)](https://api.politicsandwar.com/graphql-playground)
[![License: MIT](https://img.shields.io/badge/License-MIT-828891?style=flat-square)](LICENSE)

> *Every Network begins with a wreck. The Lazarus Project rebuilds it.*
>
> Lazarus is named for the programme that rebuilt the Normandy and its commander.
> A recruitment relay does the same job for a young alliance: it finds the new
> nations worth rebuilding around, opens a file on each one, and sends the brief.

**Lazarus** is a self-hosted recruitment relay for the browser game
**Politics & War**. It watches the P&W v3 GraphQL feed for newly founded,
unaligned nations and sends them a personalised recruitment message on your
alliance's behalf — inside the game's automation rules.

It is a full rebuild of the abandoned **Bar 3** server, renamed and re-themed for
the **Cerberus** alliance from *Mass Effect 2*.

![Relay console](docs/screens/console.jpg)

## What it does

- **Sweeps the nation feed** every few minutes for nations founded in the last
  24 hours, at or below score 50, unaligned, and not on vacation.
- **Queues them** for a configurable window (default 3 minutes 30 seconds) before
  sending, so a brand-new player is not hit within seconds of founding.
- **Sends one message at a time**, 1.5 seconds apart, with a persisted
  **60-hour per-nation cooldown** — the same nation is never messaged twice
  inside the window, even across restarts. The cooldown is reserved *before*
  the request and released only on a definitive P&W rejection, so a timeout or
  a crash cannot produce a duplicate. Test sends obey it too.
- **Optional Discord bot.** Single or batched transmission posts, periodic
  analytics, slash commands, an admin settings panel, and a modal editor.
- **Multi-template rotation (optional).** Three slots — RM1, RM2, RM3 — rotate
  per nation, evenly or weighted. Each nation still gets exactly one message.
  All three must be unlocked before anything sends, and the queue survives a
  restart with its assignments intact.
- **Cerberus Treasury tax panel.** Reads the alliance's incoming bank records
  through the official v3 API and turns them into cash/resource totals, a daily
  chart, a per-member breakdown, and a filterable record table.
- **Tracks opens and clicks locally** — your own pixel and redirect, no third
  party. Campaigns roll up sends, opens, clicks, rates, and per-template
  activity.
- **Ships locked.** The default template carries four `<lock>` blocks with
  instructions, disclaimers, and review steps. Lazarus refuses to sweep or send
  while any remain. The composer lists them as a checklist, and the preview
  shows them as review notes until they are cleared. An invite placeholder
  blocks sending too.
- **Composes in lore**: subject and HTML body with `\(nation)`, `\(leader)`,
  `\(alliance)`, and `\(alliance_url)` tokens, a live preview, and a test send.
  Source newlines are collapsed before sending, because P&W renders each one as
  a line break (and turns indentation into double spacing).
- **Tracks opens and clicks locally** — your own pixel and redirect, no third
  party. Campaigns roll up sends, opens, clicks, rates, and per-template
  activity.
- **Stays out of the way**: one Node process, one dashboard, one data directory
  (`config.json`, `state.json`, `queue.json`, NeDB files). Nation names in the
  queue, recent sends, and sent log link to their P&W pages.

## Multi-template sending

Off by default. Turn it on under **Settings → Templates**, then the composer
shows a `Single / Multi` switch above the preview and tabs for **RM1**, **RM2**,
and **RM3**. Each slot has its own subject, HTML, lock checklist, and preview.

- **One nation, one message.** Rotation only chooses which body is used. The
  60-hour ledger still guarantees a nation is never messaged twice.
- **Even rotation** cycles `RM1 → RM2 → RM3 → RM1` using a cursor persisted in
  `state.json`, so the distribution survives restarts instead of resetting.
- **Weighted rotation** picks by each slot's weight (1–100), set beside the tabs.
- **All three must be ready.** A `<lock>` block, empty body, or
  `REPLACE_WITH_INVITE` in any slot blocks sweeps and sends; nothing is quietly
  skipped or double-served.
- **Assignments are durable.** The queue is written to `queue.json`, including
  the chosen slot per nation. A restart resumes the same queue and templates.
- **Per-template analytics.** Each slot gets its own tracking pixel and its own
  link records, so opens and clicks are attributable once telemetry is active.
  The Telemetry view has a **By template** table, and Discord notifications show
  which slot was used.

The first time multi-template is enabled, all three slots are seeded from the
current single template. Edit and unlock each one before turning the relay on.

## Tax panel

The **Taxes** view is a Cerberus Treasury panel built from the official Politics
& War v3 `bankrecs` query — no scraping, no Firebase, no third-party copy of
alliance finances.

- **Incoming bank records only**: `receiver_id` is the alliance, last 30 days.
- **Cash and resources**: money, food, coal, oil, uranium, lead, iron, bauxite,
  gasoline, munitions, steel, and aluminum.
- **Filters**: Today / 7 days / 30 days, and All / Taxes / Deposits / Other.
- **Charts**: daily cash flow or resource lines, filtered by selected members.
- **Members**: cash and record counts, with checkboxes that drive the chart.
- **Records**: date, linked member, kind, cash, resources, and note.
- **Classification**: a non-zero `tax_id` or a note containing “tax” is a tax;
  “deposit” is a deposit; everything else is other (`#ignore` lands here).

Data is cached in `tax-cache.json` for ten minutes; **Refresh from API** forces a
reload. The panel needs a configured alliance id and API key, and each refresh
uses API quota. If the API is unavailable, the last cache is shown and marked
stale.

The panel is read-only: it never moves resources or changes tax brackets.

## Screens

| Composer | Telemetry |
| --- | --- |
| ![Composer](docs/screens/composer.jpg) | ![Telemetry](docs/screens/telemetry.jpg) |

| First activation | Sent log |
| --- | --- |
| ![First activation](docs/screens/activation.jpg) | ![Sent log](docs/screens/transmissions.jpg) |

| Settings | Mobile console |
| --- | --- |
| ![Settings](docs/screens/settings.jpg) | ![Mobile console](docs/screens/mobile.jpg) |

The dashboard is deliberately framework-free: `public/index.html`,
`public/app.css`, and `public/app.js`, served by the same Express process.
No frontend build step, no CDN, no external fonts.

## Locked templates

![Locked composer](docs/screens/locked-composer.jpg)

The shipped message is a template, not a finished transmission. It contains
four `<lock>` blocks:

1. **Read before you send** — how the locks work, subject guidance, and the
   warning that a test send starts the 60-hour cooldown.
2. **Invite link** — replace the Discord invite and verify it in a private
   window.
3. **Claims and links** — check the alliance id, the training/warchest claims,
   and the progression ladder before promising anything.
4. **Compliance check** — unaligned new nations only, one message per nation per
   60 hours, no scraping, and the fan-project disclaimer.

Locks sit above the message. Each one is a row in the composer checklist: press
the circle (or anywhere on the row) to remove that block and save the
transmission. The preview shows the lock notes above the message until they are
cleared, marked "review notes · not sent"; they never reach a recipient. While
any lock remains:

- sweeps refuse to find or queue nations;
- test sends and queued sends are refused;
- the dashboard shows "Template locked" and lists the locks.

Clearing a lock removes its block and auto-saves. Removing locks by hand in the
editor works too, but you must save before sending is re-enabled.
`REPLACE_WITH_INVITE` (or `REPLACE_ME`) is also refused until replaced, so
removing the locks alone cannot send a template with a dead invite. The message
itself ends with a permanent fan-project disclaimer.

## Discord bot (optional)

The bot runs inside the Lazarus process and uses only the **Guilds** intent — no
message content, no member list. Without `DISCORD_TOKEN` it stays off and the
relay behaves exactly as before. Put the values in `.env` (copy
`.env.example`) or the shell/Docker environment; real environment variables win.

| Variable | Default | Purpose |
| --- | --- | --- |
| `DISCORD_TOKEN` | — | Bot token; presence enables the bot |
| `DISCORD_CHANNEL_ID` | — | Notifications and scheduled analytics channel |
| `DISCORD_GUILD_ID` | — | Register slash commands instantly in this guild |
| `DISCORD_PING_ROLE_ID` | — | Role mentioned on transmission posts |
| `DISCORD_PING_ROLE_NAME` | `Recruitment Pings` | Role to resolve/create when no ID is set |
| `DISCORD_ADMIN_ROLE_IDS` | — | Comma-separated role ids allowed to manage |
| `DISCORD_ADMIN_USER_IDS` | — | Comma-separated user ids allowed to manage |
| `DISCORD_NOTIFY` | `batch` | `all`, `batch`, or `off` |
| `DISCORD_BATCH_WINDOW_MS` | `15000` | Quiet window before a batch is posted |
| `DISCORD_ANALYTICS_INTERVAL_MS` | `21600000` | Scheduled report interval; `0` disables |

### Notifications

- `all` — one embed per transmission.
- `batch` — a burst becomes one summary once the queue goes quiet; a lone send
  still posts a single embed. Counts, nation names, and failure reasons are
  included, and every batch nation is linked on its own line.
- `off` — no transmission posts. Scheduled analytics still run if a channel is
  configured.

Internal guard failures (cooldown, locked template, in-flight) are not posted;
P&W rejections and successes are.

### Commands

| Command | Admin | Purpose |
| --- | --- | --- |
| `/status` | no | Relay, queue, locks, 24-hour totals |
| `/analytics` | yes | Sends, opens, clicks, campaigns, API quota |
| `/queue` | yes | Current send queue |
| `/sweep` | yes | Run a sweep now |
| `/relay state:<on\|off>` | yes | Switch the relay |
| `/clearqueue` | yes | Drop queued nations |
| `/pings state:<on\|off>` | no | Add or remove the ping role on yourself |
| `/settings` | yes | Relay, telemetry, pings, multi-template, mode, RM1–3 buttons |
| `/templates` | yes | Show the three slots, weights, subjects, and readiness |
| `/editor template:<rm1\|rm2\|rm3>` | yes | Edit a slot (or the single template) in a modal |
| `/test nation_id:<id> confirm:true template:<rm1\|rm2\|rm3>` | yes | Real test send, starts the cooldown |
| `/help` | no | Command list and notification mode |

Admins are resolved from `DISCORD_ADMIN_USER_IDS`, then
`DISCORD_ADMIN_ROLE_IDS`; if neither is set, only the guild owner can manage.
Admin replies are ephemeral.

The editor modal splits the HTML into two 4,000-character parts. Saving goes
through the same config path as the dashboard, so locks and the invite
placeholder still block sending. `/settings` has a second row for multi-template
on/off, even/weighted mode, and editing RM1–RM3 directly.

### Pings

Transmission posts mention a configured role exactly once — not once per nation,
and never for test-only batches. The role is the opt-out mechanism:

- Set `DISCORD_PING_ROLE_ID`, or leave it blank and let the bot resolve/create
  the role named by `DISCORD_PING_ROLE_NAME`. Creation needs **Manage Roles** and
  a role position below the bot's highest role.
- `/pings state:on|off` adds or removes the role from the caller.
- `/settings` has a global **Pings on/off** button, stored as
  `discordPingsEnabled` in `config.json`.

If no role exists and the bot cannot create one, it logs the reason and sends
notifications without a mention.

### Setup

1. Create an application at <https://discord.com/developers/applications>, add a
   bot, and copy its token.
2. Invite it with `bot` and `applications.commands` scopes. No privileged
   intents are required. Add **Manage Roles** if you want the bot to create and
   toggle the ping role.
3. Put the token and channel id in `.env` (or set the environment variables) and
   start Lazarus.
4. Run `/settings` in the server.

Docker users can pass the same variables to `docker-compose.yml` or
`docker-compose.privacy.yml`; both files forward them.

Keep the notification channel private: posts include nation and leader names,
and the settings panel shows a masked API key.

## Quick start

Requires **Node.js 20+**.

```bash
git clone https://github.com/LeTrollologist/lazarus.git
cd lazarus
cp .env.example .env
npm install
npm start
```

Open `.env` and fill in the Discord values if you want the bot; the relay itself
needs nothing there. `npm start` compiles the TypeScript and serves the dashboard
at <http://localhost:8055>.

Lazarus loads `.env` from its working directory (then the launch directory) and
never overrides real shell or Docker variables.

On first run, the activation panel asks for:

1. **API key** — P&W → Account → API Key. Use a read-only key if you can; the
   only write Lazarus performs is `/api/send-message`.
2. **Alliance name / ID** — used for the `\(alliance)` and `\(alliance_url)`
   tokens.
3. **Public base URL** — optional, and only needed for open/click telemetry.

Then switch the relay **ON**. The first sweep starts ten seconds later.

### CLI flags

| Flag | Default | Description |
| --- | --- | --- |
| `--port`, `-p` | `8055` | Dashboard port |
| `--host`, `-H` | `127.0.0.1` | Bind interface; use `0.0.0.0` for LAN access |
| `--workingdir`, `-w` | current directory | Where `config.json`, `state.json`, and the databases live |
| `--debug`, `-d` | `false` | Verbose logs; also suppresses browser auto-open |
| `--headless`, `-n` | `false` | Do not open a browser |
| `--help` | — | Generated help |

### Docker

```bash
docker compose up -d --build
```

The compose file publishes `8055`, keeps state in `./data`, binds `0.0.0.0`
inside the container, and starts headless. Put TLS in front of it if it is
reachable from the internet.

## How a sweep works

```text
                    ┌─────────────────────────────┐
  every 3 minutes   │  P&W v3 GraphQL             │
  ─────────────────▶│  nations(first: 100,        │
                    │    max_score: 50,           │
                    │    vmode: false,            │
                    │    orderBy: DATE DESC)      │
                    └──────────────┬──────────────┘
                                   │
                     filter: unaligned · vmode 0 ·
                     score ≤ 50 · founded < 24h
                                   │
                    ┌──────────────▼──────────────┐
                    │  queue (default 5 min)      │
                    │  dedupe by nation id        │
                    └──────────────┬──────────────┘
                                   │  one every 1.5 s
                    ┌──────────────▼──────────────┐
                    │  60 h cooldown ledger       │
                    │  POST /api/send-message/    │
                    └──────────────┬──────────────┘
                                   │
              optional local telemetry: pixel + link redirect
```

## Configuration

Everything is saved to `config.json` in the working directory:

| Key | Default | Notes |
| --- | --- | --- |
| `apiKey` | — | Stored locally; never returned by the API (only a mask) |
| `allianceName` | `Cerberus` | Powers `\(alliance)` |
| `allianceId` | — | Powers `\(alliance_url)` |
| `publicBaseUrl` | — | Origin for tracking links; blank disables them |
| `messageSubject` | Cerberus subject | Single-template subject; tokens supported |
| `messageHTML` | Cerberus message | Single-template body; tokens supported |
| `multiTemplateEnabled` | `false` | Enables RM1–RM3 rotation |
| `templateMode` | `even` | `even` or `weighted` |
| `templates` | three locked slots | RM1–RM3: name, subject, HTML, weight (1–100) |
| `analyticsEnabled` | `false` | Local open/click tracking |
| `behindProxy` | `false` | Required for telemetry; declares a logging-free proxy |
| `updatePeriodMilliseconds` | `180000` | Sweep cadence, clamped to 1–60 min |
| `queueTime` | `210000` | Queue window, clamped to 1–60 min |

`state.json` holds the relay on/off switch and the even-rotation cursor.
`queue.json` holds the durable send queue and each entry's template assignment.
`tax-cache.json` holds the last tax snapshot. Older configs without `templates`
are seeded from the single template on load.

`PUBLIC_BASE_URL` and `BEHIND_PROXY` environment variables override the matching
config fields at startup, which is how the privacy compose file configures the
relay without editing `config.json`.

Politics & War caps message subjects at 50 characters *after* token expansion.
Lazarus trims a longer subject at send time and the composer counts the
expanded length as you type.

## HTTP API

| Method | Route | Purpose |
| --- | --- | --- |
| `GET` | `/healthz` | Liveness and version |
| `GET` | `/api/appData` | Dashboard snapshot: state, queue, sends, quota |
| `GET` | `/api/config` | Config with the API key redacted |
| `GET` | `/api/taxes?range=24h\|7d\|30d&kind=all\|tax\|deposit\|other` | Tax snapshot; `refresh=1` bypasses the cache |
| `POST` | `/api/config` | Validate and save config (omit `apiKey` to keep it) |
| `POST` | `/api/setApplicationState` | `{applicationOn: boolean}` |
| `POST` | `/api/sweep` | Force a sweep now |
| `POST` | `/api/sendMessage` | `{nationID, nationName, leaderName}` test send |
| `POST` | `/api/queue/clear` | Drop the in-memory queue |
| `GET` | `/api/campaigns` | Campaigns with opens, clicks, and rates |
| `POST` | `/api/campaigns` | `{name}` create a campaign |
| `GET` | `/t/p/:id.gif` | 1×1 tracking pixel |
| `GET` | `/t/l/:id` | Click redirect |

## Privacy

Bar 3 posted tracking pixels and short links to `t.bsnk.dev`, which meant a
third party saw every recipient's IP and every click. Lazarus renders those
endpoints itself:

- The pixel is served by your instance.
- The redirect is served by your instance.
- Nothing is sent anywhere except `api.politicsandwar.com`.
- Telemetry is off by default and requires an explicitly configured,
  internet-reachable base URL.

## Privacy casing (optional)

`docker-compose.privacy.yml` runs Caddy in front of Lazarus so the public
internet can reach only the tracking endpoints:

- Caddy terminates TLS and exposes **only `/t/*`**; everything else returns 404.
- Caddy keeps **no access log** and strips `X-Forwarded-For`, `X-Real-IP`, and
  `Forwarded`, so Lazarus sees the proxy rather than the recipient.
- Lazarus publishes only on `127.0.0.1:8055`; the dashboard never reaches the
  internet.
- Caddy still sees the connection in memory. This moves the observation point;
  it does not make the IP invisible.

```bash
RELAY_DOMAIN=relay.example.com docker compose -f docker-compose.privacy.yml up -d --build
```

Point the domain's A/AAAA record at the host, allow ports 80 and 443, and open
the dashboard at <http://127.0.0.1:8055>.

Telemetry is hard-gated: `analyticsEnabled`, a public base URL, **and**
`behindProxy` must all be true, or no pixel is embedded and no link is rewritten.
The compose file sets `PUBLIC_BASE_URL=https://$RELAY_DOMAIN` and
`BEHIND_PROXY=true`; enable the analytics toggle in the dashboard.

## Politics & War rules

Lazarus is built to stay inside the game's automated-recruitment rules:

- **Unaligned only** — `alliance_id` is `null`/`0` before a nation is queued,
  and checked again immediately before sending.
- **New nations only** — founded within the last 24 hours and score ≤ 50.
- **60-hour cooldown** — persisted per nation id in `recruitment_history.db`.
- **Reserved before send** — the cooldown is written before the message leaves
  and cleared only on a definitive rejection. Ambiguous failures keep it.
- **Test sends are real messages** — they obey the cooldown and start it.
- **One message per 1.5 seconds** — the queue serialises sends.
- **No mass DMs, no scraping** — one in-game message per nation, no repeat.

Politics & War may change its API or rules. You are responsible for how your key
is used.

## What changed from Bar 3

This repository started as `LeTrollologist/bar3-server`, itself a copy of
`bsnk-dev/bar3-server` (MIT, last release 1.1.1, 2022). The upstream server did
not run as shipped and its dashboard was not in the repository. Lazarus is the
repair and the rebrand:

- **The dashboard exists.** `public/` was gitignored upstream, so the server
  served a missing `index.html`. Lazarus ships a complete, themed dashboard and
  stops ignoring it.
- **The v3 sweep works.** The previous migration asked GraphQL for
  `vacation_mode_turns`, which is not a field on `Nation` (`vmode` is). Every
  sweep failed before it could queue a nation. The query now uses the real
  schema, orders by `DATE DESC`, pages only while results are still inside the
  24-hour window, and reads rate-limit headers.
- **Telemetry is local.** The `t.bsnk.dev` dependency is gone.
- **`getAllCampaigns()` no longer calls a method NeDB does not have.**
- **Databases honour `--workingdir`.** They used to open in `process.cwd()`
  regardless of the flag.
- **Configs merge over defaults**, so an older or partial `config.json` no
  longer produces `undefined` fields.
- **Startup order is explicit**, so the first sweep uses the saved interval.
- **The API key is never returned** — the dashboard only receives a mask.
- **Dependencies and toolchain are current**: Express 4.21, TypeScript 5.7,
  Node 20 target, `pkg`/Node 12 packaging removed, Docker added.
- **Tests and lint**: 98 tests across the relay, config, database, HTML
  compaction, locks, templates, queue persistence, taxes, privacy, Discord
  formatting/batching/commands/pings, env loading, and HTTP surface; ESLint
  configured for TypeScript.

## Development

```bash
npm install
npm run dev      # tsx watch, opens http://localhost:8055
npm run build    # tsc -> build/
npm test         # node:test via tsx
npm run lint
npm run assets   # regenerate brand PNGs from assets/brand (needs Pillow)
```

Architecture:

```text
src/
  index.ts              process wiring: args, state, DB, HTTP, scheduler
  brand.ts              product identity in one place
  config/defaults.ts    default config, message, cooldown
  interfaces/           domain + campaign types
  services/
    state.ts            config, switches, quota, warnings
    database.ts         NeDB campaigns + cooldown ledger
    analytics.ts        local pixel/link instrumentation
    messages.ts         compose, guard, send, queue, retry
    nationSearch.ts     v3 GraphQL sweep + eligibility
    openApp.ts          address banner and browser open
  jobs/scheduler.ts     sweep + queue loops
  loaders/arguments.ts  CLI parsing
  api/
    index.ts            Express app, validation, static shell
    routers/tracking.ts pixel and redirect endpoints
public/                 dashboard (no build step)
assets/brand/           source artwork
scripts/                brand asset generator
test/                   node:test suites
```

## Roadmap

1. Per-campaign message variants (A/B subject lines).
2. A "do not contact" list and a nation-level suppression rule.
3. Webhook/embed notifications into Discord when a sweep finds a wave.
4. Multi-alliance / coalition mode.

## License

MIT. See [LICENSE](LICENSE).

Lazarus is a non-commercial fan project. *Mass Effect* and *Mass Effect 2* are
properties of Electronic Arts and BioWare. Politics & War is the property of its
respective owners. This project is unaffiliated with either.
