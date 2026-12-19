# Trip studio: shared plan

`/trip/` keeps your plan in the browser (`localStorage`) and, when the API is available,
shares it with your travel partner through a Worker + D1 database.

## How it behaves

- Every local save is pushed after ~0.8 s. The top bar shows `Shared plan · saved`,
  `Saving…`, `Offline · saved on this device` or `Saved on this device · not shared`.
- The page checks for the other person's changes every 15 s and whenever the tab regains
  focus. A change appears with a toast ("Plan updated by …"); it is held back while you are
  typing in the card editor.
- Writes carry the version they were based on. If you both edited, the server refuses the
  second write (409) and the page asks which version to keep. **Use the shared version**
  keeps yours on the Undo stack; **Keep mine** replaces the shared plan.
- Offline edits stay on the device and are shared on the next visit.
- No API (plain static hosting) or an account that is not an editor: the page works as a
  local-only planner exactly as before.

## Pieces

| File | Role |
| --- | --- |
| `lounge/trip/sync.mjs` | Browser sync (push, poll, conflict dialog) |
| `infra/trip-worker.js` | `GET/PUT /api/trip/plan`: Access JWT check, editor allow-list, compare-and-set write, last 100 versions kept in `trip_history` |
| `infra/trip.tf` | D1 database, Worker, route `<lounge host>/api/trip/*` |
| `lounge/_headers` | CSP now allows `connect-src 'self'` |
| `scripts/trip-dev-server.mjs` | Local server: static files + the real Worker on SQLite |

## Deploy

> **Note (2026-12-20):** the live `lounge-trip` Worker was deployed with Wrangler / the Workers upload API, not Terraform, so `terraform.tfstate` does not contain it. Do not `terraform apply` `trip.tf` without first importing the D1 database, Worker and route, or it will create a second database. Update the Worker by uploading `infra/trip-worker.js` and keeping the existing bindings.

1. Add your two emails to the (gitignored) `infra/terraform.tfvars`:
   `trip_editors = ["you@example.com", "partner@example.com"]`
2. `cd infra && terraform plan` then `terraform apply`.
3. Deploy the Pages site as usual (the CSP change and `sync.mjs` ship with it).

Other invited Lounge friends can open `/trip/` but get no shared plan (the API answers 403).

## Recover an old version

```sh
npx wrangler d1 execute lounge-trip --remote \
  --command "SELECT version, updated_by, updated_at FROM trip_history ORDER BY version DESC LIMIT 10"
```

## Local development and tests

```sh
npm run dev:trip     # http://127.0.0.1:8787/trip/  (add TRIP_DB=.trip.sqlite to keep data)
npm run test:unit    # model + Worker unit tests (node:test, real SQLite, real RS256 JWTs)
npm run test:trip    # Playwright against the dev server: sync, conflicts, offline, access
```

The dev server replaces Cloudflare Access with an `x-dev-user` request header
(default `owner@local.test`; editors default to `owner@local.test,partner@local.test`).
That bypass exists only in the dev script, never in the deployed Worker.

## Flight cards

Type a flight number on a Flight card and press **Look up**: airline, airports, local times and
duration are filled in for the card's date (you still press *Apply changes*). Everything can also be
typed by hand. The card spans the half-hours the flight covers; the exact local times and an airline
badge (text, not a logo) show on the card.

- The key never reaches the browser: the page calls `GET /api/trip/flight?no=SQ246&date=…` and the
  Worker calls AeroDataBox (`infra/trip-worker.js`). Editors only.
- Quota protection: results are cached 24 h in D1 (repeats are free), at most `flight_daily_cap`
  (default 5) and `flight_monthly_cap` (default 150) live lookups, and a failed cap never calls the provider.
- **Needs an AeroDataBox key.** An AviationStack key will not work (different API). Set
  `flight_api_key` (and `flight_api_gateway` = `apimarket` or `rapidapi`) in the gitignored
  `infra/terraform.tfvars`, then `terraform apply`. Without a key the Look up button explains that
  it is not set up and the card is a plain form.
- The response parser follows AeroDataBox's documented schema but has not been checked against a
  recorded live response. After the first real lookup, compare the card with the airline's site and
  save the raw JSON as a test fixture (see `scripts/fake-upstreams.mjs`).

## Stay cards

Hotel cards now carry brand, room type, guests, price per night and currency, confirmation number,
booking link (https only) and a booked tick; the card shows brand, nights and price.

Photos: **Find a photo** searches Wikipedia lead images by brand/name through the Worker and lists
only files that are on Wikimedia Commons under a free licence, with author and licence credit.
**Upload photo** shrinks your own image to ≤480 px (≈60 KB) and stores it in the plan. Pasting an
arbitrary image URL is deliberately not offered: the CSP allows only uploads and Wikimedia thumbnails.
Chain logos are mostly non-free, so brand-only searches often find nothing; upload one instead.

## Testing without spending API quota

`npm run test:unit` and `npm run test:trip` use offline fakes (`scripts/fake-upstreams.mjs`) for the
flight API and Wikipedia; nothing in either suite makes a network call to a provider. The dev server
does the same unless you opt in with `TRIP_LIVE_UPSTREAMS=1 FLIGHT_API_KEY=… npm run dev:trip`.
Wikimedia thumbnails are stubbed in the browser tests.

## Connections between cities

Every pair of neighbouring city stays gets a **dotted "unset" travel card** between them, sized by a
distance estimate (`lounge/trip/estimate.mjs`: straight-line distance, rail ≈ 230 km/h, flight ≈ 750 km/h
plus airport time; unknown cities default to 6 h). Double-click it, choose **Rail** or **Flight**, then
**Find options**; selecting one turns the card **solid ("confirmed")** and resizes it to the real
departure → arrival span (snapped outward to the half-hour). The stays keep their length; the arrival stay
and everything after it move up or down by the difference. Booked flights and other free-standing cards
do not move, so a plan that was already full can now run past the return boundary (shown with the usual
warning). Nothing is booked: prices are estimates and the card links nowhere.

- Placeholders are created in `store.commit` and on page load (`withConnections` in `model.mjs`), not inside
  the pure model functions. Ids are `conn-<fromCityId>-<toCityId>`.
- Deleting a placeholder marks the departure stay with `noLink`, so it is not recreated for that pair.
- If the cities around a confirmed card change (reorder, rename), it returns to a placeholder for the new route.
- Cards you link by hand ("Automatically adjust adjacent city stays") still use the older behaviour, where
  the connection is carved out of the two stays.
- Fields on the card: `status` (`unset`/`confirmed`), `mode` (`rail`/`flight`), `estimate`, `option`,
  `fare`, `trainNo`, plus the existing flight fields for flights.

### Suggestions (Gemini + Google Search)

`GET /api/trip/connections?from=Shanghai&to=Suzhou&date=2026-12-31&mode=rail|flight` (editors only).
The Worker asks a Gemini model with Google Search for services on that day, then **re-validates every
field** (number format, same day, arrival after departure, plausible duration, price range). Flights are
re-checked with the AeroDataBox lookup above: an unknown flight number is dropped and a matching one takes
the provider's times and is marked *verified*. Rail is never verified; the card says to check 12306.
No public API exists for 12306, so this is best-effort.

- Results are cached 24 h in D1 (`connection_cache`). Live calls are capped per day and month
  (`llm_daily_cap` 30, `llm_monthly_cap` 300) using the same counter table as flights; a failed call refunds its count.
- **Search must actually run.** A long "reply with only JSON" prompt made the model skip the search tool and answer from memory, so the prompt is phrased as a question to search for, and the Worker **refuses any answer that carries no grounding sources**. Sources are shown by site name. Checked 2026-12-20 with `gemini-3.8-flash`: Shanghai→Suzhou rail and Shanghai→Chengdu flights each took 40–46 s and returned five services with sources (two runs of the same query did not return identical trains, so treat results as a starting point and check 12306).
- **Free keys cannot use Google Search** (checked 2026-12-20 against `gemini-3.8-flash`, `gemini-4-helium`, `gemini-4-hydrogen`: every grounded call is refused with 429, plain calls work, and Gemini 4 Carbon is paid-only). Turn on billing for the Gemini project to get 5,000 free grounded searches a month, then $14 per 1,000. Until then the picker shows the explanation and you enter services by hand.
- Set `llm_api_key` (Google AI Studio key, https://aistudio.google.com/apikey) in the gitignored
  `infra/terraform.tfvars`, then `terraform apply`. `llm_model` defaults to `gemini-3.8-flash`, **which has not
  been checked against a live call**: check Google's models page if the first lookup fails. Without a key the
  picker says suggestions are not set up and you can still **Enter by hand**.
- The key is sent only to Google in a request header and never appears in responses or errors.
- Local development uses offline fakes (`scripts/fake-upstreams.mjs`), including one invented flight number
  that verification must drop. Set `TRIP_LIVE_UPSTREAMS=1 LLM_API_KEY=… FLIGHT_API_KEY=…` to try the real services.

### City hero photos

`GET /api/trip/city-photo?city=Yangshuo&country=China`. The page uses, in order: a curated asset in `lounge/trip/assets`
(11 cities), the city's Wikipedia lead image (catalogue cities, straight from the browser), then this route.
The Worker tries the city's Wikipedia lead image first; if that file is not a large free-licensed landscape photo it asks
Gemini (with search) which Wikimedia Commons files show the city, and returns the first one that **Commons itself
confirms** exists, is freely licensed, at least 1000 px wide and landscape. A made-up file name just fails that check.
Results (and misses) are cached in D1 (30 days / 1 day); model calls share the connection caps. Any free-form city name
now gets a photo slot; the details dialog shows the licence and a link to the Commons page.
