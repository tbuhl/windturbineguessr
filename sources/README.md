> **Historical import, quarantined:** This page documents the first international import. Its 4,511 records are excluded from gameplay. The current user-selected source is documented in [VENTODYNE.md](VENTODYNE.md).

# International candidate provenance

Imported on **2026-10-29**. These are data-complete turbine candidates, not pre-approved Street View scenes. Every new game still requires host visibility approval.

| Source | Country | Imported points |
| --- | --- | ---: |
| USGS / LBNL / ACP USWTDB | United States | 4,328 |
| RIVM Atlas Leefomgeving | Belgium | 101 |
| RIVM Atlas Leefomgeving | Netherlands | 76 |
| RIVM Atlas Leefomgeving | Germany | 6 |

Germany and Belgium are border-area records included in the RIVM layer. This is not a full national inventory for either country. The original Danish register remains separate, with 3,967 imported points.

## USWTDB

Source: [official data and methods](https://energy.usgs.gov/uswtdb/data/), [field definitions](https://energy.usgs.gov/uswtdb/api-doc/). Dataset citation: Hoen et al., United States Wind Turbine Database, USGS, ACP and LBNL, [DOI 10.5066/F7TX3DN0](https://doi.org/10.5066/F7TX3DN0).

The downloaded API response contains 60,612 records after filtering to `t_conf_atr=3`, `t_conf_loc=3`, `t_offshore=0`, `t_retrofit=0`, `t_cap>=100`, and `t_rd>5`. Both confidence fields are the source's highest category. The source still does not claim field verification, and imagery/specifications can become outdated.

The importer retains up to three actual turbine points per project/state/OEM/power/diameter group. It preserves each `case_id`, uses `t_cap` in kW, `t_rd` in metres, and `ylat`/`xlong` for the turbine coordinate. This limits one large farm's influence without inventing farm-centre coordinates. Model metadata is retained for audit but never asked or scored.

PowerShell download used (TLS verification retained):

```powershell
New-Item -ItemType Directory -Force sources/raw | Out-Null
Invoke-WebRequest -UseBasicParsing 'https://energy.usgs.gov/api/uswtdb/v1/turbines?t_conf_atr=eq.3&t_conf_loc=eq.3&t_offshore=eq.0&t_retrofit=eq.0&t_cap=gte.100&t_rd=gt.5&select=case_id,t_manu,t_model,t_cap,t_rd,xlong,ylat,p_name,t_state,t_county,p_year,t_conf_atr,t_conf_loc,t_retrofit,t_offshore&order=case_id&limit=100000' -OutFile sources/raw/uswtdb-2026-10-29.json
```

## RIVM

Source: [Dutch government dataset catalogue](https://data.overheid.nl/dataset/83982-windturbines---ashoogte), RIVM WFS layer `alo:rivm_windturbines_ashoogte_actueel`. The catalogue labels the dataset public domain. The response contains 5,353 points before exclusions, including offshore and neighbouring-country records.

Required answers use `kw` and `diam` directly. Only onshore points of at least 100 kW with an explicit manufacturer name in `wt_type` are imported. Bare model codes such as V90 or E-82, absent manufacturers, missing dimensions and implausible values are excluded. No manufacturer or dimension is filled from a guess. The service's reversible UTF-8/Latin-1 text corruption in the Belgium label is repaired without changing numeric specifications.

```powershell
Invoke-WebRequest -UseBasicParsing 'https://data.rivm.nl/geo/alo/wfs?service=WFS&version=2.0.0&request=GetFeature&typeNames=alo:rivm_windturbines_ashoogte_actueel&outputFormat=application/json&srsName=EPSG:4326' -OutFile sources/raw/rivm-windturbines-2026-10-29.geojson
python scripts/import_international.py
```

`import-manifest.json` records input SHA-256 hashes, retrieval date, exclusions and source URLs. Raw downloads remain in `sources/raw/`, outside the served directory and excluded from Git. Official feeds can change: downloading them later may not reproduce this exact snapshot. Update dates and review changes when refreshing.

The normalized output is `dist/data/international.json`. Every point has a globally namespaced ID, country, known OEM, rated kW, rotor diameter, coordinates and a source record reference. Runtime gameplay uses this local file and does not depend on these government APIs being online.
