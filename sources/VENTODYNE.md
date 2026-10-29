# TurbineMap international source

The user selected [World Wind Turbine Map by ventodyne](https://turbinemap.ventodyne.com/) on 29 October 2026. The original Danish workbook remains the Danish source. The earlier RIVM/USGS import is retained for audit and excluded from gameplay; it is not automatically promoted because its fields are complete.

TurbineMap is a merged, source-documented database, not an independent field verification service. Its [FAQ](https://turbinemap.ventodyne.com/faq) identifies OpenStreetMap, MaStR, USWTDB, Vindbrukskollen, Energistyrelsen, Géorisques and CanWTD as upstream sources. Its US data therefore overlaps the previous USGS source. The new policy is explicitly **source-documented complete records**, not a claim that every international machine has been independently checked.

## Filters

The importer accepts only:

- Published status `operating` (TurbineMap includes assumed operation in this status).
- Explicit, recognized OEM in the manufacturer field; no OEM inferred from a model, wind-farm relation, or nearby machine.
- Numeric `power_kw` and `rotor_diameter_m`, with no ambiguous raw-unit fields or missing/sentinel values.
- Plausible turbine size: at least 100 kW, no more than 15,000 kW; rotor diameter above 5 m and no more than 250 m.
- Valid coordinates within generalized Natural Earth land polygons. This is a coarse geographical screen, not a precise coastline test. Country display labels for OSM points use these generalized polygons; equipment answers do not.
- No clear nominal-model/rotor conflict for selected unambiguous families. Model names are never used to fill answers. Enercon family numbers are not treated as literal diameters: E-66/70 m and E-40/44 m variants are valid.
- For USWTDB rows, a matching case ID and matching power/diameter in the previously downloaded full-confidence, onshore, non-retrofit USGS subset. This is an additional source-quality check, not independent corroboration.

Denmark records from this merged feed are excluded to preserve the user-supplied register. Spatial sampling keeps one candidate per country/0.1-degree cell/OEM/power/diameter group, capped at 1,500 per country. This reduces repeated farm locations and keeps the browser database small.

The snapshot has **121,141 complete eligible records before sampling**, of which **7,294 candidates across 50 countries** are included in the game. Together with 3,967 Danish records, the playable catalogue has **11,261 candidates**. Full filter counts, examples and download hash are in `ventodyne-import-report.json`.

## The reported Belgian example

At 51.2412899, 4.2455619 the closest TurbineMap record is **OpenStreetMap node 8841235537**, at 51.240583, 4.247445. It contains an operating-status tag but **none of the three required equipment fields**. It is excluded, as are nearby incomplete Storm turbine entries. We do not transfer their missing values from the neighbouring wind farm. The disputed old `RIVM-BE-233` remains quarantined.

The test suite explicitly checks that this node cannot enter the imported pool. Host approval still checks which exact physical turbine the camera shows; completeness alone cannot guarantee the source is correct. The host target map and per-round history help detect and trace further mismatches.

## Provenance and refresh

Each record preserves its original source type, source ID, original manufacturer text, published power/diameter, source snapshot timestamp and matched OSM ID where available. Game IDs include the download hash so a sequential source ID cannot silently refer to a different turbine after a later release. Old packs with stale IDs are rejected/filtered rather than reassigned.

The public URLs used are declared in TurbineMap's page configuration. Data is downloaded once during import; normal gameplay reads the local snapshot and does not depend on that website being available.

```powershell
Invoke-WebRequest -UseBasicParsing 'https://turbinemap.ventodyne.com/data/turbines.json.gz' -OutFile sources/raw/ventodyne-2026-10-29.json.gz
Invoke-WebRequest -UseBasicParsing 'https://turbinemap.ventodyne.com/data/turbines-meta.json' -OutFile sources/raw/ventodyne-meta-2026-10-29.json
Invoke-WebRequest -UseBasicParsing 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_110m_admin_0_countries.geojson' -OutFile sources/raw/natural-earth-countries.geojson
python scripts/import_ventodyne.py
```

The importer also reads the previously downloaded USGS quality subset. Dates and filenames are snapshot-specific; refresh them deliberately when updating feeds. Restart the server and discard old active rooms after a data refresh.

## Licence and attribution

The filtered derivative database is **ODbL v1.0** under the publisher's [Data Licence & Terms](https://turbinemap.ventodyne.com/legal). It is served as `dist/data/ventodyne.json`, available for download through the game's data-credits dialog. The required publisher/upstream attribution is in `dist/data/VENTODYNE-NOTICE.txt` and displayed in the game. The ODbL database licence is separate from application code. Natural Earth is used only for generalized land/country labels.
