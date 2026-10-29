# Turbine Guessr

A Denmark-first GeoGuessr-style game for a wind-industry Christmas lunch. Static HTML, CSS and JavaScript; Python is only needed for the local web server and register import. No npm dependencies or build step.

## Run locally

From this folder:

```powershell
python scripts/serve.py
```

Open **http://localhost:5173**. `npm run dev` runs the same command. Internet is needed for map tiles, fonts and Google Street View. No API key is bundled. To supply a key without writing it to a file, run `python scripts/serve.py --prompt-key`. Input is hidden and the key is held only in the server process's memory. Host setup will be prefilled; click Connect Street View. Stopping the server discards that copy. `GOOGLE_MAPS_API_KEY` can alternatively be supplied as an environment variable. A plain static HTTP server also works, with the key entered in Host setup.

## Prepare the lunch

1. In Google Cloud, enable **Maps JavaScript API**, attach billing and create a browser API key. Restrict it to Maps JavaScript API and to the exact deployed game origin and/or `http://localhost:5173/*`. Follow [Google's setup guide](https://developers.google.com/maps/documentation/javascript/get-api-key). Street View panoramas may incur Google charges.
2. Open **Host setup**, paste the key and connect. The key is kept in session storage in that tab only; it is never included in exported files or the repository. The source cannot hide a browser API key; website and API restrictions are the protection.
3. Find a candidate (random, or by its 18-digit GSRN). Close setup to inspect the panorama. Check the correct turbine is clearly visible, then pan and zoom to choose the initial view. Reopen setup and save the scene. Nearby imagery does **not** guarantee visibility or that a particular turbine can be identified in a group. Reject ambiguous scenes.
4. Save at least five scenes for a full game. Export the pack as a backup. Shorter packs also work, with fewer rounds. Google imagery is not downloaded; packs contain only panorama references and camera settings. Old panorama IDs can become unavailable: recheck before the event and replace broken scenes.
5. Enter a team name and shared game code, then choose **Play Street View**. The same register, pack and code give everyone the same route. The camera allows panning/zooming; travel links, click-to-go, road names and address controls are disabled, and a panorama-change guard keeps the viewpoint fixed. Google's attribution remains visible.
6. Drop a pin, guess the specifications and submit. After the reveal, continue to the next round. Completed scores appear on the local leaderboard; export scores for collection across devices.

For the easiest lunch setup, use one computer/projector and let teams take turns. Separate devices can import the same pack and use the same code, but each needs a working API key restricted to its game origin. Scores are browser-local, with no synchronized rooms or online accounts. The hosted Site is private to its owner until sharing is explicitly changed.

**Practice** needs no Google key. Its landscapes are illustrations, not actual imagery of the selected turbine or place. This is a way to test the controls and scoring, not a solvable geography/model-identification challenge. Practice and Street View scores are labelled separately.

## Scores

Each round gives up to **10,000 points**, split evenly:

- **Location (5,000):** full score within 100 metres of the turbine coordinate; otherwise `round(5000 × exp(-distanceKm / 75))`. This is this game's Denmark-oriented scoring, not a claim to reproduce GeoGuessr's proprietary formula.
- **OEM (1,250) and model (1,250):** exact matches after ignoring case, punctuation, whitespace and combining accents. The original register's model names can be inconsistent; host-check names with the group, or add accepted aliases in a future data revision. Historical OEMs such as Bonus, Nordtank and NEG Micon remain distinct. No model autocomplete gives away the power answer.
- **Rated power (1,250) and blade length (1,250):** exact is full points; partial credit decreases linearly to zero at 50% relative error. Rated power uses **kW**, not MW.
- Blank answers earn zero. You can intentionally submit without a pin or knowledge answers.

### Blade length limitation

The provided register has **rotor diameter, not physical blade length**. Every imported record therefore has `bladeLengthM: null`. Until verified lengths are supplied, the UI labels this question as approximate and scores against `bladeRadiusProxyM = rotorDiameterM / 2`. Rotor radius includes the hub and is **not** a measured blade length. Set a verified `bladeLengthM` in a record to use physical blade length instead; the UI and scorer automatically switch to it. Do not silently label a radius as exact blade length.

## Data and expansion

Source: the user-provided `Vindmølledata til 2025-01.xlsx`, sheet `Ark1`, header row 11. Original workbook is untouched and kept outside this app. The importer reads XLSX XML using Python's standard library.

```powershell
python scripts/import_turbines.py
# Or supply a path explicitly:
python scripts/import_turbines.py "../Vindmølledata til 2025-01.xlsx"
```

The current import has **3,967 turbines**: onshore, not marked decommissioned in the January 2025 snapshot, at least 100 kW, with known OEM/model, plausible rotor diameter and coordinates. This does not establish operational status today. Exclusions and source notes are recorded in the generated data. ETRS89/UTM zone 32N (EPSG:25832) coordinates are converted to latitude/longitude using GRS80 inverse Transverse Mercator. GSRNs remain strings to preserve all 18 digits. Each record retains its spreadsheet row for audit. OEM spelling is minimally normalized; records are not enriched with speculative specs.

`dist/data/turbines.json` contains the records. Additional countries can use the same record structure with globally unique IDs, WGS84 latitude/longitude, canonical OEM/model, power in kW and a verified blade length or a clearly labelled radius proxy. Country labels, map defaults and location-score scale currently target Denmark and should be generalized alongside international data.

This is a friendly-party client-side game: its answer data is downloadable and it is not designed to resist developer-tools cheating. A competitive online version would move answer selection and scoring to a server.

## Verify

```powershell
npm test
python -m unittest discover -s tests -p "test_*.py"
node --check dist/app.js
```

Tests cover scoring and partial credit, missing values, physical blade overrides, geographic calculations, reproducible routes, pack validation and source-data integrity. Live Street View requires an authorized key and manual visual checking of scenes.

Map: [Leaflet](https://leafletjs.com), BSD-2-Clause (vendored with its license), with OpenStreetMap tiles and visible attribution. Street View: Google Maps JavaScript API; Google attribution is retained. Fonts: Google Fonts, with local sans-serif fallbacks.
