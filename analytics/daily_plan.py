"""Offline UTC work planner. Plans neither dispatch requests nor grant budget authority."""
import argparse
from datetime import date, datetime, timedelta, timezone
import hashlib
import json
from pathlib import Path

LANES = ('fresh', 'reconcile', 'backlog')
COUNTERS = ('rpc', 'logs', 'receipts')


def plan(as_of, scope_sha256, budgets, pending_days=(), reconciliation_days=2, backlog_days=1):
    if not isinstance(as_of, datetime) or as_of.tzinfo is None or as_of.utcoffset() is None:
        raise ValueError('An explicit timezone is required')
    if not isinstance(scope_sha256, str) or len(scope_sha256) != 64 or any(c not in '0123456789abcdef' for c in scope_sha256):
        raise ValueError('Pin the reviewed source scope SHA-256')
    if type(reconciliation_days) is not int or not 0 <= reconciliation_days <= 7:
        raise ValueError('Reconciliation must be bounded to 0–7 days')
    if type(backlog_days) is not int or not 0 <= backlog_days <= 7:
        raise ValueError('Backlog must be bounded to 0–7 days')
    if not isinstance(budgets, dict) or set(budgets) != set(LANES):
        raise ValueError('Explicit budgets required for every lane')
    for cap in budgets.values():
        if not isinstance(cap, dict) or set(cap) != set(COUNTERS) or any(type(v) is not int or v < 0 for v in cap.values()):
            raise ValueError('Budgets must contain nonnegative integer rpc/logs/receipts caps')
    target = as_of.astimezone(timezone.utc).date() - timedelta(days=1)
    pending = set()
    for day in pending_days:
        if not isinstance(day, str):
            raise ValueError('Pending days must be ISO dates')
        parsed = date.fromisoformat(day)
        if parsed.isoformat() != day or parsed > target:
            raise ValueError('Pending days must be completed UTC days')
        pending.add(parsed)
    recent = [target-timedelta(days=i) for i in range(1, reconciliation_days+1)]
    older = sorted(pending - {target, *recent})
    selected = {'fresh':[target], 'reconcile':recent, 'backlog':older[:backlog_days]}
    # Daily identity excludes pending-list ordering and current clock time. A
    # persisted run must reject changed plan content rather than mint new budget.
    key = hashlib.sha256(f'daily-v1:{scope_sha256}:{target}'.encode()).hexdigest()
    result = dict(schemaVersion=1, runId=key, targetDay=target.isoformat(), scopeSha256=scope_sha256,
        executionAllowed=False, requiresFinalityCheck=True,
        lanes={lane:dict(days=[d.isoformat() for d in selected[lane]], caps=dict(budgets[lane])) for lane in LANES},
        pendingBacklogDays=len(older), deferredBacklogDays=len(older[backlog_days:]),
        totalCaps={k:sum(budgets[lane][k] for lane in LANES) for k in COUNTERS})
    result['planSha256'] = hashlib.sha256(json.dumps(result,sort_keys=True,separators=(',',':')).encode()).hexdigest()
    return result


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--as-of',required=True,help='Timezone-aware ISO timestamp')
    parser.add_argument('--scope-sha256',required=True)
    parser.add_argument('--budgets',type=Path,required=True,help='Reviewed lane caps JSON; not credentials')
    parser.add_argument('--pending-day',action='append',default=[])
    args=parser.parse_args()
    try:
        result=plan(datetime.fromisoformat(args.as_of.replace('Z','+00:00')),args.scope_sha256,json.loads(args.budgets.read_text()),args.pending_day)
    except (ValueError,OSError) as exc:
        parser.error(str(exc))
    print(json.dumps(result,indent=2,sort_keys=True))


if __name__=='__main__':
    main()
