import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location('import_turbines', Path(__file__).resolve().parents[1] / 'scripts/import_turbines.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class CoordinateTests(unittest.TestCase):
    def test_central_meridian_and_equator(self):
        self.assertEqual(module.utm32_to_wgs84(500000, 0), (0.0, 9.0))

    def test_denmark_reference(self):
        # Copenhagen city-centre control point, rounded to the metre.
        lat, lng = module.utm32_to_wgs84(724351, 6175804)
        self.assertAlmostEqual(lat, 55.6761, places=4)
        self.assertAlmostEqual(lng, 12.5683, places=4)


if __name__ == '__main__':
    unittest.main()
