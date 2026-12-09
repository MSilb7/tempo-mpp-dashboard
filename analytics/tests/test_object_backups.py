"""Synthetic object backup acceptance; fake S3 and SDK Stubber never use network."""
import io
import json
import os
from pathlib import Path
import shutil
import tempfile
import unittest
from unittest.mock import patch

from analytics import object_backups as objects
from analytics import recovery
from analytics.workflow import init_demo, enqueue, resume, connect
from analytics.tests.test_labels import LABEL


class NoSuchKey(Exception):
    response = {'Error':{'Code':'NoSuchKey'}}


class FakeS3:
    def __init__(self):
        self.objects = {}
        self.calls = []
        self.fail_put = None
        self.corrupt_put = False

    def get_object(self, **args):
        self.calls.append(('get', args['Key']))
        if args['Key'] not in self.objects:
            raise NoSuchKey()
        # Deliberately false metadata; acceptance must hash the actual body.
        return {'Body':io.BytesIO(self.objects[args['Key']]), 'ContentLength':0, 'ETag':'not-a-sha'}

    def put_object(self, **args):
        self.calls.append(('put', args['Key']))
        if self.fail_put == args['Key']:
            raise RuntimeError('synthetic credential URL must not escape')
        value = args['Body'].read()
        if len(value) != args['ContentLength']:
            raise RuntimeError('length mismatch')
        self.objects[args['Key']] = value + b'x' if self.corrupt_put else value
        return {'ETag':'not-a-sha'}


def store(client, cap=100):
    return objects.R2Store(client, 'synthetic-backups', cap)


class ObjectBackupsTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temporary = tempfile.TemporaryDirectory()
        cls.root = Path(cls.temporary.name).resolve()
        cls.home = cls.root/'source'
        init_demo(cls.home)
        enqueue(cls.home, LABEL)
        cls.bundle = cls.root/'bundle'
        cls.record = recovery.backup(cls.home, cls.bundle)
        cls.sha = cls.record['manifestSha256']
        cls.manifest = (cls.bundle/'manifest.json').read_bytes()

    @classmethod
    def tearDownClass(cls):
        cls.temporary.cleanup()

    def prepared(self):
        client = FakeS3()
        objects.upload(self.bundle, self.sha, store(client))
        return client

    def test_plan_and_complete_restore_resume_preserve_state_and_publication(self):
        with patch.object(objects.R2Store, 'from_environment', side_effect=AssertionError('no remote setup')):
            info = objects.plan(self.bundle, self.sha)
        self.assertFalse(info['remoteExecuted'])
        self.assertEqual(info['uploadMaxRequests'], 3*info['objects'])
        client = self.prepared()
        puts = [key for action,key in client.calls if action == 'put']
        self.assertEqual(puts[-1], objects.manifest_key(self.sha))
        self.assertEqual(len(puts), info['objects'])
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory).resolve(); downloaded=root/'download'; home=root/'restored'
            result = objects.download(downloaded, self.sha, store(client))
            self.assertEqual(result['requests'], info['downloadMaxRequests'])
            self.assertEqual((downloaded/'manifest.json').read_bytes(), self.manifest)
            recovery.restore(downloaded, home, self.sha)
            self.assertEqual((home/'latest.json').read_bytes(), (self.home/'latest.json').read_bytes())
            with connect(home) as db:
                self.assertEqual(db.execute('SELECT status FROM raw.label_changes').fetchone()[0], 'pending')
            resume(home)
            publication = json.loads((home/'latest.json').read_text())
            self.assertEqual([r['amount_atomic'] for r in publication['daily'] if r['category']=='web_search'], ['200','300'])
            self.assertIsNone(resume(home))

    def test_rerun_and_overlap_skip_puts_but_reverify_every_object(self):
        client = self.prepared(); client.calls.clear()
        result = objects.upload(self.bundle, self.sha, store(client))
        self.assertEqual(result['requests'], objects.plan(self.bundle,self.sha)['objects'])
        self.assertTrue(all(action=='get' for action,_ in client.calls))
        # Another manifest shares all file objects; it must publish only itself.
        with tempfile.TemporaryDirectory() as directory:
            bundle=Path(directory).resolve()/'bundle';shutil.copytree(self.bundle,bundle)
            record=json.loads(self.manifest);record['createdAt']='2026-01-01T00:00:00+00:00'
            body=(json.dumps(record,sort_keys=True)+'\n').encode();(bundle/'manifest.json').write_bytes(body)
            identifier=recovery.digest(body);client.calls.clear()
            objects.upload(bundle,identifier,store(client))
            self.assertEqual([key for action,key in client.calls if action=='put'],[objects.manifest_key(identifier)])
            self.assertIn(objects.manifest_key(self.sha),client.objects)

    def test_interruption_and_request_budget_never_complete_then_resume(self):
        client=FakeS3()
        with self.assertRaisesRegex(ValueError,'budget'):
            objects.upload(self.bundle,self.sha,store(client,2))
        self.assertEqual(len(client.calls),2)
        self.assertNotIn(objects.manifest_key(self.sha),client.objects)
        saved=dict(client.objects)
        objects.upload(self.bundle,self.sha,store(client))
        for key,value in saved.items():self.assertEqual(client.objects[key],value)
        self.assertIn(objects.manifest_key(self.sha),client.objects)
        corrupt=FakeS3();corrupt.corrupt_put=True
        with self.assertRaisesRegex(ValueError,'byte budget'):
            objects.upload(self.bundle,self.sha,store(corrupt))
        self.assertNotIn(objects.manifest_key(self.sha),corrupt.objects)

    def test_missing_corrupt_truncated_oversized_objects_leave_no_destination(self):
        client=self.prepared();key=objects.object_key(self.record['files'][0]['sha256']);original=client.objects[key]
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory).resolve()
            for index, replacement in enumerate((None, b'x'*len(original), original[:-1],original+b'x')):
                with self.subTest(index=index):
                    if replacement is None:client.objects.pop(key,None)
                    else:client.objects[key]=replacement
                    target=root/str(index)
                    with self.assertRaises((ValueError,objects.MissingObject)):
                        objects.download(target,self.sha,store(client))
                    self.assertFalse(target.exists())
                    self.assertFalse(list(root.glob('.recovery-stage-*')))
            client.objects[key]=original
            with self.assertRaisesRegex(ValueError,'budget'):
                objects.download(root/'capped',self.sha,store(client,1))
            self.assertFalse((root/'capped').exists())

    def test_corrupt_existing_object_is_never_overwritten(self):
        client=self.prepared();key=objects.object_key(self.record['files'][0]['sha256'])
        client.objects[key]=b'wrong';client.calls.clear()
        with self.assertRaises(ValueError):objects.upload(self.bundle,self.sha,store(client))
        self.assertFalse(any(action=='put' for action,_ in client.calls))
        self.assertEqual(client.objects[key],b'wrong')

    def test_manifest_validation_precedes_file_requests_and_database_access(self):
        for kind in ('path','producer','size','duplicate','total','oversize','hash'):
            with self.subTest(kind=kind), tempfile.TemporaryDirectory() as directory:
                record=json.loads(self.manifest)
                if kind=='path':record['files'][0]['path']='../escape'
                if kind=='producer':record['producer']['duckdb']='0.0.0'
                if kind=='size':record['files'][0]['bytes']=-1
                if kind=='duplicate':record['files'].append(record['files'][0])
                if kind=='total':record['totalBytes']=True
                body=json.dumps(record).encode()
                if kind=='oversize':body=b'x'*(objects.MANIFEST_LIMIT+1)
                digest=recovery.digest(body)
                if kind=='hash':digest='0'*64
                client=FakeS3();client.objects[objects.manifest_key(digest)]=body
                with patch('analytics.recovery.duckdb.connect') as opened:
                    with self.assertRaises(ValueError):objects.download(Path(directory).resolve()/'target',digest,store(client))
                    opened.assert_not_called()
                self.assertEqual(len(client.calls),1)

    def test_no_overwrite_symlink_local_tamper_and_remote_opt_in(self):
        client=self.prepared()
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory).resolve();target=root/'exists';target.mkdir()
            client.calls.clear()
            with self.assertRaisesRegex(ValueError,'already exists'):objects.download(target,self.sha,store(client))
            self.assertEqual(client.calls,[])
            link=root/'link';link.symlink_to(root,target_is_directory=True)
            with self.assertRaisesRegex(ValueError,'Symlink'):objects.download(link/'new',self.sha,store(client))
            bad=root/'bad';shutil.copytree(self.bundle,bad);(bad/'data/latest.json').write_text('{}')
            with self.assertRaises(ValueError):objects.upload(bad,self.sha,store(client))
            self.assertEqual(client.calls,[])
        with patch.object(objects.R2Store,'from_environment') as created, patch('sys.stderr',new_callable=io.StringIO) as errors:
            self.assertEqual(objects.main(['upload','--bundle',str(self.bundle),'--manifest-sha',self.sha,
                '--account-id','a'*32,'--bucket','synthetic-backups','--max-requests','100']),1)
            created.assert_not_called()
            self.assertNotIn(str(self.bundle),errors.getvalue())

    def test_adapter_errors_count_attempts_and_do_not_leak_sdk_details(self):
        client=FakeS3();key=objects.object_key('0'*64);client.fail_put=key;bounded=store(client,1)
        with self.assertRaisesRegex(ValueError,'R2 request failed') as caught:bounded.put(key,io.BytesIO(b'a'),1)
        self.assertNotIn('credential URL',str(caught.exception))
        self.assertEqual(bounded.requests,1)
        with self.assertRaisesRegex(ValueError,'budget'):bounded.get(key)
        self.assertEqual(len(client.calls),1)
        with patch.dict(os.environ,{'AWS_ACCESS_KEY_ID':'ambient','AWS_SECRET_ACCESS_KEY':'ambient'},clear=True):
            with self.assertRaisesRegex(ValueError,'Dedicated'):
                objects.R2Store.from_environment('a'*32,'synthetic-backups',10)
        for cap in (True,0,-1,1000000):
            with self.assertRaises(ValueError):store(client,cap)


class R2SDKTests(unittest.TestCase):
    def test_pinned_sdk_configuration_stubber_and_wire_retry_guard(self):
        try:
            from botocore.stub import Stubber
        except ImportError:
            self.skipTest('R2 SDK optional locally; required by requirements-cloud container gate')
        with patch.dict(os.environ,{'TEMPO_R2_ACCESS_KEY_ID':'synthetic-key',
              'TEMPO_R2_SECRET_ACCESS_KEY':'synthetic-secret',
              'AWS_ENDPOINT_URL':'https://not-the-r2-endpoint.invalid'},clear=True):
            remote=objects.R2Store.from_environment('a'*32,'synthetic-backups',4)
        self.assertEqual(remote.client.meta.endpoint_url,'https://'+'a'*32+'.r2.cloudflarestorage.com')
        self.assertEqual(remote.client.meta.config.retries['total_max_attempts'],1)
        self.assertEqual(remote.client.meta.config.proxies,{})
        self.assertEqual(remote.client.meta.config.s3['addressing_style'],'path')
        key=objects.object_key('0'*64)
        with Stubber(remote.client) as stub:
            stub.add_response('get_object',{'Body':io.BytesIO(b'ok')},{'Bucket':'synthetic-backups','Key':key})
            self.assertEqual(remote.get(key).read(),b'ok')
            stub.add_client_error('get_object',service_error_code='NoSuchKey',http_status_code=404,
                expected_params={'Bucket':'synthetic-backups','Key':key})
            with self.assertRaises(objects.MissingObject):remote.get(key)
            stub.assert_no_pending_responses()
        from types import SimpleNamespace
        good=SimpleNamespace(url=remote.client.meta.endpoint_url+'/synthetic-backups/'+key)
        remote.wire_attempts=0
        remote.client.meta.events.emit('before-send.s3.GetObject',request=good)
        with self.assertRaisesRegex(ValueError,'retry'):
            remote.client.meta.events.emit('before-send.s3.GetObject',request=good)
        remote.wire_attempts=0
        with self.assertRaisesRegex(ValueError,'redirect'):
            remote.client.meta.events.emit('before-send.s3.GetObject',request=SimpleNamespace(url='https://unexpected.invalid/'))
        # Exercise botocore's actual request/retry path with an in-process HTTP
        # response, not a service endpoint. An HTTP 500 must make one send only.
        from botocore.awsrequest import AWSResponse
        class Raw:
            def stream(self, amt=None, decode_content=False):
                yield b'<Error><Code>InternalError</Code><Message>synthetic</Message></Error>'
        response=AWSResponse(remote.client.meta.endpoint_url,500,{},Raw())
        with patch.object(remote.client._endpoint.http_session,'send',return_value=response) as send:
            with self.assertRaisesRegex(ValueError,'R2 request failed'):
                remote.get(key)
            self.assertEqual(send.call_count,1)
            self.assertEqual(remote.wire_attempts,1)
        remote.client.close()


if __name__=='__main__':unittest.main()
