import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from analytics.catalog import fingerprint, canonical, sha
from analytics.client_registry import load_registry, resolve_client
from analytics.edge_policy import policy
from analytics.reviewed import production_registry, service, DEFAULT


class ReviewedTest(unittest.TestCase):
    def setUp(self):
        self.catalog = dict(entries=[], source='https://example.com', observedAt='2026-12-16',
                            snapshotSha256='a'*64, maxAgeDays=7, sourceSha256='b'*64)

    def test_same_registry_both_paths(self):
        combined = production_registry(self.catalog)
        p = policy(self.catalog)
        self.assertEqual(p['registryDigest'], sha(canonical(combined)))
        self.assertEqual(p['historyRegistryDigest'], sha(canonical(load_registry())))
        self.assertNotEqual(p['registryDigest'], p['historyRegistryDigest'])
        for role, entries in combined['reviewed'].items():
            for fp, row in entries.items():
                self.assertEqual(fingerprint(row['literal']), fp)
                self.assertNotIn('*', row['label'])
                if role == 'client':
                    value = resolve_client(fp, combined)
                    self.assertEqual(value, p['clients'][fp])
                else:
                    value = service(self.catalog, fp, combined)
                    self.assertEqual(value, p['servers'][fp])
                self.assertEqual('*' in value['label'], row['confidence']=='probable')
                self.assertEqual(value['status']=='generic', row['confidence']=='generic')
        self.assertEqual(resolve_client(None, combined)['status'], 'missing')
        self.assertEqual(service(self.catalog, fingerprint('pyramid'), combined)['status'], 'unknown')
        self.assertEqual(resolve_client(fingerprint('tempo-cli'), load_registry())['status'], 'unknown')
        self.assertEqual(p['servers'][fingerprint('mercator.sh')]['label'], 'Mercator* (Probable)')

    def test_collisions_fail_closed(self):
        with TemporaryDirectory() as tmp:
            path = Path(tmp)/'fixture.json'
            data = json.loads(DEFAULT.read_text())
            data['entries'].append(dict(role='service',literal='mercator.sh',
                                        label='Other',confidence='probable'))
            path.write_text(json.dumps(data))
            with self.assertRaisesRegex(ValueError, 'FINGERPRINT CONFLICT'):
                production_registry(self.catalog,path)
        self.catalog['entries'] = [dict(id='other',name='Other',realm='pay.aisa.one',
            fingerprint=fingerprint('pay.aisa.one'),status='active')]
        with self.assertRaisesRegex(ValueError, 'FINGERPRINT CONFLICT'):
            policy(self.catalog)
