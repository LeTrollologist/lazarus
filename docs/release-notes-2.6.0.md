# LAZARUS 2.6.0

**Three recruitment templates, one message per nation.**

Multi-template sending is now available behind a setting. Each new nation gets
exactly one of three templates, rotated evenly or by weight. The 60-hour ledger
still guarantees a nation is never messaged twice.

## The flow

```text
NN1 → RM1
NN2 → RM2
NN3 → RM3
NN4 → RM1
```

- **Off by default.** Enable it under **Settings → Templates**.
- The composer then shows a `Single / Multi` switch above the preview and tabs
  for RM1, RM2, and RM3. Each tab has its own subject, HTML, weight, preview, and
  lock checklist.
- **Even mode** uses a cursor persisted in `state.json`, so restarts do not reset
  the distribution.
- **Weighted mode** picks by each slot's weight (1–100), set beside the tabs.
- **All three must be ready.** A `<lock>`, empty body, or
  `REPLACE_WITH_INVITE` in any slot blocks sweeps, queued sends, and test sends.
  Nothing is silently skipped or double-served.

## Queue persistence

The queue is now written to `queue.json` on every change:

- queued nations and their wait/retry state,
- the template assigned to each nation.

A restart restores the queue instead of losing it. `queue.json` is gitignored
and lives beside `config.json`.

## Per-template analytics

When telemetry is active:

- each slot gets its own tracking pixel,
- links are recorded per slot,
- sends are counted per slot.

The Telemetry view adds a **By template** table with sent, opens, clicks, and
open rate. Campaign totals include all template pixels.

## Discord

- Transmission and batch embeds show **Template**; batches also list counts per
  slot.
- `/templates` shows the three slots, weights, subjects, and readiness.
- `/editor template:<rm1|rm2|rm3>` edits a slot; `/test ... template:<...>` sends
  through a chosen slot.
- `/settings` gains a second button row: **Multi on/off**, **Mode: even/weighted**,
  and **Edit RM1/RM2/RM3**.

## Upgrade

```powershell
git pull
npm install
npm start
```

The first load seeds RM1–RM3 from the current single template. They inherit its
locks, so multi-template sending stays blocked until each slot is reviewed and
unlocked. Config version is `v2.6`.

## Verification

- 96 tests pass; build and lint clean.
- New tests cover even/weighted rotation, readiness detection, template
  normalization, and queue restore/persist.
- Live queue restore and Discord command registration are exercised at startup.

## Notes

- Weighted mode is random per enqueue; even mode is strictly round-robin.
- If you disable multi-template, queued nations keep their assigned ids but send
  through the single template.
- The queue is in-memory during a run and flushed to `queue.json`; a hard kill
  loses at most the last few milliseconds of a write, not the assignments.
