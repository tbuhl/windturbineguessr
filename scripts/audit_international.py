"""Check import fidelity for every candidate. This does not verify physical machines."""
import hashlib
import json
import math
import re
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def repair(value):
    try:
        return value.encode('latin-1').decode('utf-8')
    except (UnicodeEncodeError, UnicodeDecodeError):
        return value


def audit():
    normalized_path = ROOT / 'dist/data/international.json'
    data = json.loads(normalized_path.read_text(encoding='utf-8'))
    raw_us = json.loads((ROOT / 'sources/raw/uswtdb-2026-10-29.json').read_text(encoding='utf-8'))
    raw_nl = json.loads((ROOT / 'sources/raw/rivm-windturbines-2026-10-29.geojson').read_text(encoding='utf-8'))['features']
    us = {str(r['case_id']): r for r in raw_us}
    nl = {r['id']: r for r in raw_nl}
    mismatches = []
    checked = Counter()
    for turbine in data['turbines']:
        checked[turbine['sourceKey']] += 1
        if turbine['sourceKey'] == 'uswtdb':
            r = us[turbine['sourceId']]
            expected = {'powerKw': r['t_cap'], 'rotorDiameterM': r['t_rd'], 'lat': r['ylat'], 'lng': r['xlong'], 'model': r.get('t_model')}
            expected['oem'] = {'GE Wind': 'GE', 'GE Energy': 'GE', 'General Electric': 'GE', 'Siemens Gamesa Renewable Energy': 'Siemens Gamesa'}.get(r['t_manu'], r['t_manu'])
            if any(r.get(k) != 3 for k in ['t_conf_atr', 't_conf_loc']):
                mismatches.append({'id': turbine['id'], 'field': 'confidence', 'problem': 'Does not match import criterion'})
        else:
            r = nl[turbine['sourceId']]
            props = r['properties']
            expected = {'powerKw': props['kw'], 'rotorDiameterM': props['diam'], 'lat': r['geometry']['coordinates'][1], 'lng': r['geometry']['coordinates'][0], 'model': repair(props.get('wt_type') or '')}
            model_words = re.sub('[^a-z0-9]', '', expected['model'].lower())
            oem_words = re.sub('[^a-z0-9]', '', turbine['oem'].lower())
            if not model_words.startswith(oem_words):
                mismatches.append({'id': turbine['id'], 'field': 'oem', 'problem': 'OEM is not an explicit prefix of source type'})
        for key, value in expected.items():
            actual = turbine.get(key)
            equal = math.isclose(actual, value, abs_tol=1e-9) if isinstance(actual, (int, float)) and isinstance(value, (int, float)) else actual == value
            if not equal:
                mismatches.append({'id': turbine['id'], 'field': key, 'sourceValue': value, 'importedValue': actual})
    return {'auditedAt': '2026-10-29', 'normalizedSha256': hashlib.sha256(normalized_path.read_bytes()).hexdigest(),
            'recordsChecked': dict(checked), 'copyMismatches': mismatches,
            'independentPhysicalVerifications': 0,
            'interpretation': 'Import fidelity only: matching a source row does not establish correct specifications for the physical turbine in imagery. All 4,511 international candidates remain quarantined.',
            'reportedCase': {'id': 'RIVM-BE-233', 'sourceLabel': 'Senvion MM100, 2000 kW, 100 m',
                             'status': 'disputed: source point does not securely identify the visible machine',
                             'viewpoint': [51.2412899, 4.2455619], 'viewHeading': 119.46067900242224,
                             'planningMatch': 'Engie E34_D1_WT01 is at bearing 118.8 degrees and 146.6 m; nearest Storm E34_D0_WT03 is at bearing 102.2 degrees and 397.5 m. Derived using offline EPSG:31370 to EPSG:4326 transformation from printed page 10 of the December 2024 planning document.',
                             'evidence': ['https://dmvb.omgeving.vlaanderen.be/api/v1/dossier/PR3544/document/0d7644f0-e825-441e-a0e9-56bd18c6ca51', 'https://www.storm.be/windpark/melsele', 'https://old.storm.be/sites/default/files/images/jaarverslag_storm_cv_boekjaar_2022.pdf']}}


if __name__ == '__main__':
    result = audit()
    output = ROOT / 'sources/audit/international-data-audit.json'
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps({'recordsChecked': result['recordsChecked'], 'copyMismatches': len(result['copyMismatches']), 'independentPhysicalVerifications': 0}))
