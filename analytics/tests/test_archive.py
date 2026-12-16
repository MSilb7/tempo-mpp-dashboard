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
