"""Import complete, explicit operating records from the user's chosen TurbineMap.

This is a source-documented candidate pool, not independent field verification.
It never fills missing manufacturer/power/diameter from a model or nearby turbine.
"""
import gzip
import hashlib
import json
import math
import random
import re
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATE = '2026-10-29'
COUNTRIES = {'mastr': ('DE', 'Germany'), 'uswtdb': ('US', 'United States'),
             'vindbrukskollen': ('SE', 'Sweden'), 'georisques': ('FR', 'France'), 'canada': ('CA', 'Canada')}
ATTRIBUTION = 'Merged Global Wind Turbine Dataset by ventodyne (World Wind Turbine Map, turbinemap.ventodyne.com). Data sourced from: OpenStreetMap (© OpenStreetMap contributors, licensed under ODbL v1.0); Marktstammdatenregister (Bundesnetzagentur, Germany); U.S. Wind Turbine Database (USGS / LBNL / ACP, public domain); Vindbrukskollen (Länsstyrelserna / Energimyndigheten, Sweden); Stamdataregister for vindkraftanlæg (Energistyrelsen, Denmark); Géorisques, Éolien terrestre (French Ministry for Ecological Transition / BRGM, France); Canadian Wind Turbine Database (Natural Resources Canada / CanmetENERGY-Ottawa, Canada).'


def words(value):
    return re.sub(r'[^a-z0-9]', '', unicodedata.normalize('NFKD', str(value)).encode('ascii', 'ignore').decode().lower())


def manufacturer(value):
    value = words(value)
    aliases = [('siemensgamesa', 'Siemens Gamesa'), ('sgre', 'Siemens Gamesa'),
               ('mhivestas', 'MHI Vestas'), ('generalelectric', 'GE'), ('gerenewable', 'GE'),
               ('gevernova', 'GE'), ('gewind', 'GE'), ('geenergy', 'GE'),
               ('vestas', 'Vestas'), ('enercon', 'Enercon'), ('nordex', 'Nordex'),
               ('senvion', 'Senvion'), ('repower', 'REpower'), ('siemens', 'Siemens'),
               ('negmicon', 'NEG Micon'), ('nordtank', 'Nordtank'), ('micon', 'Micon'),
               ('bonus', 'Bonus'), ('gamesa', 'Gamesa'), ('acciona', 'Acciona'),
               ('suzlon', 'Suzlon'), ('mitsubishi', 'Mitsubishi'), ('goldwind', 'Goldwind'),
               ('fuhrlander', 'Fuhrländer'), ('dewind', 'DeWind'), ('lagerwey', 'Lagerwey'),
               ('windworld', 'Wind World'), ('envision', 'Envision'), ('ecotecnia', 'Ecotecnia'),
               ('clipper', 'Clipper'), ('tacke', 'Tacke'), ('enron', 'Enron'), ('vensys', 'Vensys'),
               ('adwen', 'Adwen'), ('enoenergy', 'eno energy'), ('northernpower', 'Northern Power'),
               ('alstom', 'Alstom'), ('vergnet', 'Vergnet'), ('dongfang', 'Dongfang'),
               ('sinovel', 'Sinovel'), ('windey', 'Windey'), ('sany', 'Sany'), ('zond', 'Zond')]
    if value in {'ge', 'ewt', 'made', 'winwind', 'wincon', 'norwin', 'sudwind'}:
        return {'ge': 'GE', 'ewt': 'EWT', 'made': 'MADE', 'winwind': 'WinWinD', 'wincon': 'Wincon', 'norwin': 'Norwin', 'sudwind': 'Südwind'}[value]
    return next((canonical for prefix, canonical in aliases if value.startswith(prefix)), None)


def number(value):
    if isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        return value if math.isfinite(value) else None
    if isinstance(value, str) and re.fullmatch(r'\d+(?:\.\d+)?', value.strip()):
        return float(value)
    return None


def rotor_conflict(oem, model, rotor):
    # Enercon family numbers are deliberately excluded: e.g. E-66 variants can
    # legitimately have 70 m rotors, and E-40 variants can have 44 m rotors.
    patterns = {'Vestas': r'^V\s*(\d+(?:\.\d+)?)',
                'Nordex': r'^N\s*(\d+(?:\.\d+)?)', 'Senvion': r'^MM\s*(\d+(?:\.\d+)?)',
                'REpower': r'^MM\s*(\d+(?:\.\d+)?)', 'Gamesa': r'^G\s*(\d+(?:\.\d+)?)'}
    pattern = patterns.get(oem)
    match = re.match(pattern, model.strip(), re.I) if pattern else None
    # A family name is only a consistency check, never a source of an answer.
    return bool(match and abs(float(match[1])-rotor) > max(2, float(match[1])*.03))


def decode(data):
    for i, record_id in enumerate(data['ids']):
        tags = {data['tagNames'][data['tagNameCodes'][j]]: data['tagValueTable'][data['tagValueCodes'][j]]
                for j in range(data['tagIndexOffsets'][i], data['tagIndexOffsets'][i+1])}
        yield {'id': record_id, 'kind': data['typeLegend'][data['typeCodes'][i]],
               'source': data['sourceLegend'][data['sourceCodes'][i]],
               'lat': data['lats'][i], 'lng': data['lngs'][i], 'tags': tags}


def in_ring(x, y, ring):
    inside = False
    previous = ring[-1]
    for current in ring:
        x1, y1 = previous[:2]
        x2, y2 = current[:2]
        if (y1 > y) != (y2 > y) and x < (x2-x1)*(y-y1)/(y2-y1)+x1:
            inside = not inside
        previous = current
    return inside


class CountryLookup:
    def __init__(self, data):
        self.polygons = []
        for feature in data['features']:
            p = feature['properties']
            code, name = p.get('ISO_A2_EH') or p.get('ISO_A2'), p['ADMIN']
            if not code or code == '-99':
                continue
            geometry = feature['geometry']
            polygons = geometry['coordinates'] if geometry['type'] == 'MultiPolygon' else [geometry['coordinates']]
            for polygon in polygons:
                ring = polygon[0]
                xs, ys = zip(*[(v[0], v[1]) for v in ring])
                self.polygons.append((min(xs), min(ys), max(xs), max(ys), polygon, code, name))

    def lookup(self, lng, lat):
        for xmin, ymin, xmax, ymax, rings, code, name in self.polygons:
            if xmin <= lng <= xmax and ymin <= lat <= ymax and in_ring(lng, lat, rings[0]) and not any(in_ring(lng, lat, h) for h in rings[1:]):
                return code, name
        return None


def import_records(records, country_lookup, us_quality):
    excluded, eligible, examples = Counter(), [], []
    for r in records:
        tags, source = r['tags'], r['source']
        if source == 'energistyrelsen':
            excluded['keep_original_danish_register'] += 1; continue
        if tags.get('status') != 'operating':
            excluded['not_operating'] += 1; continue
        oem = manufacturer(tags.get('manufacturer', ''))
        if not oem:
            excluded['missing_unknown_or_unrecognized_oem'] += 1; continue
        power, rotor = number(tags.get('power_kw')), number(tags.get('rotor_diameter_m'))
        if power is None or rotor is None or tags.get('power_raw') or tags.get('rotor_diameter_raw'):
            excluded['missing_or_ambiguous_numeric_answer'] += 1; continue
        if not (100 <= power <= 15000 and 5 < rotor <= 250):
            excluded['implausible_or_small_turbine'] += 1; continue
        if rotor_conflict(oem, str(tags.get('model', '')), rotor):
            excluded['model_rotor_conflict'] += 1
            if len(examples) < 20: examples.append({'source': source, 'id': r['id'], 'model': tags.get('model'), 'rotor': rotor})
            continue
        lat, lng = number(r['lat']), number(r['lng'])
        if lat is None or lng is None or not (-90 <= lat <= 90 and -180 <= lng <= 180):
            excluded['invalid_coordinate'] += 1; continue
        land = country_lookup.lookup(lng, lat)
        if not land:
            excluded['outside_coarse_land_polygons'] += 1; continue
        code, country = COUNTRIES.get(source, land)
        if code == 'DK':
            excluded['keep_original_danish_register'] += 1; continue
        if source == 'uswtdb':
            quality = us_quality.get(str(r['id']))
            if not quality or power != quality['t_cap'] or rotor != quality['t_rd']:
                excluded['us_quality_flags_missing_or_source_disagreement'] += 1; continue
        source_id = f'{r["kind"]}/{r["id"]}' if source == 'osm' else f'{r["kind"]}{r["id"]}'
        record = {'id': f'VTM-{source_id.replace("/", "-")}', 'countryCode': code, 'country': country,
                  'oem': oem, 'powerKw': power, 'rotorDiameterM': rotor, 'lat': lat, 'lng': lng,
                  'siteName': tags.get('name'), 'municipality': '', 'model': tags.get('model'),
                  'sourceKey': 'ventodyne', 'sourceId': source_id, 'upstream': source,
                  'sourceOem': tags['manufacturer'], 'sourceStatus': tags['status'],
                  'dataTrust': 'source-documented', 'sourcePowerKw': power, 'sourceRotorDiameterM': rotor}
        if tags.get('matched_osm_id'): record['matchedOsmId'] = tags['matched_osm_id']
        eligible.append(record)
    # Keep the browser pool small, varied and reproducible. The original complete
    # download and exact source IDs remain available for subsequent refreshes.
    rng = random.Random(20261029)
    cells = defaultdict(list)
    for t in eligible:
        cells[(t['countryCode'], math.floor(t['lat']*10), math.floor(t['lng']*10), t['oem'], t['powerKw'], t['rotorDiameterM'])].append(t)
    spread = [rng.choice(group) for group in cells.values()]
    groups = defaultdict(list)
    for t in spread: groups[t['countryCode']].append(t)
    result = []
    for country in sorted(groups): result.extend(rng.sample(groups[country], min(1500, len(groups[country]))))
    return result, {'excluded': dict(excluded), 'completeEligibleBeforeSampling': len(eligible), 'spatiallySpreadBeforeCountryCap': len(spread), 'modelConflictExamples': examples}


if __name__ == '__main__':
    path = ROOT / f'sources/raw/ventodyne-{DATE}.json.gz'
    raw = path.read_bytes()
    data = json.loads(gzip.decompress(raw) if raw[:2] == b'\x1f\x8b' else raw)
    metadata = json.loads((ROOT / f'sources/raw/ventodyne-meta-{DATE}.json').read_text(encoding='utf-8'))
    countries = CountryLookup(json.loads((ROOT / 'sources/raw/natural-earth-countries.geojson').read_text(encoding='utf-8')))
    quality = {str(t['case_id']): t for t in json.loads((ROOT / f'sources/raw/uswtdb-{DATE}.json').read_text(encoding='utf-8'))}
    turbines, report = import_records(decode(data), countries, quality)
    digest = hashlib.sha256(raw).hexdigest()
    for turbine in turbines:
        # Some upstream IDs are sequential (not stable across releases). Version
        # the game ID so an old saved panorama cannot attach to a different row.
        turbine['id'] = f'VTM-{digest[:10]}-{turbine["sourceId"].replace("/", "-")}'
        turbine['sourceSnapshot'] = metadata.get('generatedAt')
    result = {'version': 1, 'admissionPolicy': 'complete-explicit-operating-v1', 'retrievedAt': DATE,
              'upstreamBuiltAt': metadata.get('generatedAt'), 'license': 'ODbL-1.0',
              'licenseUrl': 'https://opendatacommons.org/licenses/odbl/1-0/', 'attribution': ATTRIBUTION,
              'sourceUrl': 'https://turbinemap.ventodyne.com/', 'countries': dict(Counter(t['country'] for t in turbines)),
              'sources': {'ventodyne': {'title': 'TurbineMap / ventodyne (original source ID retained)', 'url': 'https://turbinemap.ventodyne.com/faq', 'retrievedAt': DATE}},
              'turbines': turbines}
    (ROOT / 'dist/data/ventodyne.json').write_text(json.dumps(result, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    report.update({'inputSha256': digest, 'imported': len(turbines), 'countries': result['countries'], 'sourceCounts': dict(Counter(t['upstream'] for t in turbines)),
                   'reportedExampleExcluded': not any(t['sourceId'] == 'node/8841235537' for t in turbines),
                   'qualityStatement': 'Complete and source-documented, not independently field-verified. The previously disputed RIVM source is not used.'})
    (ROOT / 'sources/ventodyne-import-report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
    (ROOT / 'dist/data/VENTODYNE-NOTICE.txt').write_text(ATTRIBUTION + '\n\nFiltered database licensed ODbL v1.0: https://opendatacommons.org/licenses/odbl/1-0/\nOriginal download: https://turbinemap.ventodyne.com/data/turbines.json.gz\nCountry display labels use Natural Earth public-domain, generalized land polygons; they are not survey boundaries.\nGame code is separate from this database licence.\n', encoding='utf-8')
    print(json.dumps({'imported': len(turbines), 'countries': len(result['countries']), 'completeBeforeSampling': report['completeEligibleBeforeSampling'], 'reportedExampleExcluded': report['reportedExampleExcluded']}))
