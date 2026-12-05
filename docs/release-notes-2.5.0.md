# LAZARUS 2.5.0

**Pings, with an off switch and an opt-out.**

Transmission notifications can now mention a role, batch nations each get their
own linked line, and members can opt out by removing that role.

## What changed

- **One role ping per notification.** Single sends and batch summaries mention
  the configured role once. A ten-nation batch is one ping, not ten.
- **Batch nation links are one per line**, each pointing at
  `politicsandwar.com/nation/id=<id>`. Failures are linked too.
- **Global pings switch** — the Discord settings panel has a `Turn pings on/off`
  button. The value is persisted as `discordPingsEnabled` in `config.json`.
- **`/pings state:on|off`** adds or removes the ping role from the caller. The
  role is the opt-out mechanism, so Discord excludes them without a separate
  suppression list.
- **Role provisioning.** If `DISCORD_PING_ROLE_ID` is set, that role is used. If
  not, the bot looks for `DISCORD_PING_ROLE_NAME` (default `Recruitment Pings`)
  and creates a mentionable role when it has **Manage Roles** and room in the
  hierarchy. Otherwise it logs the reason and posts without a mention.
- **Test-only batches never ping.**

## Setup

1. Either set `DISCORD_PING_ROLE_ID`, or leave it blank and let the bot create
   the role.
2. For creation and `/pings` to work, the bot needs **Manage Roles**, and its
   highest role must sit above the ping role.
3. Optionally change `DISCORD_PING_ROLE_NAME`.

```ini
DISCORD_PING_ROLE_ID=
DISCORD_PING_ROLE_NAME=Recruitment Pings
```

## Commands

- `/pings state:<on|off>` — per-member opt in/out.
- `/settings` — global pings button alongside relay, telemetry, editor, refresh.

## Verification

- 90 tests pass; build and lint clean.
- New tests cover mention gating (disabled, unset role, test-only), linked batch
  lists, command ordering, and the config default.
- Live restart logs whether the ping role was resolved or created.

## Notes

- Role mentions respect Discord permissions; the bot needs Manage Roles only for
  creating/toggling the role, not for mentioning it.
- Keep the notification channel private; posts include nation and leader names.
