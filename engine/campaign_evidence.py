from urllib.parse import urlsplit
import json,re,time
from . import connectors,db,net


def company_search_evidence(domain):
    """First-party search snippets used as context when drafting for one company."""
    domain=(domain or '').lower().strip().removeprefix('www.')
    if not re.fullmatch(r'(?:[a-z0-9-]+\.)+[a-z]{2,63}',domain) or not connectors.settings().get('serper_key'):
        return []
    key='army_serper:'+domain
    row=db.one('SELECT value FROM app_kv WHERE key=?',(key,))
    if row:
        cached=json.loads(row['value'])
        if time.time()<cached['expires']:
            return cached['sources']
    sources=[]
    try:
        for item in connectors.serper_search('site:'+domain+' services OR products OR solutions',limit=3):
            host=(urlsplit(item['link']).hostname or '').lower()
            if host==domain or host.endswith('.'+domain):
                sources.append({'url':item['link'],'title':item['title'][:140],'snippet':item['snippet'][:300]})
        ttl=7*86400
    except (OSError,ValueError,RuntimeError,net.NetError,connectors.ConnectorError):
        ttl=3600
    value=json.dumps({'expires':int(time.time())+ttl,'sources':sources})
    db.execute('INSERT INTO app_kv(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',(key,value))
    return sources
