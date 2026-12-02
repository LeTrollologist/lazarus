# BRAND — Lazarus

The identity is the **Cerberus** alliance brand from *Mass Effect 2*, applied to
a piece of alliance infrastructure. It is deliberately not a generic "hacker
terminal" theme: it uses the Network's actual palette, mark, voice, and motto.

## The name

**Lazarus** — from the **Lazarus Project**, the ME2 programme that rebuilt a
wreck into something that could fight again.

The match is functional, not decorative:

| Lazarus Project | The relay |
| --- | --- |
| Rebuilds a wreck | Rebuilds a young alliance's roster |
| Finds the one operative worth the cost | Finds the few new nations worth a file |
| The Network funds the impossible | The alliance runs the recruitment pipeline |

It is also already part of the alliance's own language: the **Lazarus Phase** and
**Lazarus Day** appear in the ME2 founder's brief and the Network calendar.

### Why not the other in-lore names

- **Cerberus Network** — the alliance's own public identity. Naming the tool the
  same thing makes the dashboard read like the alliance, not its relay.
- **Omega-4 Relay** — a high-risk war plan, not a recruitment pipeline.
- **The Dossier** — the application record, not the system that produces it.
- **The Collector Files** — intelligence tracking, a different product.

Any of them can be swapped in one place: `src/brand.ts`, the `<title>` and
wordmark in `public/index.html`, and the icons in `docs/`.

## Palette

| Token | Hex | Use |
| --- | --- | --- |
| **Normandy Black** | `#05070A` | Page field, authority |
| **Black 2** | `#080B10` | Inputs, deep panels |
| **Panel** | `#0B0E13` | Card surfaces |
| **Armor White** | `#F2F4F7` | Type, values, the mark |
| **Cerberus Orange** | `#FF6B1A` | Accents, state, alerts, primary actions |
| **Cerberus Orange 2** | `#FF8A47` | Hover |
| **Orange Dim** | `#A93F0C` | Quota fill, depth |
| **Gunmetal** | `#2A2F36` | Borders, secondary fields |
| **Signal Gray** | `#828891` | Labels, metadata |
| **Gray 2** | `#5A6068` | Secondary text |
| **Good** | `#8FE3B0` | "Delivered" only |
| **Bad** | `#FF5A3C` | Hard failure only |

Rules:

- **Black field, white work, orange signal.** Orange is a scarce resource; if
  everything is orange, nothing is.
- Green and red appear only as status semantics (delivered / failed), never as
  decoration.
- No gradients except the low-opacity orange glow behind the mark and the quota
  bar.

## Typography

| Role | Stack |
| --- | --- |
| Display | `Bahnschrift`, `DIN Alternate`, `Segoe UI Semibold`, `Segoe UI`, system |
| Body | `Segoe UI`, `system-ui`, `-apple-system` |
| Data | `Cascadia Mono`, `Cascadia Code`, `Consolas`, `Courier New` |

- Titles and labels are **uppercase** with wide tracking (`0.16–0.26em`).
- Display weights are 500–600, never 800+.
- No script fonts, no fantasy serifs, no webfont downloads.
- Numeric data uses tabular figures.

## The mark

The **Cerberus Network** mark: the black monogram on an ivory disc with a thin
orange ring. It is used:

- as the topbar mark (`public/brand/emblem-128.png`),
- as the favicon (`public/brand/favicon.png`),
- on the banner and activation panel.

| File | Size | Source |
| --- | --- | --- |
| `public/brand/emblem-512.png` | 69 KiB | `assets/brand/emblem-source.png` |
| `public/brand/emblem-128.png` | 13 KiB | derived |
| `public/brand/favicon.png` | 5 KiB | derived, 64 px |
| `public/brand/banner.png` | 79 KiB | generated |
| `public/brand/flag.jpg` | 58 KiB | `assets/brand/flag-source.png` |
| `docs/lazarus-banner.png` | 79 KiB | generated |

Regenerate with:

```bash
python scripts/make_brand_assets.py
```

The generator needs Pillow and the Windows display fonts used by the alliance's
existing art.

## Geometry and texture

- Corners are **square or 2 px**; no pill-shaped cards.
- Panels carry a **2 px orange rule** at the top-left corner, like a classified
  header.
- Backgrounds use a faint **48 px grid** and a low-opacity noise layer.
- The banner uses **corner brackets** from the flag, not a decorative frame.
- Motion is restrained: a 2.4 s status pulse, 120–180 ms transitions. No glitch
  effects, no scan lines, no lens flares.

## Voice

Clinical, brief, confident. The dashboard is a console, not a marketing page.

- Labels are operational: **Relay state**, **API quota**, **Send queue**,
  **Recent transmissions**, **Campaign reads**.
- Copy states what happened: "Sweep complete: 4 new, 3 queued, 1 in cooldown."
- The lore appears in the frame, not in the data: the motto, the SR-2 / Omega-4
  signature, "open a file", "transmission", "the brief".
- No cartoon villainy, no "Humanity First", no edgy copy. The alliance brief is
  explicit that the aesthetic stays and the hate does not.

## Do not

- Use the official *Mass Effect* logo, the Cerberus logo from the games, or any
  EA/BioWare artwork as the product mark. The mark here is the alliance's own
  derivative.
- Add red-and-black "villain" styling, lens flares, or glitch fonts.
- Ship a dashboard that is a generic dark admin theme with an orange accent.
  The grid, brackets, tracked caps, and rule work are the identity.
