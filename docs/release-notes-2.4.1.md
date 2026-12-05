# LAZARUS 2.4.1

**Configuration without the shell dance.**

Lazarus now reads a local `.env` file, so the Discord bot and privacy-casing
settings no longer need to be exported in every terminal.

## What changed

- `.env` is loaded from the working directory first, then the launch directory.
- Real shell or Docker environment variables always win; the file only fills in
  what is missing.
- `.env.example` documents every value:

  ```text
  DISCORD_TOKEN=
  DISCORD_CHANNEL_ID=
  DISCORD_GUILD_ID=
  DISCORD_ADMIN_ROLE_IDS=
  DISCORD_ADMIN_USER_IDS=
  DISCORD_NOTIFY=batch
  DISCORD_BATCH_WINDOW_MS=15000
  DISCORD_ANALYTICS_INTERVAL_MS=21600000
  ```

- `.env` is gitignored; `.env.example` is committed.
- Startup logs `[env] loaded .../.env` so it is obvious the file was picked up.
- With an empty `DISCORD_TOKEN`, the bot stays off.

## Upgrade

```powershell
Copy-Item .env.example .env
# edit .env
npm start
```

Existing shell/Docker variables continue to take precedence, so nothing changes
for deployments that already set them.

## Verification

- 81 tests pass; build and lint clean.
- Tested the loader against comments, `export`, quoted values, malformed lines,
  and pre-set environment variables.
- Running with the shipped `.env` logs the file and keeps the bot disabled.

## Notes

- `.env` is plain text. Do not commit it; do not put it in shared folders.
- Docker users can keep passing variables through compose, or mount a `.env`.
