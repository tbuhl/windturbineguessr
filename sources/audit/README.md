# International data audit — 29 October 2026

**Playable baseline: the 3,967 turbines from the user's Danish register. All 4,511 records from the original import remain quarantined. Separately, the user subsequently selected TurbineMap with a completeness filter; that source-documented pool is described in [VENTODYNE.md](../VENTODYNE.md). No record is claimed independently field-verified by that switch.**

## Reported Belgian scene

The user supplied a Google Street View panorama at **51.2412899, 4.2455619**, facing **119.460679°**, pano ID `isSh_Mz8XIGI5mdlu7lO3g`, and identified the prominent machine as Siemens. The nearest imported point is **RIVM-BE-233**, at 51.2410, 4.2469, about 99 m from that camera. Its raw source and our import both label it **Senvion MM100, 2,000 kW, 100 m rotor**.

An independent [December 2024 planning document, PR3544](https://dmvb.omgeving.vlaanderen.be/api/v1/dossier/PR3544/document/0d7644f0-e825-441e-a0e9-56bd18c6ca51), printed page 10 / PDF page 8, lists individual operational turbine positions in Belgian Lambert 72. Converting those published coordinates with offline PROJ, EPSG:31370 to EPSG:4326, and computing geodesic bearings gives:

| Operational turbine in planning document | Published Lambert 72 X/Y | Bearing from linked camera | Distance |
| --- | --- | ---: | ---: |
| Engie E34_D1_WT01 | 141525 / 214533 | 118.8° | 146.6 m |
| Storm E34_D0_WT03 | 141785 / 214519 | 102.2° | 397.5 m |
| Storm E34_D0_WT02 | 142109 / 214418 | 104.5° | 736.2 m |
| Storm E34_D0_WT01 | 142449 / 214418 | 99.9° | 1,068.6 m |

The camera direction closely matches the Engie position, not the Storm position. Storm's [Melsele project page](https://www.storm.be/windpark/melsele) lists three turbines with 2 MW each and 100 m rotors. Its [2022 annual report](https://old.storm.be/sites/default/files/images/jaarverslag_storm_cv_boekjaar_2022.pdf) identifies them as Senvion MM100. A [contractor's project sheet](https://smetgroup.be/wp-content/uploads/SP_PF_Melsele.pdf) also names Senvion for the three Melsele turbine foundations.

**Conclusion:** copying the nearby Senvion specification into this panorama's answer key is not a reliable equipment identification. The source point and physical turbine association are disputed. We do not invent a corrected OEM/power/diameter for record 233. It remains excluded. The user's separate Enercon/Vestas example has not been located, so no specific correction is claimed for it.

The coordinate calculations are saved in `linked-scene-geometry.json`. Public source documents were read for this investigation; their images and PDFs are not distributed with the served application.

## Full import audit and its limits

`python scripts/audit_international.py` checks every normalized international record against its original downloaded source row: identifiers, OEM normalization, numeric specifications and geographic coordinates. The result is `international-data-audit.json`.

- 4,328 USWTDB records and 183 RIVM records were checked.
- **Zero field-copy mismatches** were found.
- **Zero records are claimed independently verified** by this comparison: copying a source correctly does not prove the source describes the visible physical turbine.

USWTDB [documents its uncertainty and verification methods](https://energy.usgs.gov/uswtdb/data/). Its full-confidence flags are useful filters, but do not constitute our own field verification or a match to current Street View. RIVM's explicit manufacturer strings likewise do not establish that a source point is the correct physical machine. High confidence and complete fields were insufficient admission criteria for this game.

## Admission rule for the quarantined original import

`dist/data/international-verification.json` is the explicit review ledger. An international record can be admitted only after a review records independently sourced evidence for its **OEM, rated kW, rotor diameter, latitude and longitude**, with reviewed date and notes. The checked values must still equal the imported record; changed coordinates or specifications invalidate the review. Reusing the original USGS/RIVM host as the verification citation does not qualify. A source correction requires an audited data change and a new review, not a visual guess or historical-brand alias.

Both the browser catalogue and local server enforce this rule. Saved packs are filtered, new rooms reject quarantined IDs even if `checked: true`, and participants cannot join an old room containing excluded IDs. Host approval remains a separate check that the specific target is visible. A host-only map now marks the scored turbine and camera to help distinguish neighbouring machines.

Completed rounds are saved in the browser's **Round history**, including source ID, scored specifications, camera reference and an export option. Rounds completed before this feature cannot be reconstructed. Exports do not contain the Google API key.
