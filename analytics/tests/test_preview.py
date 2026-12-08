import unittest
from unittest.mock import patch
from http.server import SimpleHTTPRequestHandler
from scripts.preview import PreviewHandler
from types import SimpleNamespace


class PreviewTests(unittest.TestCase):
    def test_only_synthetic_assets_reach_file_handler(self):
        handler = object.__new__(PreviewHandler)
        handler.server = SimpleNamespace(server_port=8000)
        handler.headers = {'Host': '127.0.0.1:8000'}
        for path in ['/', '/index.html', '/app.js', '/style.css', '/overview.css', '/lib/dashboard-overview.mjs', '/lib/dashboard-charts.mjs', '/data/demo.json?cache=1']:
            handler.path = path
            with patch.object(SimpleHTTPRequestHandler, 'send_head', return_value='asset') as serve:
                self.assertEqual(handler.send_head(), 'asset')
                serve.assert_called_once()
        for path in ['/.local/live-analytics/latest.json', '/.env', '/.git/config',
                     '/scripts/overview-demo.mjs', '/docs/', '/data/', '/data/../.local/private.json', '/%2elocal/private.json']:
            handler.path = path
            with patch.object(handler, 'send_error') as error, patch.object(SimpleHTTPRequestHandler, 'send_head') as serve:
                handler.send_head()
                error.assert_called_once_with(404)
                serve.assert_not_called()

    def test_private_endpoint_and_host_boundaries(self):
        import json
        import threading
        import urllib.request
        import urllib.error
        from scripts.preview import make_server
        server = make_server({'schemaVersion': 1, 'synthetic': False, 'publication': 'test'}, 0)
        thread = threading.Thread(target=server.serve_forever, daemon=True); thread.start()
        url = 'http://127.0.0.1:' + str(server.server_port)
        try:
            with urllib.request.urlopen(url + '/api/dashboard') as response:
                self.assertFalse(json.load(response)['synthetic'])
                self.assertEqual(response.headers['Cache-Control'], 'no-store')
                self.assertIsNone(response.headers.get('Access-Control-Allow-Origin'))
            for path, headers, code in [('/.local/secret.json', {}, 404),
                ('/api/dashboard', {'Host':'attacker.example'}, 403),
                ('/api/dashboard', {'Origin':'https://attacker.example'}, 403),
                ('/api/dashboard/../../.git/config', {}, 404)]:
                with self.assertRaises(urllib.error.HTTPError) as caught:
                    urllib.request.urlopen(urllib.request.Request(url + path, headers=headers))
                self.assertEqual(caught.exception.code, code)
        finally:
            server.shutdown(); server.server_close(); thread.join()

    def test_missing_index_never_lists_private_directory_names(self):
        import tempfile
        import threading
        import urllib.request
        import urllib.error
        from pathlib import Path
        from scripts.preview import make_server
        with tempfile.TemporaryDirectory() as directory, patch('scripts.preview.ROOT', Path(directory)):
            (Path(directory)/'private-evidence-name').mkdir()
            server=make_server({'schemaVersion':1,'synthetic':True},0)
            thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
            try:
                with self.assertRaises(urllib.error.HTTPError) as caught:
                    urllib.request.urlopen(f'http://127.0.0.1:{server.server_port}/')
                self.assertEqual(caught.exception.code,404)
                self.assertNotIn(b'private-evidence-name',caught.exception.read())
            finally:
                server.shutdown();server.server_close();thread.join()
