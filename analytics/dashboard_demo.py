"""Build an entirely synthetic mixed-origin dashboard through the real pipeline."""
import argparse
import json
from pathlib import Path
from analytics.tests.test_fifo import example
from analytics.tests.test_snapshots import snapshot, save
from analytics.tests.test_funding import ADDRESS
from analytics.tests.test_attribution import assertion
from analytics.snapshots import load_snapshot
from analytics.attribution import ingest_assertions
from analytics.funding_workflow import ingest_policy
from analytics.dashboard import load_dashboard


def build(home):
    home = Path(home)
    home.parent.mkdir(parents=True, exist_ok=True)
    _, policy = example()
    universe = [dict(id=1,day=1,movement='mint',amount='500'),dict(id=2,day=2,movement='mint',amount='300'),
        dict(id=3,day=3,movement='mint',amount='200'),dict(id=4,day=4,movement='mint',amount='100'),
        dict(id=5,day=5,payer=ADDRESS,recipient='0x'+'3'*40,amount='850'),
        dict(id=6,day=6,payer=ADDRESS,recipient='0x'+'3'*40,amount='250'),
        dict(id=7,day=7,movement='mint',amount='100'),
        dict(id=8,day=8,payer=ADDRESS,recipient='0x'+'3'*40,amount='100'),
        dict(id=9,day=9,payer=ADDRESS,recipient=ADDRESS,amount='20'),
        dict(id=10,day=10,payer='0x'+'4'*40,recipient='0x'+'3'*40,amount='200')]
    for row in universe:
        row['amount'] = str(int(row['amount']) * 10000)
    s = snapshot(ids=list(range(1,11)), universe=universe)
    labels = policy['assertions']['labels']
    for i, purpose in ((6,'paid_top_up'),(7,'service_payment')):
        labels.append(dict(id='extra-purpose-'+str(i), transferId=s['transfers'][i]['id'], field='purpose',
            value=purpose, recordedAt='2026-02-01T00:00:00Z', evidenceLevel='operator-reported',
            confidence='reported', source='synthetic independent operator evidence'))
    path = save(home.parent, s)
    load_snapshot(home, path)
    roles = [(4,'customer_charge','synthetic_search'),(5,'fee',None),(7,'customer_charge','synthetic_search'),
             (8,'customer_charge',None),(9,'provider_settlement','synthetic_parallel')]
    assertions = []
    for i, role, tool in roles:
        assertions.append(assertion(s['transfers'][i], 'demo-role-'+str(i), 'role', role))
        if tool:
            assertions.append(assertion(s['transfers'][i], 'demo-tool-'+str(i), 'tool', tool))
    ingest_assertions(home, assertions)
    ingest_policy(home, policy)
    return load_dashboard(home)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--home', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    args=parser.parse_args()
    data=build(args.home)
    args.output.parent.mkdir(parents=True,exist_ok=True)
    args.output.write_text(json.dumps(data,indent=2,sort_keys=True)+'\n')
    print('Synthetic mixed-origin dashboard generated from audited SQLMesh publication.')


if __name__ == '__main__':
    main()
