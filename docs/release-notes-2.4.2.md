# LAZARUS 2.4.2

**Fix: slash commands now register.**

The first live login exposed a Discord API rule: a command cannot declare a
required option after an optional one. `/test` did, so the whole command set was
rejected with:

```
Required options must be placed before non-required options
```

`/test` now orders `nation_id` and `confirm` first, then the optional
`nation_name` and `leader_name`. A regression test walks every command
definition and fails if any required option follows an optional one.

## Verification

- 83 tests pass; build and lint clean.
- Live login: `Lazarus#5515 online`, commands registered.
- Existing commands are unchanged in behaviour.

## Upgrade

```powershell
git pull
npm install
npm start
```

Restart once; the bot re-registers the commands on startup.
