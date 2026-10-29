import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location('international', Path(__file__).resolve().parents[1] / 'scripts/import_international.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class InternationalTests(unittest.TestCase):
    def test_us_requires_complete_specs_and_full_confidence(self):
        valid = {'case_id': 123, 't_conf_atr': 3, 't_conf_loc': 3, 't_offshore': 0, 't_retrofit': 0,
                 't_manu': 'GE Wind', 't_cap': 1500, 't_rd': 77, 'ylat': 40, 'xlong': -100, 'p_name': 'Example', 't_state': 'KS'}
        variants = [valid, {**valid, 't_conf_atr': 2}, {**valid, 't_manu': None}, {**valid, 't_rd': None}, {**valid, 't_retrofit': 1}]
        turbines, _ = module.import_us(variants)
        self.assertEqual(len(turbines), 1)
        self.assertEqual((turbines[0]['oem'], turbines[0]['powerKw'], turbines[0]['rotorDiameterM']), ('GE', 1500, 77))

    def test_rivm_does_not_infer_oem_from_bare_model(self):
        base = {'type': 'Feature', 'id': 'turbine.1', 'geometry': {'coordinates': [5, 52]},
                'properties': {'land': 'Nederland', 'ondergrond': 'land', 'wt_type': 'V80', 'kw': 2000, 'diam': 80}}
        self.assertEqual(module.import_rivm([base])[0], [])
        explicit = {**base, 'properties': {**base['properties'], 'wt_type': 'Vestas V80'}}
        self.assertEqual(module.import_rivm([explicit])[0][0]['oem'], 'Vestas')
        belgium = {**base, 'properties': {**base['properties'], 'land': 'Belgi\u00c3\u00ab', 'wt_type': 'Siemens-Gamesa 114', 'kw': 2625, 'diam': 114}}
        record = module.import_rivm([belgium])[0][0]
        self.assertEqual((record['countryCode'], record['oem']), ('BE', 'Siemens Gamesa'))

    def test_original_reported_record_is_retained_for_audit_not_silently_relabelled(self):
        import json
        root = Path(__file__).resolve().parents[1]
        data = json.loads((root / 'dist/data/international.json').read_text(encoding='utf-8'))
        record = next(t for t in data['turbines'] if t['id'] == 'RIVM-BE-233')
        self.assertEqual((record['oem'], record['powerKw'], record['rotorDiameterM']), ('Senvion', 2000, 100))
        review = json.loads((root / 'dist/data/international-verification.json').read_text(encoding='utf-8'))
        self.assertEqual(review['records'][record['id']]['status'], 'disputed')


if __name__ == '__main__':
    unittest.main()
