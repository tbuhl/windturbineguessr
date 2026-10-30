import importlib.util
import json
from pathlib import Path
import threading
import unittest
from functools import partial
from urllib.error import HTTPError
from urllib.request import Request, urlopen

spec = importlib.util.spec_from_file_location(
    'serve', Path(__file__).resolve().parents[1] / 'scripts/serve.py'
)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class ServerTests(unittest.TestCase):
    def test_second_server_cannot_share_an_active_port(self):
        with module.LocalServer(('127.0.0.1', 0), module.Handler) as first:
            with self.assertRaises(OSError):
                with module.LocalServer(first.server_address, module.Handler):
                    self.fail('A second server bound the same port')

    def test_shared_game_key_frozen_rounds_and_leaderboard_across_clients(self):
        class QuietHandler(module.Handler):
            def log_message(self, *args):
                pass

        with module.LocalServer(('127.0.0.1', 0), partial(QuietHandler, directory=str(module.DIST)), lan=True) as server:
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            base = f'http://127.0.0.1:{server.server_port}'

            def request(path, data=None, origin=None):
                headers = {'Content-Type': 'application/json'}
                if origin:
                    headers['Origin'] = origin
                req = Request(base + path, data=json.dumps(data).encode() if data is not None else None, headers=headers)
                with urlopen(req, timeout=3) as response:
                    self.assertEqual(response.headers['Cache-Control'], 'no-store')
                    return json.load(response)

            try:
                # Host configures once; a separate HTTP client receives the key.
                request('/runtime-config.json', {'googleMapsKey': 'test-browser-key'}, base)
                self.assertEqual(request('/runtime-config.json')['googleMapsKey'], 'test-browser-key')
                ids = list(server.turbine_ids)
                self.assertEqual(len(ids), 11261)
                self.assertEqual(len(server.quarantined_ids), 4511)
                scene = {'turbineId': ids[0], 'panoId': 'first', 'heading': 50, 'pitch': 5, 'zoom': 1, 'panoLat': 56, 'panoLng': 10, 'checked': True}
                with self.assertRaises(HTTPError) as disputed:
                    request('/api/rooms', {'code': 'UNVERIFIED', 'rounds': [{**scene, 'turbineId': 'RIVM-BE-233'}]}, base)
                self.assertEqual(disputed.exception.code, 400)
                with self.assertRaises(HTTPError) as unapproved:
                    request('/api/rooms', {'code': 'PENDING', 'rounds': [{**scene, 'checked': False}]}, base)
                self.assertEqual(unapproved.exception.code, 400)
                with self.assertRaises(HTTPError) as unpublished:
                    request('/api/rooms/PENDING')
                self.assertEqual(unpublished.exception.code, 404)
                original = request('/api/rooms', {'code': 'LUNCH', 'rounds': [scene]}, base)
                joined = request('/api/rooms/LUNCH')
                self.assertEqual(joined['rounds'], original['rounds'])
                replacement = {**scene, 'turbineId': ids[1], 'panoId': 'other'}
                unchanged = request('/api/rooms', {'code': 'LUNCH', 'rounds': [replacement]}, base)
                self.assertEqual(unchanged['id'], original['id'])
                self.assertEqual(unchanged['rounds'], [scene])
                self.assertEqual(original['roundSeconds'], 180)
                for invalid_time in [0, 29, 1801, True, '180', 60.5]:
                    with self.assertRaises(HTTPError):
                        request('/api/rooms', {'code': 'BADTIME', 'rounds': [scene], 'roundSeconds': invalid_time}, base)
                vestas = next(t for t in server.turbines.values() if t['oem'] == 'Vestas' and t['countryCode'] == 'DK')
                route = [{**scene, 'turbineId': vestas['id']}, {**scene, 'turbineId': next(t['id'] for t in server.turbines.values() if t['oem'] == 'Vestas' and t['id'] != vestas['id'])}]
                timed = request('/api/rooms', {'code': 'TIMED', 'rounds': route, 'roundSeconds': 90, 'oemFilter': 'Vestas'}, base)
                self.assertEqual(timed['roundSeconds'], 90)
                self.assertEqual(timed['oemFilter'], 'Vestas')
                unchanged_settings = request('/api/rooms', {'code': 'TIMED', 'rounds': route, 'roundSeconds': 300}, base)
                self.assertEqual(unchanged_settings['roundSeconds'], 90)
                self.assertEqual(unchanged_settings['oemFilter'], 'Vestas')
                for settings in [{'oemFilter': 'Enercon'}, {'scope': 'international'}]:
                    with self.assertRaises(HTTPError):
                        request('/api/rooms', {'code': 'WRONGPOOL', 'rounds': [{**scene, 'turbineId': vestas['id']}], **settings}, base)
                progress = {'playerId': 'LIVE', 'team': 'Live team', 'location': 0, 'knowledge': 0, 'completedRounds': 0, 'currentRound': 1, 'revision': 1}
                request('/api/rooms/TIMED/scores', progress, base)
                self.assertEqual(request('/api/rooms/TIMED')['scores'][0]['completedRounds'], 0)
                request('/api/rooms/TIMED/scores', {**progress, 'completedRounds': 1, 'currentRound': 2, 'location': 4200, 'knowledge': 3800, 'revision': 2}, base)
                self.assertTrue(request('/api/rooms/TIMED/scores', progress, base)['stale'])
                live = request('/api/rooms/TIMED')['scores'][0]
                self.assertEqual(live['location'], 4200)
                self.assertEqual(live['completedRounds'], 1)
                with self.assertRaises(HTTPError):
                    request('/api/rooms/TIMED/scores', {**progress, 'location': 1}, base)
                for player, score in [('A', 4000), ('B', 4500)]:
                    request('/api/rooms/LUNCH/scores', {'playerId': player, 'team': player, 'location': score, 'knowledge': 3000}, base)
                self.assertEqual(len(request('/api/rooms/LUNCH')['scores']), 2)
                request('/api/rooms/LUNCH/scores', {'playerId': 'A', 'team': 'A', 'location': 5000, 'knowledge': 5000}, base)
                self.assertEqual(len(request('/api/rooms/LUNCH')['scores']), 2)
                with self.assertRaises(HTTPError) as blocked:
                    request('/runtime-config.json', origin='https://unrelated.example')
                self.assertEqual(blocked.exception.code, 403)
                with self.assertRaises(HTTPError) as invalid:
                    request('/api/rooms/LUNCH/scores', {'playerId': 'A', 'team': 'A', 'location': 999999, 'knowledge': 0}, base)
                self.assertEqual(invalid.exception.code, 400)
                with self.assertRaises(HTTPError) as unknown:
                    request('/api/rooms/MISSING')
                self.assertEqual(unknown.exception.code, 404)
            finally:
                server.shutdown()
                thread.join(timeout=3)


if __name__ == '__main__':
    unittest.main()
