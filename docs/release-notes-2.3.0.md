# LAZARUS 2.3.0

**A privacy casing for telemetry.**

Bar 3 handed every recipient's browser to `t.bsnk.dev`. Lazarus already keeps
telemetry local, but local still means *your* server accepts the request and
therefore sees the source address. 2.3.0 adds an optional casing: Caddy
terminates the public connection, keeps no access log, strips the forwarding
headers, and exposes only `/t/*`. Lazarus sees the proxy, not the recipient.

## What ships

- **`docker-compose.privacy.yml`** — Lazarus plus Caddy.
  - Caddy handles TLS and serves **only `/t/p/*` and `/t/l/*`**; everything else
    returns 404.
  - No access log, and `X-Forwarded-For`, `X-Real-IP`, and `Forwarded` are
    stripped before proxying.
  - Lazarus publishes on `127.0.0.1:8055` only; the dashboard never reaches the
    internet.
- **`Caddyfile.privacy`** — the proxy config, readable and editable.
- **`behindProxy` config flag** plus `PUBLIC_BASE_URL` / `BEHIND_PROXY`
  environment overrides, so the compose file configures the relay without
  touching `config.json`.
- **A hard telemetry gate.** A pixel is embedded and links are rewritten only
  when all three are true:
  1. `analyticsEnabled`
  2. a reachable public base URL
  3. `behindProxy`

  Otherwise the message goes out untouched, and the dashboard explains why.

## Run it

```bash
RELAY_DOMAIN=relay.example.com docker compose -f docker-compose.privacy.yml up -d --build
```

Point the domain's A/AAAA record at the host and allow ports 80 and 443.
Dashboard: <http://127.0.0.1:8055>. Public surface:
`https://relay.example.com/t/...`.

On Windows PowerShell:

```powershell
$env:RELAY_DOMAIN = "relay.example.com"
docker compose -f docker-compose.privacy.yml up -d --build
```

## The honest boundary

Caddy still sees the recipient's IP in memory while it handles the request. The
casing means:

- Lazarus does not see it (it sees the proxy);
- Caddy does not write it to an access log;
- the dashboard/API are not exposed to the internet at all.

Only a request that is never made hides the IP from every party. If you want
that, keep telemetry off — Lazarus then embeds no pixel and rewrites no links,
which remains the default.

## Upgrade notes

- Config version is `v2.3`.
- Existing configs are not rewritten. Set **Settings → Telemetry → Relay sits
  behind a logging-free proxy** if you want tracking, or run the privacy compose
  which supplies it via the environment.
- Enabling analytics without the proxy declaration now disables tracking with a
  warning instead of quietly exposing the relay.

## Verification

- 69 tests pass; build and lint clean.
- Live gate check: with `PUBLIC_BASE_URL` and `BEHIND_PROXY=true`, telemetry is
  active; without the proxy declaration it is suppressed and the warning names
  the missing piece.
- Docker/Caddy config is included but was not buildable in this environment
  (Docker is not installed on the build host).

## Notes

- Caddy's *runtime* logs still go to the container's stderr; it is the per-request
  access log that is absent.
- Fan project. *Mass Effect* and *Mass Effect 2* are properties of Electronic
  Arts and BioWare; Politics & War belongs to its respective owners.
