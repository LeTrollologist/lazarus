# LAZARUS 2.4.0

**The relay gets a Discord presence.**

Lazarus can now run a Discord bot in the same process. It posts transmissions and
analytics, and gives you a management panel without opening the dashboard. It is
entirely optional: without `DISCORD_TOKEN` the bot stays off.

## What it does

- **Transmission posts**, three modes:
  - `all` — one embed per send.
  - `batch` (default) — a queue flush becomes one summary after a quiet window,
    with sent/failed counts, nation names, and failure reasons. A lone send
    still posts a single embed.
  - `off` — no transmission posts.
- **Analytics** every six hours, plus `/analytics` on demand: relay state, queue,
  24-hour sends, API quota, locks, telemetry state, last sweep, and the latest
  campaigns with opens/clicks.
- **Slash commands**:
  `/status`, `/analytics`, `/queue`, `/sweep`, `/relay`, `/clearqueue`,
  `/settings`, `/editor`, `/test`, `/help`.
- **Admin panel** with buttons: relay on/off, telemetry on/off, edit message,
  refresh.
- **Modal editor** for the subject and HTML. The HTML is split into two
  4,000-character inputs; saving uses the same config path as the dashboard, so
  locks and the invite placeholder still block sending.
- **`/test`** sends a real message and starts the 60-hour cooldown. It requires
  `confirm:true`.
- **Admin gating** by user id, then role id, then guild owner. Admin replies are
  ephemeral.

## Setup

1. Create a Discord application, add a bot, copy the token.
2. Invite with `bot` and `applications.commands`. **No privileged intents.**
3. Set the environment variables:

```powershell
$env:DISCORD_TOKEN = "..."
$env:DISCORD_CHANNEL_ID = "..."
$env:DISCORD_GUILD_ID = "..."          # optional: instant command registration
$env:DISCORD_ADMIN_ROLE_IDS = "..."    # comma separated
$env:DISCORD_ADMIN_USER_IDS = "..."    # comma separated
$env:DISCORD_NOTIFY = "batch"          # all | batch | off
npm start
```

Docker users can pass the same variables through the compose files.

4. Run `/settings` in the server.

## Notes

- The bot uses only the **Guilds** intent. It does not read message content or
  the member list.
- Keep the notification channel private: posts include nation and leader names,
  and the settings panel shows a masked API key.
- Internal guard failures (cooldown, locked template, in-flight) are not posted;
  P&W rejections and successes are.
- The bot was not live-logged-in during this build (no token was available), so
  the gateway path is untested here. Formatting, batching, gating, and command
  wiring are covered by tests and type-checks.

## Verification

- 77 tests pass; build and lint clean.
- With no token, the bot logs `[discord] disabled (no DISCORD_TOKEN)` and the
  relay runs normally.

## Upgrade notes

- Config version is `v2.4`.
- `discord.js` 14 is now a dependency.
- Existing installs behave identically until `DISCORD_TOKEN` is set.
