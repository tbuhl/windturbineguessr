import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location('ventodyne', Path(__file__).resolve().parents[1] / 'scripts/import_ventodyne.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class Land:
    def lookup(self, lng, lat):
        return 'BE', 'Belgium'


class VentodyneTests(unittest.TestCase):
    def test_explicit_fields_only_no_model_or_neighbour_filling(self):
        valid = {'id': 1, 'kind': 'node', 'source': 'osm', 'lat': 51.2, 'lng': 4.2,
                 'tags': {'manufacturer': 'Vestas', 'model': 'V80', 'power_kw': 2000, 'rotor_diameter_m': 80, 'status': 'operating'}}
        records = [valid]
        for i, change in enumerate([{'manufacturer': ''}, {'manufacturer': 'M4'}, {'power_kw': None}, {'rotor_diameter_m': None}, {'status': 'planned'}, {'power_raw': '2-3 MW'}, {'power_kw': 'about 2000'}, {'model': 'V52', 'rotor_diameter_m': 44}], 2):
            records.append({**valid, 'id': i, 'tags': {**valid['tags'], **change}})
        result, report = module.import_records(records, Land(), {})
        self.assertEqual(len(result), 1)
        self.assertEqual((result[0]['oem'], result[0]['powerKw'], result[0]['rotorDiameterM']), ('Vestas', 2000, 80))
        self.assertEqual(report['completeEligibleBeforeSampling'], 1)

    def test_family_names_are_not_used_to_invent_rotor_answers(self):
        self.assertFalse(module.rotor_conflict('Enercon', 'E-66 18.70', 70))
        self.assertFalse(module.rotor_conflict('Enercon', 'E-40 6.44', 44))
        self.assertTrue(module.rotor_conflict('Vestas', 'V52', 44))
        self.assertEqual(module.manufacturer('Siemens Gamesa Renewable Energy A/S'), 'Siemens Gamesa')
        self.assertEqual(module.manufacturer('Senvion Deutschland GmbH'), 'Senvion')
        self.assertIsNone(module.manufacturer('Unknown'))

    def test_reported_node_is_missing_required_attributes(self):
        node = {'id': 8841235537, 'kind': 'node', 'source': 'osm', 'lat': 51.240583, 'lng': 4.247445, 'tags': {'status': 'operating'}}
        result, _ = module.import_records([node], Land(), {})
        self.assertEqual(result, [])


if __name__ == '__main__':
    unittest.main()
