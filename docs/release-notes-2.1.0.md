# LAZARUS 2.1.0

![Lazarus — Cerberus Network recruitment relay](https://raw.githubusercontent.com/LeTrollologist/lazarus/master/docs/lazarus-banner.png)

**Safety release: no unreviewed message can leave the relay.**

Lazarus 2.0.0 made the relay work. 2.1.0 makes it harder to fire by accident.
The shipped message is now a **locked template**: four `<lock>` blocks carry the
instructions, disclaimers, and review steps in the editor, and the server
refuses to sweep or send until every one is removed.

![Locked composer](https://raw.githubusercontent.com/LeTrollologist/lazarus/master/docs/screens/locked-composer.jpg)

## The four locks

1. **Read before you send** — how locks work, subject guidance, and the warning
   that a test send starts the 60-hour cooldown.
2. **Invite link** — replace the placeholder invite and verify it in a private
   window.
3. **Claims and links** — verify the alliance id, training and warchest claims,
   and the progression ladder before promising anything.
4. **Compliance check** — unaligned new nations only, one message per nation per
   60 hours, no scraping, and the fan-project disclaimer.

Locks are **editor-only**. They appear in the HTML source and the composer
banner, are stripped from the preview, and can never reach a recipient. While
any lock remains:

- sweeps refuse to find or queue nations;
- test sends and queue sends are refused;
- the dashboard shows **Template locked** with each lock's label.

`REPLACE_WITH_INVITE` (or `REPLACE_ME`) is also refused until replaced, so
deleting the locks alone cannot send a message with a dead invite.

## Also fixed

**DNS and connection failures no longer burn a cooldown.** In 2.0.0 a network
error after reserving the 60-hour entry kept the reservation. `ENOTFOUND`,
`EAI_AGAIN`, `ECONNREFUSED`, and unreachable-host errors now release it, because
the request never left the machine. Timeouts, connection resets, and 5xx still
keep it, so a message that might have been delivered can never be sent twice.

## Upgrade notes

- Fresh installs get the locked template by default.
- Existing `config.json` files are not overwritten automatically. If you want
  the lock safety on an existing install, copy the template from `src/config/
  defaults.ts` into the composer (or start from a new working directory).
- The default subject is now `The Normandy Calls \(nation)` (28 characters).
- Config version is `v2.1`.

## Install

```bash
git clone https://github.com/LeTrollologist/lazarus.git
cd lazarus
npm install
npm start
```

Docker:

```bash
docker compose up -d --build
```

## Verification

- 65 tests pass; build and lint clean.
- Live checks against the running relay: `POST /api/sweep` and
  `POST /api/sendMessage` both refuse with the lock error, and the cooldown
  ledger is untouched.

## Notes

- Locks are a guardrail, not a spell-checker: read the message before deleting
  lock 4.
- Test sends are real messages and consume the 60-hour cooldown. Use an allied
  or dedicated test nation.
- Fan project. *Mass Effect* and *Mass Effect 2* are properties of Electronic
  Arts and BioWare; Politics & War belongs to its respective owners.
