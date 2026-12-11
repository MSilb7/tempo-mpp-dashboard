"""Offline planner for the previous completed UTC Usage hour."""
from datetime import timedelta, timezone
import hashlib
import json

from analytics.daily_plan import COUNTERS, LANES, validate_inputs


def plan_hour(as_of, scope_sha256, budgets):
    validate_inputs(as_of, scope_sha256, budgets)
    end = as_of.astimezone(timezone.utc).replace(minute=0, second=0, microsecond=0)
    start = end - timedelta(hours=1)
    result = {
        'schemaVersion': 1,
        'runId': hashlib.sha256(f'hourly-v1:{scope_sha256}:{start.isoformat()}'.encode()).hexdigest(),
        'scopeSha256': scope_sha256,
        'startUtc': start.isoformat(),
        'endUtcExclusive': end.isoformat(),
        'requiresFinalityCheck': True,
        'executionAllowed': False,
        'caps': {lane: dict(budgets[lane]) for lane in LANES},
        'totalCaps': {key: sum(budgets[lane][key] for lane in LANES) for key in COUNTERS},
    }
    result['planSha256'] = hashlib.sha256(
        json.dumps(result, sort_keys=True, separators=(',', ':')).encode()
    ).hexdigest()
    return result


def finalized_blocks(planned, read_block, *, reserve):
    """Resolve [start, end) using a metered block reader and pre-dispatch reservation.

    Callers supply durable reservation and a chain-bound RPC reader. A returned
    range is evidence of timestamp boundaries, not receipt coverage.
    """
    from datetime import datetime

    start = int(datetime.fromisoformat(planned['startUtc']).timestamp())
    end = int(datetime.fromisoformat(planned['endUtcExclusive']).timestamp())
    limit = planned['caps']['fresh']['rpc']
    attempts = 0
    cached = {}

    def get(height):
        nonlocal attempts
        if height not in cached:
            if attempts >= limit:
                raise ValueError('Hourly block lookup exhausted its RPC cap')
            reserve()
            attempts += 1
            block = read_block(height)
            if (not isinstance(block, dict) or type(block.get('height')) is not int
                    or block['height'] < 0 or type(block.get('timestamp')) is not int
                    or not block.get('hash') or (height != 'finalized' and block['height'] != height)):
                raise ValueError('Invalid finalized block evidence')
            cached[height] = block
        return cached[height]

    tip = get('finalized')
    if tip['timestamp'] < end:
        raise ValueError('Hourly end boundary is not finalized')
    cached[tip['height']] = tip

    def lower_bound(timestamp):
        low, high = 0, tip['height']
        while low < high:
            mid = (low + high) // 2
            if get(mid)['timestamp'] < timestamp:
                low = mid + 1
            else:
                high = mid
        if get(low)['timestamp'] < timestamp or (low and get(low - 1)['timestamp'] >= timestamp):
            raise ValueError('Could not verify hourly block boundary')
        return low

    first, exclusive = lower_bound(start), lower_bound(end)
    if first > exclusive:
        raise ValueError('Inconsistent hourly block boundaries')
    return {
        'fromBlock': first if first < exclusive else None,
        'toBlock': exclusive - 1 if first < exclusive else None,
        'endBoundaryHash': get(exclusive)['hash'],
        'finalizedHeight': tip['height'],
        'rpcAttempts': attempts,
        'executionAllowed': False,
    }


def register_and_resolve(path, planned, read_block):
    """Local supervised lookup using persisted reservations."""
    from analytics.hourly_budget import register_hour, reserve_request

    register_hour(path, planned)
    return finalized_blocks(
        planned, read_block,
        reserve=lambda: reserve_request(path, planned['runId'], 'fresh', 'eth_getBlockByNumber'),
    )
