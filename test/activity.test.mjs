import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {activityParts,selectedApp} from '../public-site/client-server.mjs';

test('activity parts preserve the filtered period totals across calendar grains',()=>{
  const data=JSON.parse(readFileSync(new URL('../browser/data/client-server.json',import.meta.url)));
  const window=data.windows[0],cell=window.cells[0],graph=data.clientServer.windows[0].cells[0];
  for(const [kind,catalog] of [['clients',data.clientServer.clients],['servers',data.serviceAttribution.services]]) {
    for(const client of ['all',graph.clients[0].key[0]]) {
      const selection={client,service:'all',token:cell.token,from:window.start,to:window.end};
      const selected=selectedApp(data,selection)||cell;
      for(const cadence of ['day','week','month']) for(const metric of ['amountAtomic','movements']) {
        const {rows,series}=activityParts(selected.series[cadence],graph,catalog,kind,selection,cadence,metric);
        for(const row of rows) {
          assert.equal([...row.parts.values()].reduce((a,b)=>a+b,0n),BigInt(row[metric]));
          for(const id of row.parts.keys())assert.ok(series.has(id));
        }
      }
    }
  }
});
