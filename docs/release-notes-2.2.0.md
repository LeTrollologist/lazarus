# LAZARUS 2.2.0

![Lazarus — Cerberus Network recruitment relay](https://raw.githubusercontent.com/LeTrollologist/lazarus/master/docs/lazarus-banner.png)

**Locks you can actually work through.**

2.1.0 added the four `<lock>` blocks. 2.2.0 turns them into a checklist: the
locks move above the message, each one gets a circle button in the composer,
and clearing one removes its block and saves the transmission. When the last
lock is cleared and saved, sending re-enables.

## What changed

- **Checklist, not tags.** Every lock is a row in the composer with a circle
  button (`○`). Press it to clear that lock; the row turns into a green check
  (`✓`) and the block is deleted from the HTML.
- **Locks above the template.** All four review blocks now sit above the
  message card, so the copy reads cleanly and the review list is in one place.
- **Preview shows the review notes** while locked, labeled
  "review notes · not sent". They vanish as each lock is cleared, and a cleared
  message previews exactly what will be sent.
- **Auto-save on clear.** Each cleared lock is persisted immediately. The
  banner shows *Unsaved* if the message was edited by hand and still needs a
  save.
- **Permanent disclaimer.** The sent message now ends with the fan-project
  disclaimer: *Cerberus is a non-commercial fan project, unaffiliated with
  Electronic Arts or BioWare.*

## Safety is unchanged

While any lock remains, the server refuses to sweep, queue, or send. The
composer, the relay status, and the API all report the lock count. Clearing the
locks is the only way to re-enable sending, and a `REPLACE_WITH_INVITE`
placeholder still blocks independently.

## Upgrade notes

- Fresh installs get the revised template.
- Existing configs are not overwritten automatically. To migrate, copy the
  template from `src/config/defaults.ts` into the composer, or clear the old
  locks by hand.
- Config version is `v2.2`.

## Install

```bash
git clone https://github.com/LeTrollologist/lazarus.git
cd lazarus
npm install
npm start
```

## Verification

- 66 tests pass; build and lint clean.
- Live: the checklist clears one lock and saves it, the server reports the
  remaining count, and sweep/send stay blocked until the count reaches zero.

## Notes

- A test send is a real message and starts the 60-hour cooldown. Use an allied
  or dedicated test nation.
- Fan project. *Mass Effect* and *Mass Effect 2* are properties of Electronic
  Arts and BioWare; Politics & War belongs to its respective owners.
