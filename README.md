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
| `app.js` | Rules engine, state machine, storage, sync |
| `style.css` | The interface, with the two typefaces embedded |
| `.nojekyll` | So GitHub Pages serves the files exactly as written |

The fonts (Archivo, IBM Plex Mono) are embedded as data URIs. `file://` blocks cross-origin font requests, so a normal `@font-face` would break opening the file by double-click.

## Status

The interface, the rules engine and the database are built and tested. Sessions sync to Supabase when the network is available: answers are written locally first, mirrored through the gate functions, and the sheet falls back to local mode after two failures. The second device on a session is read-only by design — the person's key never leaves their browser, so it cannot be copied to another device.

Tested: 16 rule assertions in `#selftest`, 29 interface checks, 16 database-gate checks, and two devices on one session with the agent key refused.

Licence: none granted. Source is public because GitHub Pages requires a public repository on a free account.
