"""Wallet Standard connection tests with a synthetic wallet that rejects every signing call.
Chain responses are recorded mainnet reads; the empty second account is synthetic.
"""
from pathlib import Path
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial
from threading import Thread
from copy import deepcopy
import json
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
OUTPUT = ROOT.parent / 'garden-player-results'
OUTPUT.mkdir(exist_ok=True)
records = json.loads((Path(__file__).parent / 'fixtures/player-six.json').read_text())
owner = next(r['request']['variables']['owner'] for r in records if r['request']['query'].startswith('query IntegrationOwned'))
other = '0x' + 'a' * 64
now = int(records[0]['response']['data']['checkpoint']['query']['clock']['asMoveObject']['contents']['json']['timestamp_ms'])
INIT = r'''{
const D=Date; globalThis.Date=class extends D {constructor(...a){super(...(a.length?a:[NOW]));} static now(){return NOW;}};
window.__audit={sign:0,connect:0}; let accounts=[],listeners=[];
const make=address=>({address,publicKey:new Uint8Array(32),chains:['sui:mainnet'],features:['sui:signAndExecuteTransaction','sui:signTransaction','sui:signPersonalMessage']});
const all=[make('OWNER'),make('OTHER')];
const deny=async()=>{window.__audit.sign++;throw Error('Test wallet cannot sign');};
const change=()=>listeners.forEach(fn=>fn({accounts}));
const wallet={version:'1.0.0',name:'Review Test Wallet',icon:'data:image/svg+xml;base64,PHN2Zy8+',chains:['sui:mainnet'],get accounts(){return accounts;},features:{
 'standard:connect':{version:'1.0.0',connect:async()=>{window.__audit.connect++;if(window.__decline) throw Error('Connection declined');accounts=all;change();return {accounts};}},
 'standard:disconnect':{version:'1.0.0',disconnect:async()=>{accounts=[];change();}},
 'standard:events':{version:'1.0.0',on:(event,fn)=>{listeners.push(fn);return ()=>{listeners=listeners.filter(x=>x!==fn);};}},
 'sui:signAndExecuteTransaction':{version:'2.0.0',signAndExecuteTransaction:deny},
 'sui:signTransaction':{version:'2.0.0',signTransaction:deny},
 'sui:signPersonalMessage':{version:'1.1.0',signPersonalMessage:deny}
}};
window.addEventListener('wallet-standard:app-ready',e=>e.detail.register(wallet));
window.__revoke=()=>{accounts=[];change();};
}'''.replace('NOW', str(now)).replace('OWNER', owner).replace('OTHER', other)
class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args): pass
server = ThreadingHTTPServer(('127.0.0.1', 0), partial(Quiet, directory=str(ROOT.parent / 'garden-integration-preview')))
Thread(target=server.serve_forever, daemon=True).start()
results = []
try:
    with sync_playwright() as p:
        browser = p.chromium.launch()
        for width,height in [(1440,1050),(390,844)]:
            ctx=browser.new_context(viewport={'width':width,'height':height})
            ctx.add_init_script(INIT)
            errors,writes=[],[]
            offline=[False]
            def reply(route):
                req=route.request.post_data_json
                if any(w in req['query'] for w in ['mutation','executeTransaction','simulateTransaction']):
                    writes.append(req); route.abort(); return
                if offline[0]: route.fulfill(status=503,body='offline'); return
                is_other=req['query'].startswith('query IntegrationOwned') and req['variables']['owner']==other
                if req['query'].startswith('query PlayerTrees') and req['variables']['owner']==other:
                    route.fulfill(json={'data':{'checkpoint':{'sequenceNumber':req['variables']['cp'],'query':{'address':{'objects':{'nodes':[],'pageInfo':{'hasNextPage':False,'endCursor':None}}}}}}}); return
                if is_other: req['variables']['owner']=owner
                matches=[r for r in records if r['request']==req]
                if not matches: route.fulfill(json={'errors':[{'message':'Unexpected test read'}]}); return
                data=deepcopy(matches[0]['response'])
                if is_other: data['data']['checkpoint']['query']['address']['objects']['nodes']=[]
                route.fulfill(json=data)
            ctx.route('https://graphql.mainnet.sui.io/graphql',reply)
            page=ctx.new_page(); page.on('pageerror',lambda e: errors.append(str(e)))
            page.goto(f'http://127.0.0.1:{server.server_port}/player-review.html')
            garden=page.locator('#garden-sec')
            garden.get_by_text('Connect to see your Garden',exact=True).wait_for()
            practice=page.locator('#practice')
            practice.get_by_text('Plant a practice Seed',exact=True).click()
            practice.get_by_text('Water practice Seed',exact=True).click()
            page.reload()
            practice.get_by_text('Review practice reward',exact=True).click()
            practice.get_by_text('Claim practice points',exact=True).click()
            assert '24 GP claimed' in practice.inner_text()
            assert page.evaluate('window.__audit.connect')==0
            page.evaluate('window.__decline=true')
            page.locator('#player-connect-button').click()
            page.locator('#player-wallet-error').filter(has_text='declined').wait_for(timeout=5000)
            assert garden.locator('.gj-player-seed').count()==0
            page.evaluate('window.__decline=false')
            page.locator('#player-connect-button').click()
            garden.get_by_text('24 GP claimed',exact=True).wait_for()
            assert garden.locator('.gj-player-seed').count()==1
            garden.get_by_text('Load more NFTrees',exact=True).click()
            garden.get_by_text('40 loaded.',exact=False).wait_for()
            garden.get_by_text('Check selected NFTree',exact=True).click()
            garden.get_by_text('No planting recorded in Season 6',exact=False).wait_for()
            assert garden.get_by_text('0.007 SUI',exact=True).count()==1
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            assert garden.locator('.gj-metrics dd').evaluate_all('(els)=>els.every(e=>e.scrollWidth<=e.clientWidth+1)')
            page.evaluate('window.scrollTo(0,0)')
            page.screenshot(path=str(OUTPUT/f'player-{width}.png'),full_page=True,animations='disabled')
            page.reload(); garden.get_by_text('24 GP claimed',exact=True).wait_for()
            if width<1101: page.locator('#menu-toggle').click()
            page.locator('a[data-player-tab][href="#rewards-sec"]').click()
            rewards=page.locator('#rewards-sec')
            rewards.get_by_text('24 GP claimed',exact=True).first.wait_for()
            assert rewards.locator('.gj-player-seed').count()==6
            assert '88 GP claimed · 0.042 SUI' in rewards.inner_text()
            assert rewards.locator('a[href$="Bme2yoW1U96H2vLn6HDhdEu27UQEjfTgwoymFjMcZ7Qi"]').count()==1
            assert rewards.locator('a[href$="8pAM66UghxheQTwjLzpZ7r1uXw5cka5mtq23T382Dqi4"]').count()==1
            page.locator('#player-accounts').select_option(other)
            rewards.get_by_text('No Seeds in this test Garden',exact=True).wait_for()
            assert rewards.locator('.gj-player-seed').count()==0
            assert '24 GP claimed' not in rewards.inner_text()
            page.locator('#garden-sec .tree-list p').filter(has_text='No NFTrees').wait_for(state='attached')
            assert not page.locator('#tree-select option').count()
            assert owner not in garden.inner_text()
            page.locator('#player-accounts').select_option(owner)
            rewards.get_by_text('24 GP claimed',exact=True).first.wait_for()
            offline[0]=True
            rewards.get_by_role('button',name='Refresh wallet status').click()
            rewards.get_by_text('Wallet status unavailable',exact=True).wait_for()
            assert rewards.locator('.gj-player-seed').count()==0
            offline[0]=False
            rewards.get_by_role('button',name='Refresh wallet status').click()
            rewards.get_by_text('24 GP claimed',exact=True).first.wait_for()
            page.locator('#player-disconnect').click()
            rewards.get_by_text('Connect to see your Garden',exact=True).wait_for()
            assert rewards.locator('.gj-player-seed').count()==0
            assert page.evaluate('window.__audit.sign')==0
            assert not errors, errors
            assert not writes, writes
            results.append({'width':width,'connect':True,'reload':True,'rewards':True,'switchToEmptyAccount':True,'offlineClearsData':True,'disconnectClearsData':True,'practiceReload':True,'declineRecovery':True,'pagedTrees':True,'verifiedReceipts':6,'signatureRequests':0,'errors':errors})
            ctx.close()
        browser.close()
finally:
    server.shutdown()
(OUTPUT/'browser.json').write_text(json.dumps(results,indent=2))
print(json.dumps(results))
