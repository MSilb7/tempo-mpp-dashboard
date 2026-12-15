"""Private aggregate review across broad history, including out-of-window evidence."""
import hashlib
import json
from analytics.catalog import canonical, sha


def report(home, db):
    directory=home/'reports'
    directory.mkdir(exist_ok=True)
    catalog, tokens=db.execute('SELECT catalog_json,registry_digest FROM raw.public_catalog_state').fetchone()
    clients,=db.execute('SELECT registry_digest FROM raw.public_client_state').fetchone()
    policy=dict(catalog=json.loads(catalog)['snapshotSha256'],tokens=tokens,clients=clients)
    identity=hashlib.sha256()
    cursor=db.execute('SELECT transfer_id,token,amount_atomic FROM tempo.public_payment_facts ORDER BY transfer_id')
    while rows:=cursor.fetchmany(4096):
        for key,token,amount in rows:
            identity.update(canonical([key,token,str(amount)]))
    groups=db.execute("""SELECT token,client_key,client_status,service_key,attribution_status,usd_basis,
        count(*),sum(amount_atomic),count(usd_micro),sum(usd_micro)
        FROM tempo.public_payment_facts GROUP BY ALL ORDER BY ALL""").fetchall()
    counts=[dict(token=t,client=c,clientStatus=cs,server=s,serverStatus=ss,basis=b,
                 movements=n,atomic=str(a),unvalued=n-v,usdMicro=None if usd is None else str(usd))
            for t,c,cs,s,ss,b,n,a,v,usd in groups]
    reviews,=db.execute("""SELECT coalesce(sum(json_array_length(version_review)),0)
        FROM raw.usage_windows WHERE scope='broad'""").fetchone()
    data=dict(population=identity.hexdigest(),policy=policy,groups=counts,versionReview=int(reviews))
    key=sha(canonical(data))
    dest=directory/(key+'.json')
    if dest.exists() and dest.read_bytes()!=canonical(data):
        raise ValueError('Review history changed')
    if not dest.exists():
        tmp=directory/'pending'
        tmp.write_bytes(canonical(data))
        tmp.replace(dest)
    pointer=home/'review.json'
    old=json.loads(pointer.read_bytes()) if pointer.exists() else {}
    if old.get('digest')==key:
        return old
    previous=old.get('digest')
    summary=dict(digest=key,previous=previous,population=data['population'],
                 samePopulation=old.get('population')==data['population'],
                 policy=policy,policyChanged=bool(old and old['policy']!=policy),
                 tokens=len({r['token'] for r in counts}),movements=sum(r['movements'] for r in counts),
                 unvalued=sum(r['unvalued'] for r in counts),versionReview=int(reviews))
    tmp=home/'review.new'
    tmp.write_bytes(canonical(summary))
    tmp.replace(pointer)
    return summary
