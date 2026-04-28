# pokemap

Push every Pokémon "Poké Lid" manhole cover from [local.pokemon.jp](https://local.pokemon.jp/en/manhole/) into a Google Maps Saved List named **`pokemon manhole covers`**.

## How it works

| Stage | What it does |
|---|---|
| `npm run scrape` | Hits `local.pokemon.jp/en/manhole/search/?keyword=<a..z>`, dedupes by `manhole_no`, writes `data/manholes.json` (470 entries). |
| `npm run kml` | Generates `data/pokemon-manhole-covers.kml` — a fallback you can drag into [mymaps.google.com](https://mymaps.google.com/) if the Puppeteer flow ever breaks. |
| `npm run push` | Launches Puppeteer (its own bundled Chromium, dedicated profile under `.puppeteer-profile/`), pins each entry into the saved list. |
| `npm run verify` | For each entry in `progress.done`, opens the place in Maps and reads the dropdown row's `aria-checked`. If the row is unchecked, rolls the entry back from `done` so the next `push --resume` will retry it. |

Google has no public API for personal Saved Lists, so the push step is browser automation. Throttled at 10–30 s/save, with a 60–120 s break every 25 saves; full run takes 3–5 hours.

## First-time setup

```bash
npm install        # also downloads Puppeteer's Chromium (~150 MB)
npm run scrape     # ~10 seconds; populates data/manholes.json
npm run kml        # generates the fallback KML
```

## Running the push

**Dry run first** — only 3 entries, so you can verify the flow works against your account:

```bash
npm run push -- --limit 3
```

A Chromium window opens. If you're not logged into Google, sign in there; the script polls every 5 s until login is detected. The session persists in `.puppeteer-profile/` so subsequent runs reuse it.

After 3 successful saves, open Google Maps on your phone → **You → Saved → Lists → pokemon manhole covers** and confirm the 3 entries appeared.

**Full run** with resume:

```bash
npm run push -- --resume
```

Resumes from `data/progress.json`. Safe to Ctrl-C at any time — re-running with `--resume` skips already-saved entries. Failed entries land in `progress.json` with a reason; investigate manually after the run.

### CLI flags

| Flag | Default | Effect |
|---|---|---|
| `--limit N` | unlimited | Process only the first N entries (after `--resume` filtering). |
| `--resume` | off | Skip entries already in `progress.done`. |
| `--list-name "..."` | `pokemon manhole covers` | Override the saved-list name. |
| `--with-notes` | off | Best-effort: add a note with Pokémon names + detail URL. More clicks → more bot-like; off by default. |

## Reconciling local state vs. Maps

`progress.done` is the script's local idea of "saved". If it diverges from the truth (e.g. a save click went to the wrong element, or a frame-detach mid-save left the state inconsistent), use:

```bash
npm run verify
```

It opens each "done" place in Maps, reads the actual `aria-checked` on the `pokemon manhole covers` row, and **rolls back** any entries that aren't really saved. Then run `npm run push -- --resume` to re-attempt the rolled-back ones.

Flags:

| Flag | Effect |
|---|---|
| `--limit N` | Verify only the first N done entries. |
| `--no-rollback` | Report-only; don't modify `progress.json`. |
| `--list-name "..."` | Override the list name (default `pokemon manhole covers`). |

## Risks

- **Google may show a captcha or "unusual traffic" interstitial.** The script detects this, logs it, and pauses 5 minutes; solve it manually in the browser window, and the next iteration continues.
- **DOM selectors break when Google updates the Maps UI.** All the fragile DOM logic lives in `src/gmaps-flow.ts`. Patch there.
- **ToS:** automating logged-in Google sessions is technically against Google's Terms of Service. Personal use of one account is low risk, but real.

## Files generated (gitignored)

- `data/manholes.json` — scraped data (470 entries).
- `data/pokemon-manhole-covers.kml` — KML fallback.
- `data/progress.json` — `{ done: [...], failed: [...] }` for resume.
- `.puppeteer-profile/` — persistent Chromium profile (Google session lives here).

## Typecheck

```bash
npm run typecheck
```
