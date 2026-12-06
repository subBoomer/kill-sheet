# Kill sheet, KS-2

A form that takes one business, works out **one** platform idea from a fixed rule table, finds the single input that would change that answer, and tests the result against five structural conditions — with the source of every line on the card.

Built for a 45-minute classroom session, not as a product. It runs entirely in the browser, with no server, no build step and no account.

## Run it

Open `index.html`. That is the whole thing: no build, no package manager, no server.

- `index.html#DEMO01` opens a completed sheet, so you can see the result without filling the form.
- `index.html#selftest` runs the rules engine's own checks (16 assertions) in the page.

State lives in `localStorage` and the URL hash, so a refresh keeps your answers and the app works with the network off.

## What it does not do

- **It never calls an AI model.** The judgement is fixed logic, so two people with the same answers get the same verdict.
- **It does not score or rank.** The output is a hypothesis with its assumptions listed, plus the one question to answer next.
- **It does not test whether anyone will pay.** It tests structure, on your evidence, and says so on the card.
- A test cannot pass without a sentence of evidence and a source, and twenty characters is the floor.

## Files

| File | What it is |
|---|---|
| `index.html` | The eight sections, one visible at a time |
| `app.js` | Rules engine, state machine, storage, sync, prompt handoff |
| `style.css` | The interface, with the two typefaces embedded |
| `room.html` | The facilitator's board: every session, the gate it is stuck at, the room's tally |
| `supabase/functions/mcp/index.ts` | The MCP endpoint student agents call. Tool calls go through the same gate functions |
| `.nojekyll` | So GitHub Pages serves the files exactly as written |

## Connecting a student's agent

The **Agent** button in the page header opens a panel with everything needed:

- the session code
- the MCP URL
- the public key, sent as the `apikey` header
- **the agent key** — per session, and the only thing that lets an agent write
- a setup block, copied with one button:

```
claude mcp add --transport http kill-sheet \
  https://spavtamdpbtailwctluh.supabase.co/functions/v1/mcp \
  --header "apikey: sb_publishable_…"
```

Then the student tells their assistant the session code and agent key, and the assistant calls `session_state` first. Every write it attempts is checked by the same database functions the app uses.

The agent key can propose. It cannot confirm, choose or attach evidence — those calls do not exist as tools, and the SQL refuses them anyway.

Clients that do not speak HTTP MCP natively (Claude Desktop, Cursor) need a bridge such as `mcp-remote`:

```
npx -y mcp-remote <MCP URL> --header "apikey: sb_publishable_…"
```

## Routes

- `/` — the sheet
- `/#DEMO01` — a finished example, no typing
- `/#selftest` — the rules engine's own 16 checks, in the page
- `/room.html` — the facilitator board; asks for the facilitator key once, then shows who is stuck
- `https://spavtamdpbtailwctluh.supabase.co/functions/v1/mcp` — MCP, eight tools including `read_rules`, no tool that can confirm or attach evidence

The `sessions` table is not readable with the publishable key. The app reads through `get_session(code)`, the room through `room_snapshot(key)`, both security-definer functions.

The fonts (Archivo, IBM Plex Mono) are embedded as data URIs. `file://` blocks cross-origin font requests, so a normal `@font-face` would break opening the file by double-click.

## Status

The interface, the rules engine and the database are built and tested. Sessions sync to Supabase when the network is available: answers are written locally first, mirrored through the gate functions, and the sheet falls back to local mode after two failures. The second device on a session is read-only by design — the person's key never leaves their browser, so it cannot be copied to another device.

Tested: 16 rule assertions in `#selftest`, 29 interface checks, 16 database-gate checks, and two devices on one session with the agent key refused.

Licence: none granted. Source is public because GitHub Pages requires a public repository on a free account.
