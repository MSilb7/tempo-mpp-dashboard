"""Offline synthetic study. No production reader, persistent state or publication."""
from collections import defaultdict
from dataclasses import dataclass, asdict
from fractions import Fraction
from hashlib import sha256
import json
from math import ceil


@dataclass(frozen=True, order=True)
class Charge:
    day: int
    sequence: int  # evidenced order within the day
    key: str
    account: str
    path: tuple[str, str]
    units: int  # one common synthetic denomination


def study(charges, *, revision, covered_days, top_percent=10):
    """Recompute all results from one complete revision and one entry window."""
    rows = sorted(charges)
    if not revision or not 0 < top_percent < 100:
        raise ValueError("revision and percentile required")
    if len({r.key for r in rows}) != len(rows):
        raise ValueError("duplicate charge")
    if len({(r.account, r.day, r.sequence) for r in rows}) != len(rows):
        raise ValueError("ambiguous order")
    histories = defaultdict(list)
    for r in rows:
        if (not r.account or len(r.path) != 2 or not all(r.path)
                or type(r.units) is not int or r.units <= 0 or r.day < 0):
            raise ValueError("expected resolved positive synthetic charge")
        histories[r.account].append(r)
    days = set(covered_days)
    manifest = [revision, sorted(days), top_percent, [asdict(r) for r in rows]]
    digest = sha256(json.dumps(manifest, sort_keys=True).encode()).hexdigest()
    result = dict(revision=revision, digest=digest, first=None, baseline=None, actions=None)
    if not set(range(60)) <= days:
        return result
    accounts = {}
    first, baseline = defaultdict(list), defaultdict(list)
    for account, history in histories.items():
        # One shared entry week. Every entrant must have a full follow-up.
        start = history[0].day
        if start >= 7:
            continue
        if not set(range(start, start + 60)) <= days:
            return result
        initial = [r for r in history if r.day < start + 30]
        later = [r for r in history if start + 30 <= r.day < start + 60]
        early = [r for r in initial if r.day < start + 7]
        accounts[account] = (initial, later, early)
        first[initial[0].path].append(account)
        for path in {r.path for r in initial}:
            baseline[path].append(account)

    def summarize(path, members):
        base = future = same_base = same_future = returned = reused = 0
        for account in members:
            initial, later, _ = accounts[account]
            base += sum(r.units for r in initial)
            future += sum(r.units for r in later)
            same_base += sum(r.units for r in initial if r.path == path)
            same_future += sum(r.units for r in later if r.path == path)
            returned += bool(later)
            reused += any(r.path == path for r in later)
        n = len(members)
        return dict(n=n, future_per_entrant=Fraction(future, n),
                    ecosystem_return=Fraction(returned, n), path_return=Fraction(reused, n),
                    ecosystem_spend_retention=Fraction(future, base),
                    path_spend_retention=Fraction(same_future, same_base))

    result.update(first={p: summarize(p, m) for p, m in first.items()},
                  baseline={p: summarize(p, m) for p, m in baseline.items()})
    if not accounts:
        return result
    spend = {a: sum(r.units for r in later) for a, (_, later, _) in accounts.items()}
    cutoff = sorted(spend.values(), reverse=True)[ceil(len(spend)*top_percent/100)-1]
    best = {a for a, value in spend.items() if value >= cutoff}
    rest = set(accounts) - best
    result.update(cutoff=cutoff, best_n=len(best), other_n=len(rest))
    if not rest or not cutoff:
        return result
    actions = defaultdict(set)
    for account, (_, _, early) in accounts.items():
        for r in early:
            actions[("used", r.path)].add(account)
        for threshold in range(2, 8):
            if len({r.day for r in early}) >= threshold:
                actions[("active_days_at_least", threshold)].add(account)
    result["actions"] = {
        action: (Fraction(len(group & best), len(best)), Fraction(len(group & rest), len(rest)))
        for action, group in actions.items()}
    return result


A, B = ("demo", "enrichment"), ("demo", "search")
EXAMPLE = [
    Charge(0, 1, "a", "one", A, 10), Charge(1, 1, "b", "one", B, 5),
    Charge(0, 1, "c", "two", A, 10), Charge(0, 1, "d", "three", B, 5),
    Charge(30, 1, "e", "one", B, 30), Charge(31, 1, "f", "three", A, 20),
]

if __name__ == "__main__":
    from pprint import pprint
    pprint(study(EXAMPLE, revision="synthetic-v1", covered_days=range(66)))
