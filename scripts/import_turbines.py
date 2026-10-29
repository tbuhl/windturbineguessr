"""Extract the provided Danish register without changing the original workbook.

Usage: python scripts/import_turbines.py [path/to/register.xlsx]
Only standard Python libraries are required. Source coordinates: ETRS89 / UTM 32N.
"""
import json
import math
import re
import sys
from collections import Counter
from pathlib import Path
from zipfile import ZipFile
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
NS = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}


def utm32_to_wgs84(easting, northing):
    # Inverse Transverse Mercator, GRS80 ellipsoid. ETRS89 is adequate for a game
    # at this precision; do not claim survey-grade WGS84 epoch transformation.
    a, ecc, k0 = 6378137.0, 0.00669438002290, 0.9996
    x, m = easting - 500000.0, northing / k0
    mu = m / (a * (1 - ecc / 4 - 3 * ecc**2 / 64 - 5 * ecc**3 / 256))
    e1 = (1 - math.sqrt(1 - ecc)) / (1 + math.sqrt(1 - ecc))
    fp = (mu + (3*e1/2 - 27*e1**3/32)*math.sin(2*mu)
          + (21*e1**2/16 - 55*e1**4/32)*math.sin(4*mu)
          + 151*e1**3/96*math.sin(6*mu) + 1097*e1**4/512*math.sin(8*mu))
    ep = ecc / (1 - ecc)
    c, t = ep * math.cos(fp)**2, math.tan(fp)**2
    n = a / math.sqrt(1 - ecc * math.sin(fp)**2)
    r = a * (1 - ecc) / (1 - ecc * math.sin(fp)**2)**1.5
    d = x / (n * k0)
    lat = fp - n*math.tan(fp)/r * (d*d/2 - (5+3*t+10*c-4*c*c-9*ep)*d**4/24
          + (61+90*t+298*c+45*t*t-252*ep-3*c*c)*d**6/720)
    lon = (d-(1+2*t+c)*d**3/6+(5-2*c+28*t-3*c*c+8*ep+24*t*t)*d**5/120)/math.cos(fp)
    return round(math.degrees(lat), 6), round(9 + math.degrees(lon), 6)


def canonical_oem(value):
    name = value.strip()
    return {"Vestas Wind Systems A/S": "Vestas", "Siemens Wind Power A/S": "Siemens",
            "SIEMENS": "Siemens", "BONUS": "Bonus", "NEG Micon": "NEG Micon",
            "MHI Vestas Offshore Wind A/S": "MHI Vestas"}.get(name, name)


def extract(path):
    with ZipFile(path) as z:
        strings = ["".join(t.itertext()) for t in ET.fromstring(z.read("xl/sharedStrings.xml")).findall("m:si", NS)]
        rows = ET.fromstring(z.read("xl/worksheets/sheet1.xml")).findall("m:sheetData/m:row", NS)
    records, reasons = [], Counter()
    for row in rows:
        if int(row.attrib["r"]) < 12:
            continue
        cells = {}
        for cell in row:
            value = cell.find("m:v", NS)
            if value is not None:
                cells[re.sub(r"\d", "", cell.attrib["r"])] = strings[int(value.text)] if cell.attrib.get("t") == "s" else value.text
        if not cells.get("A"):
            continue
        if cells.get("C"):
            reasons["decommissioned"] += 1
            continue
        if cells.get("J") != "LAND":
            reasons["offshore_or_unspecified_location"] += 1
            continue
        if any(not cells.get(k) or cells[k].strip().lower() in {"ukendt", "unknown", "-"} for k in ["G", "H", "M", "N"]):
            reasons["missing_identity_or_coordinates"] += 1
            continue
        try:
            power, diameter = float(cells["D"]), float(cells["E"])
            lat, lng = utm32_to_wgs84(float(cells["M"]), float(cells["N"]))
            if not (54.4 <= lat <= 58 and 7 <= lng <= 16 and power >= 100 and 5 < diameter < 300):
                reasons["outside_playable_bounds_or_small_turbine"] += 1
                continue
        except (ValueError, KeyError):
            reasons["invalid_numeric_data"] += 1
            continue
        records.append({"id": cells["A"], "oem": canonical_oem(cells["G"]),
                        "model": " ".join(cells["H"].split()), "powerKw": power,
                        "rotorDiameterM": diameter, "bladeLengthM": None,
                        "bladeRadiusProxyM": diameter / 2, "lat": lat, "lng": lng,
                        "municipality": re.sub(r"^\d+\s*-\s*", "", cells.get("I", "Denmark")),
                        "sourceRow": int(row.attrib["r"])})
    return {"source": path.name, "snapshot": "2025-01", "coordinateSystem": "ETRS89 / UTM zone 32N (EPSG:25832)",
            "notes": "Onshore, not marked decommissioned in source; >=100 kW; complete identity and plausible coordinates. Blade length absent: rotor radius is an explicitly labelled approximation, not physical blade length.",
            "excluded": dict(reasons), "turbines": records}


if __name__ == "__main__":
    source = Path(sys.argv[1]) if len(sys.argv) > 1 else next(ROOT.parent.glob("*.xlsx"))
    data = extract(source)
    target = ROOT / "dist/data/turbines.json"
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(json.dumps({"imported": len(data["turbines"]), "excluded": data["excluded"]}))
