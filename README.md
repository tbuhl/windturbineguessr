# Turbine Guessr

A multi-country GeoGuessr-style game for a wind-industry Christmas lunch. The static frontend runs without a build step; the Python server shares game sessions and scores across devices. No runtime npm dependencies.

## Current international source

International rounds now use the user-selected **TurbineMap / ventodyne** feed, filtered to operating records with explicit OEM, numeric rated kW and rotor diameter. The original Danish register is preserved. There are **7,294 international candidates in 50 countries**, plus 3,967 Danish records (**11,261 total**). Choose World or Outside Denmark to use them; Denmark remains the default.

Missing fields, unknown OEMs, ambiguous units, selected model/diameter conflicts, and incomplete records at the reported Belgian scene are excluded. The old 4,511-record import stays quarantined. These new records are **source-documented, not independently field-certified**. Host approval includes a map marking the exact scored target and camera. Completed rounds are retained in Round history with source IDs and panorama references.

See [TurbineMap filtering, provenance and ODbL attribution](sources/VENTODYNE.md) and the [prior-source audit](sources/audit/README.md). The game exposes the attribution and a downloadable ODbL filtered database through Data & credits.

## Run locally

From the repository root:

```powershell
python scripts/serve.py
```

Open **http://localhost:5173**. `npm run dev` is equivalent. Internet is needed for map tiles, fonts and Google Street View. API keys are never bundled in the source.

## Play across separate devices

Stop the old server with **Ctrl+C**, then run:

```powershell
python scripts/serve.py --lan --prompt-key
```

Enter the Google Maps browser API key at the hidden prompt. The server holds it in memory and supplies it to participants; they do not need to enter their own key. Alternatively, start with `--lan`, then connect the key once in Host setup. `GOOGLE_MAPS_API_KEY` is also supported as an environment variable.

1. The terminal prints one or more **Participants** URLs, such as `http://192.168.1.20:5173`. All devices, including the host, should open the same Participants URL while connected to the same network. `localhost` on another device points to that device, not the host. If Windows asks, allow the Python server on your private network. Guest Wi-Fi with client isolation may prevent devices from reaching the host.
2. In Google Cloud, enable **Maps JavaScript API** and billing. Restrict the browser API key to the actual game URL, including the LAN address, and to Maps JavaScript API. Follow [Google's setup guide](https://developers.google.com/maps/documentation/javascript/get-api-key). Street View panoramas may incur Google charges.
3. In **Host setup**, choose the per-round limit (default **3 minutes**, range 30 seconds to 30 minutes) and optionally select an **OEM mode**, such as Vestas only. Select **World**, **Denmark**, or **Outside Denmark**, then choose **New game**. Five nearby outdoor Street View scenes are selected automatically, then the host reviews them one at a time. Choose **Approve & next** for a clear view, or **Replace location** for a blocked or ambiguous one. Pan/zoom to set the starting view. The game is only published after all five are approved; cancelling publishes nothing. No manual candidate search is required. A fresh random route is generated each time. If the displayed code already belongs to a room, New game creates a new code; it never changes that existing room. Only Join game reopens an existing room.
4. After the host finishes the five-location approval, participants enter that game code and their team name, then choose **Join game**. The game connects Street View automatically using the host's server connection and displays the same scenes. The host can also use **Copy join link**; on browsers without clipboard access the link is displayed for manual copying.
5. Each team places pins, answers questions and advances independently. Its countdown starts when the scene has loaded. The guess map floats over the panorama as a small map, so dragging or zooming the view leaves the scene clear; hover or tap it to open the full map and answer boxes. Its **−**, **+** and pin buttons set the open size or keep it open. The pin and each answer box are outlined in red until filled, and the first press of **Lock in your guess** with blanks only lists what is missing; pressing again submits anyway. A sticky countdown stays on top of the panorama. A prominent warning and seconds countdown appear with **20 seconds left**. Data-quality notes live in **Data & credits**; session details and **Copy join link** live in **Host setup**. At zero, the current pin and answers are submitted automatically; blank answers earn zero. Timers use elapsed wall time, including time in a background tab.
6. **The lunch leaderboard** refreshes every two seconds and shows all joined teams, their submitted totals and round progress. In **Host setup**, choose **Open live scoreboard** for a separate presentation tab with a full-screen button. You can also open `scoreboard.html?game=YOUR-CODE` on any device using the same server URL. Scores update after each submitted round. Practice scores remain browser-local. Export scores before stopping the server.

The server shares immutable round lists, time/OEM settings and live score totals; it does not synchronize every team to the host's current round. Rooms, scores and the browser API key are held in memory and are cleared when the server restarts. There are no online accounts or anti-cheat measures. Static hosting without the Python server supports same-browser play and local scores, but cannot share rooms across separate devices. The previously published private Site is a static copy; use the LAN server for multiplayer.

## Host visibility approval and optional scene packs

Automatic Street View coverage does **not** prove the target turbine is visible or unambiguous. **New game therefore requires a quick host check of every location**, including scenes from a saved pack. A replacement is previewed before it can be approved. The final approval opens the game to participants with the chosen camera framing. Review uses its own panorama and cannot change a game already running.

You can also prepare a reusable pack ahead of time in **Host setup**:

1. Connect Google Maps, then choose **Find a candidate**, optionally entering an 18-digit GSRN.
2. Inspect the dedicated preview inside Host setup. Pan and zoom to frame the correct turbine, then save it only if clearly identifiable. This preview never changes the player's panorama, guesses, scores or active round.
3. Saved scenes are used only when **Use saved scene pack for new games** is explicitly enabled (off by default). If fewer than five are prepared, automatic locations fill the remaining rounds. All five go through the new-game approval preview. Editing, importing or clearing a pack never replaces scenes in a game already running.
4. Export the pack as a backup. It contains only panorama references, camera settings and panorama coordinates, not imagery or keys. On reloading an old panorama, the game can recover a missing panorama ID from its recorded position. Recheck scenes before the event: imagery and coverage can change.

Player Street View allows pan/zoom, with travel links, click-to-go, address and road labels disabled. A guard keeps the panorama fixed. Google's attribution remains visible. Loading failures show an explicit error and let that team skip the unavailable round for zero points, without affecting others.

**Practice** needs no Google key. Its landscapes are illustrations, not actual imagery of the selected turbine or place. This is a way to test the controls and scoring, not a solvable geography/turbine-identification challenge. Practice and Street View scores are labelled separately.

## Fresh routes and country pools

New game generates a random route independently of the game code. Participants always receive the saved, host-approved route for their code. The app remembers the last 150 played locations and 150 rejected candidates on the host browser, preferring other turbines, other project sites and regions at least 5 km away. Older regions are fallback candidates if fresh ones are exhausted. Country-balanced selection prevents the largest catalogue dominating World games. Countries with no nearby Street View coverage can be skipped during the search.

OEM mode filters new routes, replacement locations, practice and saved scene packs to the selected brand (including legal-name spelling variants). It combines with the location pool; at least five candidates with usable Street View are required. The host's settings are frozen into the room and inherited by participants.

Saved scene packs are opt-in; enabling a small pack deliberately limits variety. Within a generated route, turbines from the same named US project or within 5 km of one another are skipped. Practice also draws a fresh route. Clearing browser storage clears the local recent-location history.

## Scores

Each round gives up to **10,000 points**, split evenly:

- **Location (5,000):** full score within 100 metres. Beyond that, Denmark uses `round(5000 * exp(-distanceKm / 75))`. World and Outside Denmark use `round(5000 * exp(-distanceKm / 3000))`, so a 2,000 km miss earns about 2,567 points, a 5,000 km miss 944, and a 12,000 km miss 92. The scale follows the room's location pool, even if a World round happens to be in Denmark.
- **OEM (2,000):** exact names, legal suffix variants and recognized aliases earn full points. Siemens vs Siemens Gamesa and Gamesa vs Siemens Gamesa earn 1,800; a single typo (including adjacent transposition) in a name of at least five letters also earns 1,800. Other historical manufacturers remain distinct; arbitrary substring matches do not count. Original source OEMs remain unchanged in reveals.
- **Rated power (1,500):** exact earns full points. Proportional credit uses `round(1500 * max(0, 1 - abs(log(guess / actual)) / log(4)))`: 4,500 kW versus 3,000 kW earns **1,061 points**; double or half earns 750; four times or one quarter (or further away) earns zero. Equal proportional over- and underestimates receive equal credit. Use **kW**, not MW.
- **Rotor diameter (1,500):** exact earns full points; partial credit decreases linearly to zero at 50% relative error. Use **metres**, taken directly from the register, with no blade-length/radius approximation.
- Model is not asked or scored. Blank answers earn zero. You can intentionally submit without a pin or knowledge answers by pressing the submit button a second time.

## Shanghai Electric availability

The downloaded TurbineMap snapshot from **29 October 2026** contains **101 Shanghai Electric records**, all with rated power but **none with an explicit rotor diameter**. There are therefore **zero playable Shanghai Electric turbines** under the complete-data admission rule. Model names are not used to invent missing diameter answers.

## Turbine data and international expansion

Source: the user-provided `Vindmølledata til 2025-01.xlsx`, sheet `Ark1`, header row 11. Original workbook is untouched and kept outside this app. The importer reads XLSX XML using Python's standard library.

```powershell
python scripts/import_turbines.py
# Or supply a path explicitly:
python scripts/import_turbines.py "../Vindmølledata til 2025-01.xlsx"
```

The current import has **3,967 turbines**: onshore, not marked decommissioned in the January 2025 snapshot, at least 100 kW, with known OEM/model, plausible rotor diameter and coordinates. This does not establish operational status today. Exclusions and source notes are recorded in the generated data. ETRS89/UTM zone 32N (EPSG:25832) coordinates are converted to latitude/longitude using GRS80 inverse Transverse Mercator. GSRNs remain strings to preserve all 18 digits. Each record retains its spreadsheet row for audit. OEM spelling is minimally normalized; records are not enriched with speculative specs.

`dist/data/turbines.json` contains the Danish records. `dist/data/international.json` retains the quarantined earlier 4,511-source import for audit: 4,328 US, 101 Belgian, 76 Dutch and 6 German points, These records are not part of the playable pool. The current international pool is `dist/data/ventodyne.json`, described above. US records require full attribute/location confidence and known OEM, rated power and rotor diameter. RIVM records require explicitly named manufacturers and complete numeric answers. Belgian and German entries cover border areas only. See [international provenance and import instructions](sources/README.md). Post-round reveals preserve the source record and upstream source. Complete attributes do not establish independent field accuracy. Additional countries can use the same record structure with globally unique IDs, WGS84 latitude/longitude, canonical OEM, power in kW and rotor diameter in metres. Country labels and map defaults support both Denmark and international play; scoring uses the room's Denmark or world distance scale.

This is a friendly-party client-side game: its answer data is downloadable and it is not designed to resist developer-tools cheating. A competitive online version would move answer selection and scoring to a server.

## Verify

```powershell
npm test
python -m unittest discover -s tests -p "test_*.py"
node --check dist/app.js
```

Tests cover world/Denmark distance curves, OEM aliases and near matches, filtered routes, live standings, missing values, direct rotor-diameter scoring, geographic calculations, reproducible routes, pack validation, approval enforcement, frozen room settings, stale progress updates and source-data integrity. Live Street View requires an authorized key and manual visual checking of scenes.

Map: [Leaflet](https://leafletjs.com), BSD-2-Clause (vendored with its license), with OpenStreetMap tiles and visible attribution. Street View: Google Maps JavaScript API; Google attribution is retained. Fonts: Google Fonts, with local sans-serif fallbacks.
