# LAZARUS 2.6.1

**Queue window: 3 minutes 30 seconds by default.**

The default wait before a queued nation is messaged drops from 5 minutes to
3:30. The setting now appears directly in the queue-window select.

## Changed

- Default `queueTime`: `300000` → `210000`.
- Settings select gains **3 minutes 30 seconds**.
- README and config table updated.

Existing installs are untouched: `config.json` keeps its saved `queueTime`. Only
new configs move to 3:30.

## Upgrade

```powershell
git pull
npm install
npm start
```

To apply it to an existing install, pick **3 minutes 30 seconds** under
Settings → Cadence and save.

## Verification

- Build, lint, and 96 tests pass.
- No relay or template behavior changed.
