"""Query payer aggregates for the explicit loopback app/tool view."""
from datetime import date
import re
from urllib.parse import parse_qs

from analytics.catalog import load_catalog
from analytics.public_site import _aggregate_snapshot, load_public_projection


def load_private_graph(home, catalog_home):
    data = load_public_projection(home, allow_live=True)
    graph, facts, token_map = _aggregate_snapshot(data, load_catalog(catalog_home), None, True, True)
    return graph, PayerRankings(graph, facts, token_map)


class PayerRankings:
    def __init__(self, graph, facts, token_map):
        self.facts = facts
        self.tokens = {public: raw for raw, public in token_map.items()}
        self.clients = {entry['id'] for entry in graph['clientServer']['clients']}
        self.services = {entry['id'] for entry in graph['serviceAttribution']['services']}

    def query(self, query_string):
        params = parse_qs(query_string, strict_parsing=True, max_num_fields=7)
        if set(params) != {'from', 'to', 'token', 'kind', 'key', 'client', 'service'} or any(
                len(values) != 1 for values in params.values()):
            raise ValueError('Invalid ranking selection')
        query = {key: value[0] for key, value in params.items()}
        first, last = query['from'], query['to']
        if first != date.fromisoformat(first).isoformat() or last != date.fromisoformat(last).isoformat() or first > last:
            raise ValueError('Invalid ranking dates')
        token, kind, key = query['token'], query['kind'], query['key']
        client, service = query['client'], query['service']
        if token != 'all' and token not in self.tokens:
            raise ValueError('Invalid ranking token')
        if (client != 'all' and client not in self.clients) or (service != 'all' and service not in self.services):
            raise ValueError('Invalid ranking filters')
        if kind == 'clients' and key in self.clients and client in ('all', key):
            client = key
        elif kind == 'servers' and key in self.services and service in ('all', key):
            service = key
        else:
            raise ValueError('Invalid ranking group')

        groups = {}
        for fact in self.facts:
            if (not first <= fact['date'] <= last or
                    (token != 'all' and self.tokens[token] != fact['token']) or
                    (client != 'all' and client != fact['_client']) or
                    (service != 'all' and service != fact['_service'])):
                continue
            payer = fact['payer']
            if not re.fullmatch(r'[1-9][0-9]{0,19}:0x[0-9a-f]{40}', payer):
                raise ValueError('Invalid chain-qualified payer')
            row = groups.setdefault(payer, dict(usd=0, movements=0, unvalued=0, transactions=set()))
            row['usd'] += int(fact['_usdAmount'])
            row['movements'] += 1
            row['unvalued'] += not fact['_valued']
            row['transactions'].add(fact['transaction'])
        if len(groups) > 10000:
            raise ValueError('Payer ranking exceeds the preview limit')
        rows = []
        for payer, totals in sorted(groups.items()):
            chain, address = payer.split(':', 1)
            rows.append(dict(chainId=chain, address=address, amountAtomic=str(totals['usd']),
                             movements=totals['movements'], transactions=len(totals['transactions']),
                             unvaluedMovements=totals['unvalued']))
        return rows
