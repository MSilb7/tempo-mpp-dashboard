from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from analytics import catalog, client_registry, mapping_audit as audit


class MappingAuditTests(unittest.TestCase):
    def test_registry_requires_matching_reviewed_citations(self):
        registry = client_registry.load_registry()
        evidence = catalog._json(audit.SOURCES.read_bytes())
        rows = audit.client_evidence(registry, evidence)
        self.assertEqual(len(rows), len(registry['entries']))
        for row in rows:
            self.assertEqual(row['decision']['key'], 'client:'+row['id'])
        registry['entries'][0]['label'] = 'Changed'
        with self.assertRaisesRegex(ValueError, 'Stale'):
            audit.client_evidence(registry, evidence)
        with self.assertRaisesRegex(ValueError, 'without reviewed'):
            audit.client_evidence(registry, dict(evidence, clients=[]))

    def test_commit_pins_content_and_line_ranges(self):
        body = b'first\nsecond\n'
        url = 'https://github.com/example/repo/blob/'+'a'*40+'/file.ts#L2'
        source = dict(url=url, sha256=catalog.sha(body), claim='Example', checked='2026-12-15')
        with TemporaryDirectory() as folder:
            archive = Path(folder)
            audit.verify_source(source, lambda _: body, archive)
            audit.verify_source(source, archive=archive)
            (archive/source['sha256']).write_bytes(b'edited')
            with self.assertRaises(ValueError):
                audit.verify_source(source, archive=archive)
        for bad in [url.replace('a'*40,'main'), url+'0', url.replace('#L2','#L2-L1')]:
            with self.assertRaises(ValueError):
                audit.verify_source(dict(source, url=bad), lambda _: body)

    def test_trace_preserves_raw_order_both_bases_and_inactive_matches(self):
        rows = [
            dict(id='z', name='Z', realm='same.test', status='active', serviceUrl='https://same.test/api'),
            dict(id='a', name='A', realm='same.test', status='maintenance'),
            dict(id='b', name='B', status='active'),
            dict(id='c', name='C', status='beta', realm='beta.test'),
        ]
        raw = catalog.canonical(dict(version=1, services=rows))
        with TemporaryDirectory() as folder:
            home = Path(folder)
            identifier = catalog.refresh(home, fetcher=lambda: raw)['candidateId']
            result = audit.service_evidence(home, identifier)
            self.assertFalse((home/'approved.json').exists())
            self.assertEqual(result['sourceSha256'], catalog.sha(raw))
            self.assertEqual(result['unmapped'][0]['pointer'], '/services/2')
            by_status = {d['decision']['status']: d for d in result['decisions']}
            self.assertEqual(by_status['unknown']['fingerprint'], catalog.fingerprint('beta.test'))
            matches = by_status['shared_gateway']['matches']
            self.assertEqual([(m['pointer'], m['field']) for m in matches],
                             [('/services/0','realm'),('/services/0','serviceUrl'),('/services/1','realm')])
            (home/'raw'/(catalog.sha(raw)+'.json')).write_bytes(raw+b' ')
            with self.assertRaisesRegex(ValueError, 'digest mismatch'):
                audit.service_evidence(home, identifier)

    def test_release_pins_and_ambiguous_public_labels(self):
        services = dict(snapshotSha256='snapshot', decisions=[
            dict(fingerprint=fp, decision=dict(label='Example', status='resolved'))
            for fp in ('one', 'two')])
        tools = dict(catalog=dict(snapshotSha256='snapshot'), services=[
            dict(id='service-1', label='Example', status='resolved'),
            dict(id='service-2', label='Unknown service', status='unknown')])
        release = dict(serviceAttribution=tools, clientServer=dict(registryDigest='reg', clients=[]))
        body = catalog.canonical(release)
        result = audit.release_evidence(body, services, [], 'reg')
        self.assertEqual(result['services'][0]['candidateFingerprints'], ['one', 'two'])
        self.assertEqual(result['services'][1]['candidateFingerprints'], [])
        with self.assertRaisesRegex(ValueError, 'digests'):
            audit.release_evidence(body, services, [], 'different')
        tools['services'][0]['label'] = 'Invented'
        with self.assertRaisesRegex(ValueError, 'catalog evidence'):
            audit.release_evidence(catalog.canonical(release), services, [], 'reg')
