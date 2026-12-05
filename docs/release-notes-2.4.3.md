# LAZARUS 2.4.3

**Nation links in Discord embeds.**

Every nation shown by the bot now links to its Politics & War page:

```text
https://politicsandwar.com/nation/id=<nation_id>
```

- **Single transmission** — the nation name in the Nation field is a link.
- **Batch summary** — the Nations field hyperlinks each nation, up to eight,
  with a `+N more` suffix.
- **Failures** — each failed nation is linked next to its reason.
- Markdown characters in nation names (`[`, `]`, `_`, `*`, `|`, `>`, backticks)
  are escaped so a name cannot break the link.

## Verification

- 86 tests pass; build and lint clean.
- New tests cover the URL, link markup, markdown escaping, batch links, and
  failure links.

## Upgrade

```powershell
git pull
npm install
npm start
```

Restart reconnects the bot; command registration is unchanged.
