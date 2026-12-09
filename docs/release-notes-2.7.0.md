# LAZARUS 2.7.0

**Cerberus Treasury.**

A native **Taxes** view that reads the alliance's incoming bank records from the
official Politics & War v3 API. It is functionally in the spirit of Tax Stat —
totals, filters, chart, member breakdown, record table — but it uses our own
theme, our own code, and the official API instead of copying a private Firebase
backend.

## What it shows

- **Cash and resources**: money, food, coal, oil, uranium, lead, iron, bauxite,
  gasoline, munitions, steel, aluminum.
- **Ranges**: today, last 7 days, last 30 days.
- **Kinds**: all records, taxes, deposits, other.
- **Daily chart**: cash flow or resource lines, filtered by selected members.
- **Members**: cash and record counts, with checkboxes that feed the chart.
- **Records**: date, linked member, kind, cash, resource summary, note.

Classification is transparent:

- non-zero `tax_id` → tax;
- note contains “tax” → tax;
- note contains “deposit” → deposit;
- everything else → other (`#ignore` is other).

## Data and limits

- Source: `bankrecs(rid: [allianceId], after: 30 days ago)`.
- Incoming records only (`receiver_id` = the alliance).
- Cached in `tax-cache.json` for **10 minutes**; **Refresh from API** bypasses it.
- Stale cache is returned and marked if the API is unavailable.
- Requires a configured alliance id and API key. Each uncached load uses API
  quota.
- Read-only: the panel never moves resources or edits tax brackets.

## API

```text
GET /api/taxes?range=24h|7d|30d&kind=all|tax|deposit|other&refresh=1
```

Returns the alliance, range, summary, `byMember`, `byDay`, and records.

## Verification

- 98 tests pass; build and lint clean.
- Live query against Cerberus returned 21 records / 5 members in the 30-day
  window and rendered the panel.
- Cache, filters, chart selection, and stale fallback are wired.

## Upgrade

```powershell
git pull
npm install
npm start
```

No config migration is needed. Make sure the alliance id and API key are set;
both are already required by the relay.
