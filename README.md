<div align="center">

<!-- Custom Bar 3 SVG Banner -->
<svg width="100%" height="140" viewBox="0 0 800 140" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#0f172a"/>
      <stop offset="50%" stop-color="#1e293b"/>
      <stop offset="100%" stop-color="#0f172a"/>
    </linearGradient>
    <linearGradient id="goldGrad" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#f59e0b"/>
      <stop offset="100%" stop-color="#fbbf24"/>
    </linearGradient>
  </defs>
  <rect width="800" height="140" rx="12" fill="url(#bgGrad)" stroke="#334155" stroke-width="1.5"/>
  <rect x="24" y="24" width="6" height="92" rx="3" fill="url(#goldGrad)"/>
  <text x="50" y="68" font-family="system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" font-size="38" font-weight="800" fill="#f8fafc" letter-spacing="1">BAR 3</text>
  <text x="50" y="98" font-family="system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" font-size="16" font-weight="400" fill="#94a3b8">Automated Alliance Recruitment Server for Politics &amp; War</text>
  <circle cx="730" cy="70" r="28" fill="none" stroke="url(#goldGrad)" stroke-width="2.5" opacity="0.85"/>
  <path d="M718 70 L726 78 L744 60" fill="none" stroke="#fbbf24" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
</svg>

<br/>

<!-- Badges / Buttons -->
[![TypeScript](https://img.shields.io/badge/TypeScript-4.1+-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Node.js](https://img.shields.io/badge/Node.js-12+-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![P&W API v3](https://img.shields.io/badge/P%26W_API-v3_GraphQL-F59E0B?style=for-the-badge&logo=graphql&logoColor=white)](https://api.politicsandwar.com/graphql-playground)
[![License: MIT](https://img.shields.io/badge/License-MIT-64748B?style=for-the-badge)](LICENSE)

[![GitHub Repo](https://img.shields.io/badge/GitHub-bar3--server-181717?style=flat-square&logo=github)](https://github.com/LeTrollologist/bar3-server)
[![Website](https://img.shields.io/badge/Docs-bar3.bsnk.dev-0F172A?style=flat-square&logo=googlechrome&logoColor=white)](https://bar3.bsnk.dev)

</div>

---

## Overview

**Bar 3** is an automated recruitment server for the browser-based geopolitics game **Politics and War**. It monitors newly founded, unaligned nations via the Politics and War v3 GraphQL API and sends customized recruitment messages on your alliance's behalf.

## Game & API Rule Compliance

Bar 3 is configured to stay compliant with Politics and War's API and in-game automated recruitment rules:

- **API v3 GraphQL:** Queries `https://api.politicsandwar.com/graphql` for newly created nations (score $\le 50$, not in vacation mode).
- **Unaligned Nations Only:** Strictly filters and verifies `alliance_id === 0` before queuing or sending any automated recruitment message.
- **60-Hour Per-Player Cooldown:** Persists sent nation IDs and timestamps in a local NeDB datastore (`recruitment_history.db`) so the same nation is never messaged more than once every 60 hours, even across server restarts.
- **Rate-Limit Protection:** Enforces a 1.5-second delay between queued `send-message` API calls.

## Running from Source

Requires **Node.js** and **npm**.

```bash
npm install
npm run build
npm run start
```

## CLI Flags

| Flag | Description | Default |
| :--- | :--- | :--- |
| `--help` | View generated flag help | — |
| `--debug` | Enable verbose debugging logs | `false` |
| `--headless` | Run without automatically opening the browser | `false` |
| `--port [port]` | Run the server on a custom port | `8055` |
| `--workingdir [path]` | Change the directory where Bar 3 stores config and database files | Current directory |

## License

Licensed under the [MIT License](LICENSE).
