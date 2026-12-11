import json
import threading
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from analytics.private_payers import PayerRankings
from scripts.preview import make_private_graph_server, make_server


class PrivatePayerTests(unittest.TestCase):
    def setUp(self):
        self.address = '0x' + 'b' * 40
        self.graph = dict(schemaVersion=5, synthetic=True, clientServer={'clients':[{'id':'unknown'},{'id':'client:other'}]},
                          serviceAttribution={'services':[{'id':'service-1'},{'id':'service-2'}]})
        fact = dict(date='2026-04-08', token='token', _client='unknown', _service='service-1',
                    payer='4217:' + self.address, _usdAmount='9007199254740993',
                    _valued=True, transaction='invented-tx')
        facts = [fact, dict(fact, date='2026-04-09', _usdAmount='7'),
                 dict(fact, _client='client:other', _usdAmount='1', transaction='other-tx'),
                 dict(fact, _service='service-2', _usdAmount='2'),
                 dict(fact, token='other-token', _usdAmount='0', _valued=False, transaction='unvalued-tx')]
        self.rankings = PayerRankings(self.graph, facts, {'token':'token-1','other-token':'token-2'})
        self.query = {'from':'2026-04-08','to':'2026-04-09','token':'token-1','kind':'clients',
                      'key':'unknown','client':'all','service':'service-1'}

    def test_scope_precision_and_exact_transaction_union(self):
        expected = dict(chainId='4217', address=self.address, amountAtomic='9007199254741000',
                        transactions=1, movements=2, unvaluedMovements=0)
        self.assertEqual(self.rankings.query(urlencode(self.query)), [expected])
        server_query = dict(self.query, kind='servers', key='service-1', client='unknown', token='all')
        self.assertEqual(self.rankings.query(urlencode(server_query)),
                         [dict(expected, transactions=2, movements=3, unvaluedMovements=1)])
        for bad in [dict(self.query, key='invented'), dict(self.query, to='2026-04-07'),
                    dict(self.query, client='client:other')]:
            with self.assertRaises(ValueError):
                self.rankings.query(urlencode(bad))

    def test_only_explicit_loopback_view_serves_payer_rows(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            page = '<body class="public-overview"></body>'
            (root / 'index.html').write_text(page)
            (root / 'public-site').mkdir()
            (root / 'public-site' / 'index.html').write_text(page)
            with patch('scripts.preview.ROOT', root):
                self.check_http_boundaries()

    def check_http_boundaries(self):
        path = '/api/private/payer-rankings?' + urlencode(self.query)
        for private in (False, True):
            server = make_private_graph_server(self.graph, self.rankings, 0) if private else make_server(
                {'schemaVersion':1,'synthetic':True}, 0)
            worker = threading.Thread(target=server.serve_forever, daemon=True)
            worker.start()
            try:
                root = f'http://127.0.0.1:{server.server_port}'
                with urlopen(root + '/') as response:
                    self.assertEqual(b'data-private-payers' in response.read(), private)
                if private:
                    with urlopen(root + '/public-data.json') as response:
                        self.assertNotIn(self.address.encode(), response.read())
                    with urlopen(root + path) as response:
                        self.assertEqual(response.headers['Cache-Control'], 'no-store')
                        self.assertEqual(json.load(response)[0]['address'], self.address)
                    with self.assertRaises(HTTPError) as denied:
                        urlopen(Request(root + path, headers={'Sec-Fetch-Site':'cross-site'}))
                    self.assertEqual(denied.exception.code, 403)
                else:
                    with self.assertRaises(HTTPError) as denied:
                        urlopen(root + path)
                    self.assertEqual(denied.exception.code, 404)
            finally:
                server.shutdown()
                server.server_close()
                worker.join()
