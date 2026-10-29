"""Local preview; an optional browser API key is held only in process memory."""
import argparse
import getpass
import json
import os
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit


class Handler(SimpleHTTPRequestHandler):
    def do_GET(self):
        # Avoid exposing the local key through DNS rebinding or cross-origin fetch.
        if self.headers.get('Host', '').split(':')[0] not in {'localhost', '127.0.0.1'}:
            self.send_error(403)
            return
        if urlsplit(self.path).path == '/runtime-config.json':
            origin = self.headers.get('Origin')
            allowed = {f'http://localhost:{self.server.server_port}', f'http://127.0.0.1:{self.server.server_port}'}
            if origin and origin not in allowed:
                self.send_error(403)
                return
            data = json.dumps({'googleMapsKey': self.server.google_key}).encode()
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Cache-Control', 'no-store')
            self.send_header('Content-Length', str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return
        super().do_GET()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--port', type=int, default=5173)
    parser.add_argument('--prompt-key', action='store_true')
    args = parser.parse_args()
    key = getpass.getpass('Google Maps browser API key (hidden; kept in memory): ') if args.prompt_key else os.environ.get('GOOGLE_MAPS_API_KEY', '')
    directory = str(Path(__file__).resolve().parents[1] / 'dist')
    with ThreadingHTTPServer(('127.0.0.1', args.port), partial(Handler, directory=directory)) as server:
        server.google_key = key.strip()
        print(f'Turbine Guessr: http://localhost:{args.port}', flush=True)
        print('API key available to this local preview only.' if key else 'Use Host setup to connect Street View.', flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
