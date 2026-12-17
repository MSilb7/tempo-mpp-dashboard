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

class RandomizedTest(unittest.TestCase):
    def test_release_wide_parity(self):
        import subprocess
        from analytics.client_server import release_clients
        catalog = dict(entries=[], source='https://example.com', observedAt='2026-12-16',
                       snapshotSha256='a'*64, maxAgeDays=7, sourceSha256='b'*64)
        registry = production_registry(catalog)
        target = fingerprint('api.taskmarket.dev')
        values = ['one','two','repeat','repeat','tempo-cli','single',None,'zero']
        rows = [dict(clientFingerprint=('0x'+'0'*20 if v == 'zero' else fingerprint(v) if v else None),
                     serverFingerprint=target if i != 3 else fingerprint('another'),
                     payer='second' if i == 5 else 'first') for i,v in enumerate(values)]
        result = list(release_clients(rows, registry))
        self.assertEqual([r['status'] for _,r in result],
                         ['randomized','randomized','unknown','unknown','resolved','unknown','missing','missing'])
        self.assertTrue(all(p['clientFingerprint'] is None for p,_ in result[:2]))
        js = """import {randomizedIds} from './edge/project.mjs';
        import {readFileSync} from 'node:fs';
        const [rows,policy]=JSON.parse(readFileSync(0,'utf8'));
        console.log(JSON.stringify([...randomizedIds(rows,policy)]));"""
        inputs = [dict(fp=p['clientFingerprint'],server=p['serverFingerprint'],payer=p['payer']) for p in rows]
        output = subprocess.check_output(['node','--input-type=module','-e',js],
                    input=json.dumps([inputs,policy(catalog)]),text=True)
        self.assertEqual(json.loads(output),[fingerprint('one'),fingerprint('two')])
