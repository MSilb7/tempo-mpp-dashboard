import unittest
from analytics.archive import check_hours, models, summarize
from analytics.archive_runner import H, CUT, FIRST, reserve
from analytics.schema import create_raw
import duckdb


class ArchiveTest(unittest.TestCase):
    def test_gaps_are_visible_and_overlap_is_invalid(self):
        a=[FIRST,1,5,1,3,4,3,0,'9007199254740993']
        b=[FIRST+2*H,9,12,1,0,0,0,0,'0']
        check_hours([a,b])
        for bad in (a,[CUT,*b[1:]],[FIRST+H,*b[1:]], [FIRST+H,6,7,1,1,2,2,0,'0']):
            with self.assertRaises(ValueError):
                check_hours([a,bad])

    def test_reservations_survive_crashes_and_cooldowns(self):
        state=dict(ledger=[])
        for i in range(10):
            self.assertEqual(reserve(state,i),0)
        self.assertEqual(reserve(state,11),H)
        state['resumeAt']=2*H
        self.assertEqual(reserve(state,H),2*H)
        state['stop']=True
        with self.assertRaises(ValueError):
            reserve(state,3*H)

    def test_sqlmesh_projection_includes_explicit_empty_window(self):
        with duckdb.connect(config={'threads':1}) as db:
            create_raw(db)
            db.execute("""INSERT INTO raw.usage_windows VALUES
              ('synthetic',1,5, to_timestamp(?), to_timestamp(?),'broad',true,now(),'[]')""",
                       [FIRST//1000,FIRST//1000+3600])
            models(db)
            self.assertEqual(summarize(db),[[FIRST,1,5,1,0,0,0,0,'0']])

    def test_deferred_hour_remains_owed_and_provider_cooldown_survives(self):
        from tempfile import TemporaryDirectory
        from unittest.mock import patch
        from pathlib import Path
        import json
        from analytics import archive_runner as runner
        with TemporaryDirectory() as temp:
            home=Path(temp).resolve()/'history'
            auth=Path(temp)/'budget.json'
            result={'at':CUT-H,'error':'timeout','resumeAt':99,
                    'stats':{'delay':400,'calls':10,'attempts':0}}
            auth.write_text(json.dumps(dict(ledger=[],delay=400,timeouts={str(CUT-H):1})))
            with patch.object(runner,'HOME',home), patch.object(runner,'AUTH',auth), \
                    patch.object(runner,'FIRST',CUT-H), patch.object(runner.os,'umask'), \
                    patch.object(runner.shutil,'disk_usage') as space, \
                    patch.object(runner.subprocess,'check_output',return_value=json.dumps(result)):
                space.return_value.free=30*1024**3
                runner.run(1,5)
            self.assertEqual(json.loads(auth.read_bytes())['resumeAt'],99)
            self.assertEqual(json.loads(auth.read_bytes())['timeouts'][str(CUT-H)],2)
            self.assertFalse(list(home.glob('hours/*/complete.json')))
