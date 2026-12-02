# LAZARUS 2.0.0

![Lazarus — Cerberus Network recruitment relay](https://raw.githubusercontent.com/LeTrollologist/lazarus/master/docs/lazarus-banner.png)

**The Cerberus Network recruitment relay for Politics & War.**

Lazarus is a complete rebuild of the abandoned **Bar 3** server, renamed for the
Lazarus Project and themed for the Cerberus alliance from *Mass Effect 2*. It
watches the P&W v3 feed for newly founded, unaligned nations and sends them a
personalised recruitment message inside the game's automation rules — with a
dashboard that actually exists.

This is the first release that runs end to end.

## Highlights

- **A real dashboard** — relay console, composer with `\(nation)` / `\(leader)`
  tokens and a live preview, local telemetry, transmission log, settings, and a
  first-run activation panel. No frontend build step, no CDN.
- **The v3 sweep works** — `vmode` instead of the nonexistent
  `vacation_mode_turns`, `DATE DESC` ordering, pagination that stops at the
  24-hour window, and rate-limit headers.
- **Local telemetry** — opens and clicks are recorded by your instance. The
  `t.bsnk.dev` dependency is gone; nothing leaves the machine except calls to
  `api.politicsandwar.com`.
- **Deliverability fixed** — subjects are clamped to P&W's 50-character limit
  after token expansion, rejection arrays from P&W are surfaced verbatim, and
  message source newlines are collapsed so P&W's newline-to-`<br>` conversion
  no longer double-spaces the ad or splits the button.
- **Rule-safe cooldowns** — the 60-hour entry is reserved before the request and
  released only on a definitive rejection. Timeouts keep it. Test sends are
  counted too. An in-flight guard stops a manual test racing the queue.
- **55 tests**, lint, Docker, and a brand guide (`BRAND.md`).

## Fixes since Bar 3 1.1.1

- GraphQL field error that made every sweep fail before it could queue a nation.
- Missing `public/` dashboard (upstream gitignored it).
- `getAllCampaigns()` calling a NeDB method that does not exist.
- Databases ignoring `--workingdir`.
- Partial configs producing `undefined` values.
- Startup ordering: the first sweep used the default interval.
- The API key being returned to the browser.
- Subject-length rejection being reported as a generic failure.
- Message HTML being double-spaced by P&W's newline conversion.

## Install

Requires **Node.js 20+**.

```bash
git clone https://github.com/LeTrollologist/lazarus.git
cd lazarus
npm install
npm start
```

The dashboard opens at <http://localhost:8055>. Paste your P&W API key into the
activation panel, set the alliance name/ID, then switch the relay on.

Docker:

```bash
docker compose up -d --build
```

State lives in `./data`; the dashboard binds inside the container, so put TLS in
front of it if it is reachable from the internet.

## Upgrade notes

- `analytics.db` (Bar 3 campaigns) is replaced by `lazarus.db`; old campaigns do
  not migrate.
- An existing `recruitment_history.db` is preserved when Lazarus runs in the same
  working directory, so the 60-hour ledger carries over.
- The API key is no longer returned by the dashboard; it is stored in
  `config.json` and shown only as a mask.
- Subjects over 50 characters are trimmed at send; the composer counts the
  expanded subject.
- Test sends now start a 60-hour cooldown for that nation.
- `public/` is part of the repository now.

## Verification

- `npm run build`, `npm run lint`, and 55 tests pass.
- End-to-end run against the live P&W API: **76 of 76 messages delivered**, zero
  failures, all recorded in the cooldown ledger.
- Dashboard verified in headless Chromium with no console errors at desktop and
  mobile widths.

## Notes

- Lazarus binds to `127.0.0.1` by default and has no login. Use `--host` only on
  a trusted network, and put authentication in front of it if it is exposed.
- Telemetry is off by default and needs an internet-reachable public base URL.
- Fan project. *Mass Effect* and *Mass Effect 2* are properties of Electronic
  Arts and BioWare. Politics & War belongs to its respective owners. Unaffiliated
  with either.
