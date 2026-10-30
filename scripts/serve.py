"""Local preview; an optional browser API key is held only in process memory."""
import argparse
import getpass
import ipaddress
import json
import math
import os
import re
import socket
import threading
import unicodedata
import uuid
from datetime import datetime, timezone
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

DIST = Path(__file__).resolve().parents[1] / 'dist'


def normalize_oem(value):
    name = re.sub(r'\s+(gmbh|b\.?v\.?|a/s|a\.?s\.?|ag|ltd|inc)\.?$', '', str(value).strip(), flags=re.I)
    name = re.sub(r'[^a-z0-9]', '', unicodedata.normalize('NFKD', name).encode('ascii', 'ignore').decode().lower())
    return {'gewind': 'ge', 'geenergy': 'ge', 'generalelectric': 'ge', 'gevernova': 'ge', 'siemensgamesarenewableenergy': 'siemensgamesa', 'sgre': 'siemensgamesa', 'mhivestasoffshorewind': 'mhivestas'}.get(name, name)


def lan_addresses():
    try:
        return sorted({a for a in socket.gethostbyname_ex(socket.gethostname())[2] if not a.startswith(('127.', '169.254.'))})
    except OSError:
        return []


def independently_verified(turbine, verification):
    review = verification.get('records', {}).get(turbine['id'], {})
    if review.get('status') != 'verified' or not review.get('reviewedAt') or not review.get('note'):
        return False
    for field in ('oem', 'powerKw', 'rotorDiameterM', 'lat', 'lng'):
        check = review.get('checks', {}).get(field, {})
        if check.get('value') != turbine.get(field) or not str(check.get('sourceUrl', '')).startswith('https://'):
            return False
        host = urlsplit(check['sourceUrl']).hostname or ''
        domain = {'rivm': 'rivm.nl', 'uswtdb': 'usgs.gov'}.get(turbine.get('sourceKey'))
        if domain and (host == domain or host.endswith('.' + domain)):
            return False
    return True


def documented_ventodyne(t, feed):
    if feed.get('admissionPolicy') != 'complete-explicit-operating-v1' or t.get('sourceKey') != 'ventodyne' or t.get('sourceStatus') != 'operating':
        return False
    if not isinstance(t.get('id'), str) or not t['id'].startswith('VTM-') or not t.get('sourceId') or t.get('upstream') not in {'osm', 'mastr', 'uswtdb', 'vindbrukskollen', 'georisques', 'canada'} or not isinstance(t.get('sourceOem'), str) or not t['sourceOem'].strip() or not isinstance(t.get('oem'), str) or not t['oem'].strip() or t.get('countryCode') == 'DK':
        return False
    if str(t['oem']).strip().lower() in {'unknown', 'ukendt', 'sonstige', 'n/a', '-9999', 'none'}:
        return False
    for field, lower, upper in [('powerKw', 100, 15000), ('rotorDiameterM', 5.000001, 250), ('lat', -90, 90), ('lng', -180, 180)]:
        value = t.get(field)
        if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value) or not lower <= value <= upper:
            return False
    return t.get('sourcePowerKw') == t['powerKw'] and t.get('sourceRotorDiameterM') == t['rotorDiameterM']


class LocalServer(ThreadingHTTPServer):
    # Python's default address reuse can permit multiple Windows listeners on
    # one port, sending browser requests to a stale preview instead of this app.
    allow_reuse_address = False

    def __init__(self, *args, lan=False, **kwargs):
        self.lan = lan
        self.google_key = ''
        self.rooms = {}
        self.room_lock = threading.RLock()
        register = json.loads((DIST / 'data/turbines.json').read_text(encoding='utf-8'))
        international = json.loads((DIST / 'data/international.json').read_text(encoding='utf-8'))
        verification = json.loads((DIST / 'data/international-verification.json').read_text(encoding='utf-8'))
        verified_international = [t for t in international['turbines'] if independently_verified(t, verification)]
        ventodyne = json.loads((DIST / 'data/ventodyne.json').read_text(encoding='utf-8'))
        documented = [t for t in ventodyne['turbines'] if documented_ventodyne(t, ventodyne)]
        self.turbine_ids = {t['id'] for t in register['turbines'] + verified_international + documented}
        self.turbines = {t['id']: dict(t, countryCode=t.get('countryCode', 'DK')) for t in register['turbines'] + verified_international + documented}
        self.quarantined_ids = {t['id'] for t in international['turbines']} - self.turbine_ids
        super().__init__(*args, **kwargs)

    def server_bind(self):
        if os.name == 'nt':
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()


class Handler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def allowed_request(self):
        try:
            host_header = self.headers.get('Host', '')
            host = urlsplit('//' + host_header).hostname
            allowed = host in {'localhost', '127.0.0.1'}
            if self.server.lan and not allowed:
                allowed = ipaddress.ip_address(host).is_private
            origin = self.headers.get('Origin')
            return allowed and (not origin or origin == 'http://' + host_header)
        except (ValueError, TypeError):
            return False

    def json_response(self, data, status=200):
        body = json.dumps(data, ensure_ascii=False).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if not self.allowed_request():
            self.json_response({'error': 'Use this game server URL directly.'}, 403)
            return
        path = urlsplit(self.path).path
        if path == '/runtime-config.json':
            base_url = 'http://' + self.headers['Host']
            if self.server.lan and urlsplit(base_url).hostname in {'localhost', '127.0.0.1'}:
                addresses = lan_addresses()
                if addresses:
                    base_url = f'http://{addresses[0]}:{self.server.server_port}'
            self.json_response({'googleMapsKey': self.server.google_key, 'roomSupport': True, 'lan': self.server.lan, 'joinBaseUrl': base_url})
            return
        if path.startswith('/api/rooms/'):
            code = unquote(path[len('/api/rooms/'):])
            with self.server.room_lock:
                room = self.server.rooms.get(code)
                self.json_response(room if room else {'error': 'Game not found. Ask the host to start it first.'}, 200 if room else 404)
            return
        super().do_GET()

    def do_POST(self):
        if not self.allowed_request():
            self.json_response({'error': 'Cross-origin requests are not allowed.'}, 403)
            return
        try:
            length = int(self.headers.get('Content-Length', '0'))
            if not 0 < length <= 100000:
                raise ValueError('Request body must be 1–100,000 bytes.')
            data = json.loads(self.rfile.read(length))
            if not isinstance(data, dict):
                raise ValueError('Expected a JSON object.')
            path = urlsplit(self.path).path
            if path == '/runtime-config.json':
                key = data.get('googleMapsKey')
                if not isinstance(key, str) or not 1 <= len(key.strip()) <= 300:
                    raise ValueError('Enter a valid browser API key.')
                self.server.google_key = key.strip()
                self.json_response({'configured': True})
                return
            if path == '/api/rooms':
                code = data.get('code', '')
                if not isinstance(code, str) or not re.fullmatch(r'[A-Z0-9_-]{1,40}', code):
                    raise ValueError('Use a game code with letters, numbers, hyphens or underscores.')
                scope = data.get('scope', 'world')
                if scope not in {'world', 'DK', 'international'}:
                    raise ValueError('Choose World, Denmark or International.')
                round_seconds = data.get('roundSeconds', 180)
                if type(round_seconds) is not int or not 30 <= round_seconds <= 1800:
                    raise ValueError('Round time must be between 30 seconds and 30 minutes.')
                oem_filter = data.get('oemFilter', '')
                if not isinstance(oem_filter, str) or len(oem_filter) > 100:
                    raise ValueError('Invalid OEM filter.')
                rounds = data.get('rounds')
                if not isinstance(rounds, list) or not 1 <= len(rounds) <= 5:
                    raise ValueError('A game needs 1–5 rounds.')
                seen = set()
                for scene in rounds:
                    if isinstance(scene, dict) and scene.get('turbineId') in self.server.quarantined_ids:
                        raise ValueError('International turbine has not passed independent data verification. Use Denmark.')
                    if not isinstance(scene, dict) or scene.get('turbineId') not in self.server.turbine_ids:
                        raise ValueError('Unknown turbine in round list.')
                    turbine = self.server.turbines[scene['turbineId']]
                    if oem_filter and normalize_oem(turbine['oem']) != normalize_oem(oem_filter):
                        raise ValueError('Turbine does not match the chosen OEM.')
                    if (scope == 'DK' and turbine['countryCode'] != 'DK') or (scope == 'international' and turbine['countryCode'] == 'DK'):
                        raise ValueError('Turbine is outside the chosen location pool.')
                    if scene['turbineId'] in seen:
                        raise ValueError('A turbine cannot appear twice.')
                    seen.add(scene['turbineId'])
                    if scene.get('checked') is not True:
                        raise ValueError('The host must approve every location before starting the game.')
                    if not isinstance(scene.get('panoId'), str) or not 1 <= len(scene['panoId']) <= 300:
                        raise ValueError('Missing panorama reference.')
                    for key, limit in [('heading', 360), ('pitch', 90), ('zoom', 5), ('panoLat', 90), ('panoLng', 180)]:
                        value = scene.get(key)
                        if value is None and key in {'panoLat', 'panoLng'}:
                            continue
                        if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value) or abs(value) > limit or (key == 'zoom' and value < 0):
                            raise ValueError('Invalid panorama camera settings.')
                with self.server.room_lock:
                    if code not in self.server.rooms:
                        self.server.rooms[code] = {'code': code, 'id': uuid.uuid4().hex, 'version': 1, 'scope': scope, 'roundSeconds': round_seconds, 'oemFilter': oem_filter, 'rounds': rounds,
                                                   'createdAt': datetime.now(timezone.utc).isoformat(), 'scores': []}
                    # Existing games are immutable. Setup edits never replace a
                    # round list already being used by participants.
                    self.json_response(self.server.rooms[code])
                return
            if path.startswith('/api/rooms/') and path.endswith('/scores'):
                code = unquote(path[len('/api/rooms/'):-len('/scores')])
                with self.server.room_lock:
                    room = self.server.rooms.get(code)
                    if not room:
                        self.json_response({'error': 'This game no longer exists. The host may have restarted the server.'}, 404)
                        return
                    if not isinstance(data.get('playerId'), str) or len(data['playerId']) > 80 or not data['playerId']:
                        raise ValueError('Missing participant ID.')
                    if not isinstance(data.get('team'), str) or not 1 <= len(data['team']) <= 30:
                        raise ValueError('Enter a team name of up to 30 characters.')
                    completed = data.get('completedRounds', len(room['rounds']))
                    if type(completed) is not int or not 0 <= completed <= len(room['rounds']):
                        raise ValueError('Invalid completed round count.')
                    current_round = data.get('currentRound', None)
                    if current_round is not None and (type(current_round) is not int or current_round != completed + 1 or current_round > len(room['rounds'])):
                        raise ValueError('Invalid current round.')
                    revision = data.get('revision', 0)
                    if type(revision) is not int or revision < 0:
                        raise ValueError('Invalid score revision.')
                    maximum = completed * 5000
                    for key in ('location', 'knowledge'):
                        if type(data.get(key)) is not int or not 0 <= data[key] <= maximum:
                            raise ValueError('Score outside this game’s range.')
                    entry = {k: data[k] for k in ('playerId', 'team', 'location', 'knowledge')}
                    entry.update({'mode': 'street', 'rounds': len(room['rounds']), 'completedRounds': completed, 'currentRound': current_round, 'revision': revision, 'seed': code, 'date': datetime.now(timezone.utc).isoformat()})
                    previous = next((s for s in room['scores'] if s['playerId'] == entry['playerId']), None)
                    if previous and (completed < previous['completedRounds'] or revision < previous['revision']):
                        self.json_response({'saved': False, 'stale': True})
                        return
                    room['scores'] = [s for s in room['scores'] if s['playerId'] != entry['playerId']] + [entry]
                    self.json_response({'saved': True})
                return
            self.json_response({'error': 'Endpoint not found.'}, 404)
        except (ValueError, TypeError, KeyError) as error:
            self.json_response({'error': str(error)}, 400)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--port', type=int, default=5173)
    parser.add_argument('--prompt-key', action='store_true')
    parser.add_argument('--lan', action='store_true', help='Allow participants on your local network to join this server')
    args = parser.parse_args()
    key = getpass.getpass('Google Maps browser API key (hidden; kept in memory): ') if args.prompt_key else os.environ.get('GOOGLE_MAPS_API_KEY', '')
    directory = str(DIST)
    try:
        server = LocalServer(('0.0.0.0' if args.lan else '127.0.0.1', args.port), partial(Handler, directory=directory), lan=args.lan)
    except OSError as error:
        if error.errno in {48, 98, 10013, 10048} or getattr(error, 'winerror', None) in {10013, 10048}:
            parser.exit(1, f'Port {args.port} is already in use. Stop the other server with Ctrl+C, or choose --port {args.port + 1}.\n')
        raise
    with server:
        server.google_key = key.strip()
        print(f'Turbine Guessr: http://localhost:{server.server_port}', flush=True)
        if args.lan:
            for address in lan_addresses():
                print(f'Participants: http://{address}:{server.server_port}', flush=True)
            print('All devices must use the same Participants URL and game code.', flush=True)
        print('API key available to this local preview only.' if key else 'Use Host setup to connect Street View.', flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
