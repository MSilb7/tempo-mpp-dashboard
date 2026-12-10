"""Loopback-only dashboard: allowlisted assets and one minimized publication."""
import argparse
import io
import json
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parents[1]
ASSETS = {'/public-site/chart-format.mjs', '/', '/index.html', '/app.js', '/style.css', '/lib/dashboard-model.mjs', '/lib/dashboard-overview.mjs', '/lib/dashboard-charts.mjs', '/overview.css', '/data/demo.json'}


class PreviewHandler(SimpleHTTPRequestHandler):
    dashboard = None

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Referrer-Policy', 'no-referrer')
        self.send_header('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'")
        super().end_headers()

    def send_head(self):
        host = self.headers.get('Host', '')
        allowed = {f'127.0.0.1:{self.server.server_port}', f'localhost:{self.server.server_port}'}
        origin = self.headers.get('Origin')
        if host not in allowed or (origin and origin not in {'http://' + h for h in allowed}):
            self.send_error(403)
            return None
        path = unquote(urlsplit(self.path).path)
        if path == '/api/dashboard' and self.dashboard is not None:
            self.send_response(200)
            self.send_header('Content-Type', 'application/json; charset=utf-8')
            self.send_header('Content-Length', str(len(self.dashboard)))
            self.end_headers()
            return io.BytesIO(self.dashboard)
        if path not in ASSETS:
            self.send_error(404)
            return None
        return super().send_head()

    def log_message(self, *args):
        pass

    def list_directory(self, path):
        # Even if an asset is missing, never disclose repository/private names.
        self.send_error(404)
        return None


def make_server(payload, port=8000):
    if payload['schemaVersion'] != 1 or type(payload['synthetic']) is not bool:
        raise ValueError('Unsupported dashboard payload')
    class Handler(PreviewHandler):
        dashboard = json.dumps(payload, sort_keys=True).encode()
    return ThreadingHTTPServer(('127.0.0.1', port), Handler)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--warehouse', type=Path)
    parser.add_argument('--demo', choices=('acceptance', 'overview'), help='Synthetic scenario; defaults to overview without a warehouse')
    parser.add_argument('--private', action='store_true', help='Explicitly allow a live local publication')
    parser.add_argument('--port', type=int, default=8000)
    args = parser.parse_args()
    if args.warehouse and args.demo:
        parser.error('--demo cannot be combined with --warehouse')
    if args.warehouse:
        import sys
        sys.path.insert(0, str(ROOT))
        from analytics.dashboard import load_dashboard
        payload = load_dashboard(args.warehouse, args.private)
    else:
        if args.demo == 'acceptance':
            payload = json.loads((ROOT / 'data/dashboard-demo.json').read_text())
        else:
            import subprocess
            payload = json.loads(subprocess.check_output(['node', str(ROOT / 'scripts/overview-demo.mjs')], text=True))
        if payload['synthetic'] is not True:
            raise ValueError('Default fixture must be synthetic')
    server = make_server(payload, args.port)
    mode = 'Synthetic' if payload['synthetic'] else 'PRIVATE saved production sample'
    print(f'{mode}: http://127.0.0.1:{server.server_port} (frozen publication; restart to refresh)', flush=True)
    server.serve_forever()


if __name__ == '__main__':
    main()
