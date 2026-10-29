"""Normalize downloaded official USGS and RIVM records; never guess missing specs.

Raw inputs live in sources/raw; download commands and provenance are documented
in sources/README.md. Running this script does not modify the Danish workbook.
"""
import hashlib
import json
import random
import re
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RETRIEVED = '2026-10-29'
SOURCES = {
    'uswtdb': {
        'title': 'U.S. Wind Turbine Database (USGS / LBNL / ACP)',
        'url': 'https://energy.usgs.gov/uswtdb/data/',
        'apiUrl': 'https://energy.usgs.gov/api/uswtdb/v1/turbines',
        'fieldDefinitionsUrl': 'https://energy.usgs.gov/uswtdb/api-doc/',
        'retrievedAt': RETRIEVED,
        'selection': 'Onshore; no known partial retrofit; attribute and location confidence both 3 (full); complete OEM, rated kW, rotor diameter and coordinates. Up to three points per project/state/OEM/power/diameter group to limit farm overrepresentation.'
    },
    'rivm': {
        'title': 'RIVM Atlas Leefomgeving: current wind turbines',
        'url': 'https://data.overheid.nl/dataset/83982-windturbines---ashoogte',
        'apiUrl': 'https://data.rivm.nl/geo/alo/wfs',
        'layer': 'alo:rivm_windturbines_ashoogte_actueel',
        'retrievedAt': RETRIEVED,
        'license': 'Public domain, per data.overheid.nl dataset entry',
        'selection': 'Onshore, >=100 kW, complete diameter and coordinates. OEM must be explicitly named in wt_type; a bare model code is not used to infer a manufacturer. Includes the source layer\'s Belgian and German border records.'
    }
}


def canonical_oem(name):
    return {'GE Wind': 'GE', 'GE Energy': 'GE', 'General Electric': 'GE',
            'Siemens-Gamesa': 'Siemens Gamesa',
            'Siemens Gamesa Renewable Energy': 'Siemens Gamesa',
            'Vestas Wind Systems A/S': 'Vestas'}.get(name.strip(), name.strip())


def rivm_oem(model):
    # Require an explicit OEM name. Do not infer that an unqualified V90, N117,
    # E-82, or similar model code proves a manufacturer's identity.
    prefixes = ['Siemens Gamesa', 'Siemens-Gamesa', 'MHI Vestas', 'Solid Wind Power', 'General Electric',
                'GE Energy', 'GE Wind', 'NEG Micon', 'Wind World', 'Fuhrl\u00e4nder',
                'Fuhrlander', 'Vestas', 'Enercon', 'Nordex', 'Siemens', 'Senvion',
                'REpower', 'Lagerwey', 'EWT', 'Nordtank', 'Micon', 'Bonus', 'Eocycle', 'EAZ', 'WES', 'GE']
    for prefix in prefixes:
        if re.match(re.escape(prefix) + r'(?:\b|\s)', model, re.I):
            return canonical_oem(prefix)
    return None


def valid_specs(power, rotor, lat, lng):
    return all(isinstance(v, (float, int)) for v in [power, rotor, lat, lng]) and 100 <= power <= 30000 and 5 < rotor < 350 and -90 <= lat <= 90 and -180 <= lng <= 180


def import_us(records):
    groups = defaultdict(list)
    excluded = Counter()
    for r in records:
        if r.get('t_conf_atr') != 3 or r.get('t_conf_loc') != 3 or r.get('t_offshore') != 0 or r.get('t_retrofit') != 0:
            excluded['not_full_confidence_or_offshore_or_retrofit'] += 1
            continue
        if not r.get('t_manu') or not valid_specs(r.get('t_cap'), r.get('t_rd'), r.get('ylat'), r.get('xlong')):
            excluded['missing_or_implausible_required_answer'] += 1
            continue
        key = (r.get('p_name'), r.get('t_state'), r['t_manu'], r['t_cap'], r['t_rd'])
        groups[key].append(r)
    rng = random.Random(20261029)
    selected = []
    for key in sorted(groups, key=str):
        rows = groups[key]
        selected.extend(rng.sample(rows, min(3, len(rows))))
        excluded['additional_points_in_same_project_spec_group'] += max(0, len(rows)-3)
    turbines = []
    for r in selected:
        turbines.append({'id': f'USGS-{r["case_id"]}', 'country': 'United States', 'countryCode': 'US',
                         'oem': canonical_oem(r['t_manu']), 'model': r.get('t_model'),
                         'powerKw': r['t_cap'], 'rotorDiameterM': r['t_rd'],
                         'lat': r['ylat'], 'lng': r['xlong'], 'siteName': r.get('p_name'),
                         'siteKey': f'US:{r.get("t_state")}:{r.get("p_name")}',
                         'municipality': ', '.join(filter(None, [r.get('t_county'), r.get('t_state')])),
                         'sourceKey': 'uswtdb', 'sourceId': str(r['case_id']),
                         'attributeConfidence': 3, 'locationConfidence': 3})
    return turbines, dict(excluded)


def import_rivm(features):
    countries = {'Nederland': ('NL', 'Netherlands'), 'Belgi\u00eb': ('BE', 'Belgium'), 'Duitsland': ('DE', 'Germany')}
    turbines, excluded = [], Counter()
    for f in features:
        p = f['properties']
        if p.get('ondergrond') != 'land':
            excluded['not_onshore'] += 1
            continue
        model = repair_text(p.get('wt_type') or '')
        oem = rivm_oem(model)
        if not oem:
            excluded['manufacturer_not_explicitly_named'] += 1
            continue
        lng, lat = f['geometry']['coordinates'][:2]
        country_name = repair_text(p.get('land') or '')
        if country_name not in countries or not valid_specs(p.get('kw'), p.get('diam'), lat, lng):
            excluded['missing_or_implausible_required_answer'] += 1
            continue
        code, country = countries[country_name]
        turbines.append({'id': f'RIVM-{code}-{f["id"].split(".")[-1]}', 'country': country, 'countryCode': code,
                         'oem': oem, 'model': model, 'powerKw': p['kw'], 'rotorDiameterM': p['diam'],
                         'lat': lat, 'lng': lng, 'siteName': p.get('naam'), 'municipality': p.get('gem_naam') or '',
                         'sourceKey': 'rivm', 'sourceId': f['id'], 'sourceDate': p.get('datum')})
    return turbines, dict(excluded)


def repair_text(value):
    # The service's Belgium label is UTF-8 decoded as Latin-1 in this snapshot.
    # Repair only recognizable, reversible mojibake; never alter numeric specs.
    if '\u00c3' in value or '\u00c2' in value:
        try:
            return value.encode('latin-1').decode('utf-8')
        except (UnicodeEncodeError, UnicodeDecodeError):
            pass
    return value


if __name__ == '__main__':
    us_path = ROOT / f'sources/raw/uswtdb-{RETRIEVED}.json'
    nl_path = ROOT / f'sources/raw/rivm-windturbines-{RETRIEVED}.geojson'
    us, us_excluded = import_us(json.loads(us_path.read_text(encoding='utf-8')))
    nl, nl_excluded = import_rivm(json.loads(nl_path.read_text(encoding='utf-8'))['features'])
    turbines = us + nl
    counts = dict(Counter(t['country'] for t in turbines))
    data = {'version': 1, 'retrievedAt': RETRIEVED, 'sources': SOURCES, 'countries': counts, 'turbines': turbines}
    (ROOT / 'dist/data/international.json').write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    manifest = {'retrievedAt': RETRIEVED, 'countries': counts, 'excluded': {'uswtdb': us_excluded, 'rivm': nl_excluded},
                'inputs': [{'file': p.name, 'sha256': hashlib.sha256(p.read_bytes()).hexdigest()} for p in [us_path, nl_path]], 'sources': SOURCES}
    (ROOT / 'sources/import-manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps({'imported': len(turbines), 'countries': counts}))
