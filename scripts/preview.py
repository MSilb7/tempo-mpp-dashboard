"""Loopback-only dashboard: allowlisted assets and one minimized publication."""
import argparse
import io
import json
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parents[1]
GRAPH_ASSETS = {
    '/': 'public-site/index.html', '/index.html': 'public-site/index.html',
    '/app.js': 'public-site/app.js', '/style.css': 'overview.css',
    '/client-server.mjs': 'public-site/client-server.mjs',
    '/chart-format.mjs': 'public-site/chart-format.mjs',
}
ASSETS = {'/public-site/chart-format.mjs', '/', '/index.html', '/app.js', '/style.css', '/lib/dashboard-model.mjs', '/lib/dashboard-overview.mjs', '/lib/dashboard-charts.mjs', '/overview.css', '/data/demo.json'}


class PreviewHandler(SimpleHTTPRequestHandler):
    dashboard = None
    public_graph = None
    payer_rankings = None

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
        url = urlsplit(self.path)
        path = unquote(url.path)
        if self.public_graph is not None:
            if path == '/public-data.json':
                return self.send_bytes(self.public_graph, 'application/json; charset=utf-8')
            if path == '/api/private/payer-rankings':
                if self.headers.get('Sec-Fetch-Site') not in (None, 'none', 'same-origin'):
                    self.send_error(403)
                    return None
                try:
                    rows = self.payer_rankings.query(url.query)
                except ValueError:
                    self.send_error(400, 'Invalid or unsupported payer ranking selection')
                    return None
                return self.send_bytes(json.dumps(rows).encode(), 'application/json; charset=utf-8')
            if path in ('/', '/index.html'):
                try:
                    html = (ROOT / GRAPH_ASSETS[path]).read_bytes()
                except FileNotFoundError:
                    self.send_error(404)
                    return None
                html = html.replace(b'<body class="public-overview">', b'<body class="public-overview" data-private-payers>')
                return self.send_bytes(html, 'text/html; charset=utf-8')
        elif path == '/api/dashboard' and self.dashboard is not None:
            return self.send_bytes(self.dashboard, 'application/json; charset=utf-8')
        assets = GRAPH_ASSETS if self.public_graph is not None else ASSETS
        if path not in assets:
            self.send_error(404)
            return None
        return super().send_head()

    def send_bytes(self, data, content_type):
        self.send_response(200)
        self.send_header('Content-Type', content_type)
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        return io.BytesIO(data)

    def translate_path(self, path):
        if self.public_graph is not None:
            return str(ROOT / GRAPH_ASSETS[unquote(urlsplit(path).path)])
        return super().translate_path(path)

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


def make_private_graph_server(graph, rankings, port=8000):
    class Handler(PreviewHandler):
        public_graph = json.dumps(graph, sort_keys=True).encode()
        payer_rankings = rankings

    return ThreadingHTTPServer(('127.0.0.1', port), Handler)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--warehouse', type=Path)
    parser.add_argument('--demo', choices=('acceptance', 'overview'), help='Synthetic scenario; defaults to overview without a warehouse')
    parser.add_argument('--private', action='store_true', help='Explicitly allow a live local publication')
    parser.add_argument('--app-tool', action='store_true', help='Show the private app/tool dashboard with payer rankings')
    parser.add_argument('--catalog-home', type=Path, help='Reviewed public catalog used for app/tool attribution')
    parser.add_argument('--port', type=int, default=8000)
    args = parser.parse_args()
    if args.app_tool:
        if not (args.warehouse and args.private and args.catalog_home) or args.demo:
            parser.error('--app-tool requires --private, --warehouse, and --catalog-home')
        import sys
        sys.path.insert(0, str(ROOT))
        from analytics.private_payers import load_private_graph
        graph, rankings = load_private_graph(args.warehouse, args.catalog_home)
        with make_private_graph_server(graph, rankings, args.port) as server:
            print(f'PRIVATE app/tool view: http://127.0.0.1:{server.server_port} (loopback only)', flush=True)
            server.serve_forever()
        return
    if args.catalog_home:
        parser.error('--catalog-home requires --app-tool')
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
