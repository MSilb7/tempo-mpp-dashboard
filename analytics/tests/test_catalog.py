import copy
from datetime import datetime, timedelta, timezone
import json
from io import StringIO
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import urllib.error

from analytics import catalog

NOW = datetime(2026, 1, 10, 12, tzinfo=timezone.utc)


def source(*services):
    return {'version': 1, 'services': list(services)}


def service(key='example', realm='api.example.test', **kwargs):
    return {'id': key, 'name': key.title(), 'realm': realm, 'status': 'active', **kwargs}


def body(payload):
    return json.dumps(payload).encode()


class CatalogTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.home = Path(self.temp.name)
        self.payload = source(service(), service('second', 'shared.example.test'),
                              service('third', 'shared.example.test'), service('missing', None),
                              service('retired', 'retired.example.test', status='retired'))

    def refresh(self, payload=None, when=NOW):
        return catalog.refresh(self.home, fetcher=lambda: body(payload or self.payload), observed_at=when)

    def approved(self, payload=None, when=NOW, expected=None):
        result = self.refresh(payload, when)
        return catalog.approve(self.home, result['candidateId'], expected_current=expected, as_of=when)

    def test_keccak_control_and_exact_realm_strings(self):
        # Independently documented Keccak-256 known-answer control; SHA3-256 is
        # not interchangeable with Ethereum Keccak-256.
        self.assertEqual(catalog.fingerprint('mpp'), '0xef1ed712f6f275f59baa')
        self.assertNotEqual(catalog.fingerprint('api.example.test'), catalog.fingerprint('API.example.test'))
        with self.assertRaises(ValueError):
            catalog.fingerprint('')

    def test_public_projection_resolution_and_shared_inactive_identity(self):
        snapshot = self.approved()
        self.assertEqual(catalog.resolve(snapshot, catalog.fingerprint('api.example.test')),
                         dict(key='service:example', label='Example', status='resolved'))
        self.assertEqual(catalog.resolve(snapshot, catalog.fingerprint('shared.example.test')),
                         dict(key='gateway:shared.example.test', label='Shared gateway: shared.example.test', status='shared_gateway'))
        for value in [None, 'bad', '0x'+'00'*10, catalog.fingerprint('retired.example.test')]:
            self.assertEqual(catalog.resolve(snapshot, value)['status'], 'unknown')
        self.assertEqual(snapshot['unmappedServices'], [{'id': 'missing', 'reason': 'missing_realm'}])
        changed = copy.deepcopy(self.payload)
        changed['services'][2]['status'] = 'retired'
        newer = self.approved(changed, NOW + timedelta(hours=1), snapshot['snapshotSha256'])
        self.assertEqual(catalog.resolve(newer, catalog.fingerprint('shared.example.test'))['status'], 'shared_gateway')

    def test_refresh_stages_without_promotion_and_reports_deltas(self):
        old = self.approved()
        approved_bytes = (self.home/'approved.json').read_bytes()
        changed = source(service(name='Renamed'), service('second', 'shared.example.test'),
                         service('new', 'new.example.test'))
        result = self.refresh(changed, NOW + timedelta(hours=1))
        self.assertEqual((self.home/'approved.json').read_bytes(), approved_bytes)
        self.assertEqual(result['expectedApproved'], old['snapshotSha256'])
        self.assertEqual(result['diff']['added'], ['new'])
        self.assertEqual(result['diff']['removed'], ['missing','retired','third'])
        self.assertEqual(result['diff']['changed'], [{'id': 'example', 'fields': ['name']}])
        transition = next(x for x in result['diff']['mappingTransitions'] if x['fingerprint'] == catalog.fingerprint('shared.example.test'))
        self.assertEqual((transition['before'], transition['after']), ('shared_gateway', 'resolved'))
        self.assertTrue(result['diff']['requiresReview'])
        self.assertEqual(catalog.load_catalog(self.home, as_of=NOW)['snapshotSha256'], old['snapshotSha256'])

    def test_expected_base_and_changed_candidate_rejected(self):
        first = self.approved()
        second = self.refresh(when=NOW + timedelta(hours=1))
        with self.assertRaisesRegex(ValueError, 'Approved catalog changed'):
            catalog.approve(self.home, second['candidateId'], expected_current=None, as_of=NOW + timedelta(hours=1))
        third = self.refresh(when=NOW + timedelta(hours=2))
        with self.assertRaisesRegex(ValueError, 'Candidate changed'):
            catalog.approve(self.home, second['candidateId'], expected_current=first['snapshotSha256'], as_of=NOW + timedelta(hours=2))
        loaded = catalog.approve(self.home, third['candidateId'], expected_current=first['snapshotSha256'], as_of=NOW + timedelta(hours=2))
        self.assertEqual(loaded['snapshotSha256'], third['candidateId'])
        # A lost response after the atomic promotion is safe to retry.
        self.assertEqual(catalog.approve(self.home, third['candidateId'], expected_current=first['snapshotSha256'], as_of=NOW + timedelta(hours=2)), loaded)

    def test_repeat_refresh_and_unchanged_content_remain_reviewable(self):
        first = self.refresh()
        second = self.refresh()
        self.assertEqual(first, second)
        self.assertEqual(len(list((self.home/'snapshots').glob('*.json'))), 1)
        self.approved()
        later = self.refresh(when=NOW + timedelta(days=1))
        self.assertFalse(later['diff']['requiresReview'])
        self.assertNotEqual(first['candidateId'], later['candidateId'])
        self.assertEqual(len(list((self.home/'raw').glob('*.json'))), 1)

    def test_stale_future_and_backward_observations(self):
        old = self.approved()
        catalog.load_catalog(self.home, as_of=NOW + timedelta(days=7))
        for when in [NOW - timedelta(seconds=1), NOW + timedelta(days=7, seconds=1)]:
            with self.assertRaisesRegex(ValueError, 'future-dated or stale'):
                catalog.load_catalog(self.home, as_of=when)
        with self.assertRaisesRegex(ValueError, 'backwards'):
            self.refresh(when=NOW - timedelta(hours=1))
        self.assertEqual(json.loads((self.home/'approved.json').read_bytes())['snapshotSha256'], old['snapshotSha256'])

    def test_failure_preserves_previous_approved_and_candidate(self):
        self.approved()
        approved = (self.home/'approved.json').read_bytes()
        candidate = (self.home/'candidate.json').read_bytes()
        for raw in [b'not-json', b'{"version":1,"services":[]}', b' '*(catalog.MAX_BYTES+1)]:
            with self.assertRaises(ValueError):
                catalog.refresh(self.home, fetcher=lambda: raw, observed_at=NOW + timedelta(hours=1))
            self.assertEqual((self.home/'approved.json').read_bytes(), approved)
            self.assertEqual((self.home/'candidate.json').read_bytes(), candidate)
            self.assertEqual(json.loads((self.home/'last-refresh.json').read_bytes())['status'], 'failed')

    def test_snapshot_and_source_tampering_rejected(self):
        snapshot = self.approved()
        raw_path = self.home/'raw'/(snapshot['sourceSha256']+'.json')
        raw = raw_path.read_bytes()
        raw_path.write_bytes(raw+b' ')
        with self.assertRaisesRegex(ValueError, 'source artifact digest'):
            catalog.load_catalog(self.home, as_of=NOW)
        raw_path.write_bytes(raw)
        normalized_path = self.home/'snapshots'/(snapshot['snapshotSha256']+'.json')
        normalized_path.write_bytes(normalized_path.read_bytes()+b' ')
        with self.assertRaisesRegex(ValueError, 'snapshot artifact digest'):
            catalog.load_catalog(self.home, as_of=NOW)

    def test_valid_digest_cannot_hide_forged_normalization(self):
        snapshot = self.approved()
        base = {key:snapshot[key] for key in catalog.BASE_FIELDS}
        base['entries'][0]['name'] = 'Forged'
        encoded = catalog.canonical(base)
        key = catalog.sha(encoded)
        (self.home/'snapshots'/(key+'.json')).write_bytes(encoded)
        (self.home/'approved.json').write_text(json.dumps(dict(schemaVersion=1,snapshotSha256=key)))
        with self.assertRaisesRegex(ValueError, 'saved public source'):
            catalog.load_catalog(self.home, as_of=NOW)

    def test_fail_closed_malformed_schema_and_explicit_missing_realm(self):
        bad = [None, {}, source(), {'version': True, 'services': [service()]},
               source(service(),service()), source(service(realm='bad realm')),
               source(service(name='<script>')), source(service(name='bad\nname')),
               source(service(name='x'*101)), source(service(key='../private')),
               source(service(status=None)), source(service(realm='https://user:password@host'))]
        for payload in bad:
            with self.subTest(payload=payload), self.assertRaises(ValueError):
                catalog.normalize_catalog(payload, NOW)
        row = service(); del row['realm']
        self.assertEqual(catalog.normalize_catalog(source(row), NOW)['unmappedServices'],
                         [{'id':'example','reason':'missing_realm'}])

    def test_public_source_http_is_bounded_anonymous_and_no_retry(self):
        class Response:
            status = 200
            def __enter__(self): return self
            def __exit__(self, *args): pass
            def read(self, limit):
                self.limit=limit
                return b'{}'
        response = Response()
        with patch('analytics.catalog.urllib.request.build_opener') as builder:
            builder.return_value.open.return_value=response
            self.assertEqual(catalog.fetch_public_catalog(), b'{}')
            request=builder.return_value.open.call_args.args[0]
            self.assertEqual(request.full_url,catalog.SOURCE)
            self.assertEqual(request.get_method(),'GET')
            self.assertEqual({key.lower() for key in request.headers},{'user-agent'})
            self.assertEqual(response.limit,catalog.MAX_BYTES+1)
            self.assertIsInstance(builder.call_args.args[0],catalog._NoRedirect)
        for code in [301,308,401,402,429]:
            with self.subTest(code=code), patch('analytics.catalog.urllib.request.build_opener') as builder:
                builder.return_value.open.side_effect=urllib.error.HTTPError(catalog.SOURCE,code,'PRIVATE CONTENT',None,None)
                with self.assertRaisesRegex(ValueError, f'HTTP {code}'):
                    catalog.fetch_public_catalog()
                builder.return_value.open.assert_called_once()

    def test_redirect_handler_does_not_follow_moved_catalog(self):
        self.assertIsNone(catalog._NoRedirect().redirect_request(
            None, None, 308, 'Permanent Redirect', {}, 'https://other.example/services'))
        self.assertEqual(catalog.SOURCE, 'https://mpp.dev/api/services')

    def test_cli_failure_is_concise_without_traceback(self):
        home = Path(catalog.__file__).resolve().parents[1]/'.local'/'synthetic-cli-test'
        with patch('sys.argv', ['catalog', '--home', str(home), 'refresh']), \
             patch('analytics.catalog.refresh', side_effect=ValueError('Public catalog HTTP 308; no authentication or payment attempted')), \
             patch('sys.stderr', new_callable=StringIO) as stderr:
            self.assertEqual(catalog.main(), 1)
        self.assertIn('Catalog stopped: Public catalog HTTP 308', stderr.getvalue())
        self.assertNotIn('Traceback', stderr.getvalue())

    def test_lock_and_duplicate_source_fields_fail_closed(self):
        with catalog._locked(self.home):
            with self.assertRaisesRegex(ValueError, 'busy'):
                self.refresh()
        raw = b'{"version":1,"version":1,"services":[]}'
        with self.assertRaisesRegex(ValueError, 'Invalid public catalog JSON'):
            catalog.refresh(self.home, fetcher=lambda: raw, observed_at=NOW)
        self.assertFalse((self.home/'approved.json').exists())

    def test_interrupted_artifact_creation_never_leaves_partial_target(self):
        target = self.home/'artifacts'/'synthetic.json'
        with patch('analytics.catalog.os.link', side_effect=OSError('simulated interruption')):
            with self.assertRaises(OSError): catalog._immutable(target, b'complete')
        self.assertFalse(target.exists())
        self.assertEqual(list(target.parent.iterdir()), [])
        catalog._immutable(target, b'complete')
        catalog._immutable(target, b'complete')
        self.assertEqual(target.read_bytes(), b'complete')
        with self.assertRaisesRegex(ValueError, 'Immutable'):
            catalog._immutable(target, b'different')
        self.assertEqual(target.read_bytes(), b'complete')

    def test_validate_detects_forged_fingerprint_and_extra_fields(self):
        original = catalog.normalize_catalog(self.payload,NOW)
        for mutate in [lambda s:s['entries'][0].update(fingerprint='0x'+'00'*10),
                       lambda s:s.update(private_job='SECRET'),
                       lambda s:s.update(unmappedServices=[])]:
            snapshot=copy.deepcopy(original);mutate(snapshot)
            with self.assertRaises(ValueError):catalog.validate_catalog(snapshot,as_of=NOW)
        with self.assertRaises(ValueError):
            catalog.validate_catalog(original|dict(snapshotSha256='0'*64,maxAgeDays=7),as_of=NOW)


if __name__ == '__main__':
    unittest.main()
