"""Replay the full controlled flow in a synthetic wallet; never touch a real wallet.
--live checks only today's wait/status, with all simulation and execution blocked.
"""
import json, sys
from pathlib import Path
from copy import deepcopy
from datetime import datetime, timezone
from urllib.parse import urlparse, unquote
from playwright.sync_api import sync_playwright
ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT.parent / 'season-six-browser-results'
OUT.mkdir(exist_ok=True)
FILES = ROOT.parent / 'garden-integration-preview'
live = '--live' in sys.argv
cases = json.loads((ROOT.parent / 'season-six-browser-fixtures.json').read_text()) if not live else {}
ORIGIN = 'http://127.0.0.1:8766'
OWNER = '0x485953e2eadf4aa02af950cf8e914fbd2b67523385e73c36118341459d8d45c4'
WALLET = r'''{
window.__syntheticRequests=0;
const nativeTimeout=AbortSignal.timeout.bind(AbortSignal); AbortSignal.timeout=ms=>nativeTimeout(ms===15000?100:ms);
const a={address:'OWNER',publicKey:new Uint8Array(32),chains:['sui:mainnet'],features:['sui:signAndExecuteTransaction','sui:signTransaction']};
const w={version:'1.0.0',name:'Slush',icon:'data:image/svg+xml;base64,PHN2Zy8+',chains:['sui:mainnet'],accounts:[a],features:{
'standard:connect':{version:'1.0.0',connect:async()=>({accounts:[a]})},
'standard:disconnect':{version:'1.0.0',disconnect:async()=>{}},'standard:events':{version:'1.0.0',on:()=>()=>{}},
'sui:signTransaction':{version:'2.0.0',signTransaction:async()=>{throw Error('Never sign bytes');}},
'sui:signAndExecuteTransaction':{version:'2.0.0',signAndExecuteTransaction:async()=>{window.__syntheticRequests++;return await window.__advance();}}
}}; window.addEventListener('wallet-standard:app-ready',e=>e.detail.register(w));
}'''.replace('OWNER', OWNER)
results=[]
with sync_playwright() as p:
    browser=p.chromium.launch()
    for width,height in [(1440,1050),(390,844)]:
        ctx=browser.new_context(viewport={'width':width,'height':height})
        errors,writes=[],[]
        stage=['rollover']; clock=[cases['rollover']['now'] if not live else 0]
        def serve(route):
            rel=unquote(urlparse(route.request.url).path).lstrip('/')
            file=(FILES/rel).resolve()
            if not file.is_relative_to(FILES.resolve()) or not file.is_file(): route.fulfill(status=404); return
            types={'.html':'text/html','.mjs':'text/javascript','.js':'text/javascript','.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.avif':'image/avif'}
            route.fulfill(body=file.read_bytes(),content_type=types.get(file.suffix,'application/octet-stream'))
        ctx.route(ORIGIN+'/**',serve)
        def current():
            source={'waiting':'water','watered':'claim','done':'claim'}.get(stage[0],stage[0])
            raw=deepcopy(cases[source]['confirmation'] if stage[0]=='done' else cases[source]['inputs'])
            raw['data'].pop('transaction',None)
            raw['data']['checkpoint']['timestamp']=datetime.fromtimestamp(clock[0]/1000,timezone.utc).isoformat().replace('+00:00','Z')
            raw['data']['clock']['asMoveObject']['contents']['json']['timestamp_ms']=str(clock[0])
            return raw
        def graphql(route):
            req=route.request.post_data_json; q=req['query']; variables=req.get('variables',{})
            if 'executeTransaction' in q or ('mutation' in q and 'simulateTransaction' not in q):
                writes.append(req); route.abort(); return
            if live:
                if 'simulateTransaction' in q: writes.append(req); route.abort()
                else: route.continue_()
                return
            if 'priorClaimTransaction' in q:
                response=deepcopy(cases['rollover']['proof'])
                response['data']['checkpoint']=deepcopy(current()['data']['checkpoint'])
            elif 'simulateTransaction' in q: response=cases[stage[0]]['simulation']
            elif 'CareFields' in q: response=cases[stage[0]]['fields']
            elif variables.get('digest'):
                match=next((x for x in cases.values() if x['digest']==variables['digest']),None)
                assert match, 'Unexpected receipt digest'
                response=current(); response['data']['transaction']=deepcopy(match['confirmation']['data']['transaction'])
            else: response=current()
            route.fulfill(json=response)
        ctx.route('https://graphql.mainnet.sui.io/graphql',graphql)
        if not live: ctx.route('https://fullnode.mainnet.sui.io/**',lambda route:route.abort())
        if not live:
            ctx.add_init_script(f'''window.__now={clock[0]}; const NativeDate=Date; globalThis.Date=class extends NativeDate {{constructor(...args){{super(...(args.length?args:[window.__now]));}} static now(){{return window.__now;}}}};''')
            ctx.add_init_script(WALLET)
        page=ctx.new_page(); page.on('pageerror',lambda e:errors.append(str(e)))
        def advance():
            action=stage[0]; result=cases[action]['walletResult']
            stage[0]={'rollover':'plant','plant':'waiting','water':'watered','claim':'done'}[action]
            clock[0]=cases['plant']['now'] if action=='rollover' else cases[action]['now']+1
            page.evaluate('(v)=>window.__now=v',clock[0]); return result
        if not live: page.expose_function('__advance',advance)
        page.goto(ORIGIN+'/garden-six.html')
        page.get_by_text('Mainnet verified',exact=True).wait_for(timeout=60000)
        assert page.locator('#submit-action').is_disabled()
        if live:
            assert 'Dec 13, 2026' in page.locator('#rollover-time').inner_text()
            page.screenshot(path=str(OUT/f'live-{width}.png'),full_page=True,animations='disabled')
            page.reload(); page.get_by_text('Mainnet verified',exact=True).wait_for(timeout=60000)
            assert page.locator('#submit-action').is_disabled()
        else:
            for action in ['rollover','plant','water','claim']:
                if action in ['water','claim']:
                    stage[0]=action;clock[0]=cases[action]['now'];page.evaluate('(v)=>window.__now=v',clock[0])
                    page.locator('#refresh-state').click()
                    try:
                        page.get_by_text('Mainnet verified',exact=True).wait_for()
                    except Exception:
                        print(json.dumps({'action':action,'status':page.locator('#status-panel').inner_text(),'errors':errors}),flush=True)
                        raise
                if action in ['rollover','claim']:
                    page.get_by_role('button',name='Connect Slush browser extension',exact=True).click()
                    page.locator('#account-select').select_option('0')
                    page.locator('#use-account').click()
                if action=='plant':
                    page.locator('#nft-select').select_option('0x04a937cd60e0cbcfc315b15d2dd08187d3f180ebb925d588223303ea52afbcc7')
                page.locator('#check-action').click()
                try:
                    page.get_by_text('Ready for your review',exact=True).wait_for(timeout=15000)
                except Exception:
                    print(json.dumps({'action':action,'stage':stage[0],'status':page.locator('#status-panel').inner_text(),'errors':errors}),flush=True)
                    raise
                assert page.locator('#submit-action').is_disabled()
                page.locator('#acknowledge').check()
                page.locator('#submit-action').click()
                try:
                    page.locator('#receipt-heading').filter(has_text='confirmed').wait_for(timeout=45000)
                except Exception:
                    print(json.dumps({'action':action,'stage':stage[0],'status':page.locator('#status-panel').inner_text(),'errors':errors,'attempt':page.evaluate('(a)=>localStorage.getItem("arboretum:season-six:v1:"+a)',action)}))
                    raise
                page.wait_for_function('(a)=>JSON.parse(localStorage.getItem("arboretum:season-six:v1:"+a))?.phase==="confirmed"',arg=action,timeout=60000)
                print(f'{width}: synthetic {action} receipt verified',flush=True)
                if action=='plant':
                    assert page.locator('#current-gp').inner_text()=='10'
                    assert page.locator('#submit-action').is_disabled()
                    assert page.locator('#watering-calendar').is_enabled()
                    with page.expect_download() as download:
                        page.locator('#watering-calendar').click()
                    event=download.value
                    assert event.suggested_filename=='arboretum-season-6-watering.ics'
                    calendar=event.path().read_text(encoding='utf-8').replace('\n ', '')
                    assert calendar.count('BEGIN:VALARM')==2 and cases['plant']['digest'] in calendar
                    assert calendar.count('URL:'+ORIGIN+'/garden-six.html')==2
                if action=='water':
                    assert page.locator('#current-gp').inner_text()=='24'
                    page.screenshot(path=str(OUT/f'watered-{width}.png'),full_page=True,animations='disabled')
                    page.add_init_script(f'window.__now={clock[0]};')
                    page.reload();page.wait_for_function('document.getElementById("current-gp").textContent==="24"')
                    assert page.locator('#submit-action').is_disabled()
            assert '24 GP' in page.locator('#receipt-message').inner_text()
            page.screenshot(path=str(OUT/f'claimed-{width}.png'),full_page=True,animations='disabled')
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'), 'Horizontal overflow'
        assert not errors, errors
        assert not writes,writes
        results.append({'width':width,'mode':'live-read-only' if live else 'synthetic-full-cycle','passed':True,'realSignatures':0,'realTransactions':0,'pageErrors':errors})
        ctx.close()
    browser.close()
(OUT/('live.json' if live else 'synthetic.json')).write_text(json.dumps(results,indent=2))
print(json.dumps(results))
