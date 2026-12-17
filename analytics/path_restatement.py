"""Cohort replay for isolated source modes. No inference or serving writes."""
from collections import Counter
from copy import deepcopy
from dataclasses import asdict, dataclass
from hashlib import sha256
import json
import re

from .path_economics import Charge, study


@dataclass(frozen=True)
class Versions:
    snapshot: str
    coverage: str
    decoder: str
    client_registry_digest: str
    catalog_digest: str
    role_policy: str
    attribution: str
    identity: str
    valuation: str
    metric: str


@dataclass(frozen=True)
class Movement:
    transfer_id: str
    day: int
    sequence: int
    token: str
    amount_atomic: int
    movement: str
    exclusion_reason: str | None
    synthetic: bool


@dataclass(frozen=True)
class Attribution:
    transfer_id: str
    role: str
    source: str | None
    account: str | None
    path: tuple[str, str] | None
    usd_micro: int | None
    confirmed: bool
    purpose: str | None = None


@dataclass(frozen=True)
class Projection:
    versions: Versions
    covered_days: tuple[int, ...]
    facts: tuple[Movement, ...]
    assignments: tuple[Attribution, ...]
    inventory_digest: str
    top_percent: int = 10


def _known(value):
    return isinstance(value, str) and value.strip().lower() not in {
        "", "unknown", "missing", "ambiguous", "unresolved", "shared", "conflicting"
    }


def _index(rows):
    indexed = {}
    for row in rows:
        key = row.transfer_id
        if not re.fullmatch(r"4217:0x[0-9a-f]{64}:(0|[1-9][0-9]*)", key) or key in indexed:
            raise ValueError("invalid or duplicate transfer_id")
        indexed[key] = row
    return indexed


def inventory_digest(facts):
    """Producer control computed before any joins, including excluded movements."""
    rows = [asdict(f) for f in sorted(facts, key=lambda f: f.transfer_id)]
    return sha256(json.dumps(rows, sort_keys=True, allow_nan=False).encode()).hexdigest()


def _disposition(fact, label):
    if label.purpose == "refund" and label.confirmed is True and _known(label.source):
        if fact.movement != "mint":
            raise ValueError("inconsistent refund movement")
        return "refund_mint"
    if fact.movement != "transfer" or fact.exclusion_reason is not None or not fact.amount_atomic:
        return "excluded"
    if label.confirmed is not True or not _known(label.source):
        return "unknown_role"
    if label.role == "provider_settlement":
        return "provider"
    if label.role != "customer_charge":
        return "unknown_role"
    if not _known(label.account):
        return "unknown_identity"
    if not (isinstance(label.path, tuple) and len(label.path) == 2 and all(map(_known, label.path))):
        return "unknown_path"
    if label.usd_micro is None:
        return "unpriced"
    if type(label.usd_micro) is not int or label.usd_micro <= 0:
        raise ValueError("invalid customer valuation")
    return "charge"


class _Replay:
    """Single writer. Every submitted complete projection is checked before reuse."""

    def __init__(self, read_projection, *, synthetic):
        self._synthetic = synthetic
        self._read_projection = read_projection
        self._current = None

    @property
    def current(self):
        return self._refresh(self._read_projection())

    @property
    def last_validated(self):
        return deepcopy(self._current)

    def _refresh(self, projection):
        if not isinstance(projection.versions, Versions) or not all(
                map(_known, asdict(projection.versions).values())):
            raise ValueError("missing dependency")
        if type(projection.top_percent) is not int or not 0 < projection.top_percent < 100:
            raise ValueError("invalid threshold")
        if not all(isinstance(rows, tuple) for rows in
                   (projection.facts, projection.assignments, projection.covered_days)):
            raise ValueError("expected immutable projection")
        days = projection.covered_days
        if any(type(day) is not int or day < 0 for day in days):
            raise ValueError("invalid coverage")
        days = sorted(set(days))
        facts = _index(projection.facts)
        labels = _index(projection.assignments)
        if facts.keys() != labels.keys():
            raise ValueError("one assignment required per movement")
        if inventory_digest(projection.facts) != projection.inventory_digest:
            raise ValueError("source inventory mismatch")
        manifest = [asdict(projection.versions), days, projection.top_percent,
                    [(asdict(facts[k]), asdict(labels[k])) for k in sorted(facts)]]
        revision = sha256(json.dumps(manifest, sort_keys=True, allow_nan=False).encode()).hexdigest()
        dispositions, totals, charges = {}, Counter(), []
        for key in sorted(facts):
            fact, label = facts[key], labels[key]
            if (fact.synthetic is not self._synthetic or not _known(fact.token)
                    or fact.movement not in {"transfer", "mint", "burn"}
                    or any(type(v) is not int or v < 0 for v in
                           (fact.day, fact.sequence, fact.amount_atomic))):
                raise ValueError("invalid movement or source mode")
            if label.path is not None and not isinstance(label.path, tuple):
                raise ValueError("expected immutable path")
            reason = dispositions[key] = _disposition(fact, label)
            totals[fact.token, reason] += fact.amount_atomic
            if reason == "charge":
                charges.append(Charge(fact.day, fact.sequence, key, label.account,
                                      label.path, label.usd_micro))
        if self._current and self._current["revision"] == revision:
            return self.last_validated
        original, reconciled = Counter(), Counter()
        for fact in facts.values():
            original[fact.token] += fact.amount_atomic
        for (token, _), amount in totals.items():
            reconciled[token] += amount
        if original != reconciled or len(dispositions) != len(facts):
            raise ValueError("unreconciled movements")
        # Never let a missing first charge promote a later service to entry path.
        blockers = sorted(set(dispositions.values()) - {"charge", "refund_mint", "provider", "excluded"})
        metrics = study(charges, revision=revision, covered_days=days,
                        top_percent=projection.top_percent)
        if metrics["first"] is None:
            blockers.append("coverage")
        candidate = dict(revision=revision, versions=projection.versions, dispositions=dispositions,
                         atomic_by_token_and_reason=dict(totals), blockers=blockers,
                         metrics=None if blockers else metrics)
        self._current = candidate
        return self.last_validated


class SyntheticReplay(_Replay):
    def __init__(self, read_projection):
        super().__init__(read_projection, synthetic=True)
