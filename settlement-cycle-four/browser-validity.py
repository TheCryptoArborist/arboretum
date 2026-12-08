import json
import sys
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
hosted = '--hosted' in sys.argv
out = root.parent / ('four-validity-browser-hosted' if hosted else 'four-validity-browser')
out.mkdir(exist_ok=True)
with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    results = []
    for width, height in [(1440, 1050), (390, 844)]:
        context = browser.new_context(viewport={'width': width, 'height': height})
        context.add_init_script("""
        window.__signatureCalls = 0;
        const address = '0x485953e2eadf4aa02af950cf8e914fbd2b67523385e73c36118341459d8d45c4';
        const account = {address, publicKey:new Uint8Array(32), chains:['sui:mainnet'], features:['sui:signAndExecuteTransaction','sui:signTransaction']};
        const wallet = {version:'1.0.0', name:'Slush', icon:'data:image/svg+xml;base64,PHN2Zy8+', chains:['sui:mainnet'], accounts:[account], features:{
          'sui:signTransaction':{version:'2.0.0',signTransaction:async()=>{window.__signatureCalls++;throw Error('Signing prohibited');}},
          'standard:connect':{version:'1.0.0',connect:async()=>({accounts:[account]})},
          'standard:disconnect':{version:'1.0.0',disconnect:async()=>{}},
          'standard:events':{version:'1.0.0',on:()=>()=>{}},
          'sui:signAndExecuteTransaction':{version:'2.0.0',signAndExecuteTransaction:async()=>{window.__signatureCalls++;throw Error('Signing prohibited in browser test');}}
        }};
        window.addEventListener('wallet-standard:app-ready', e=>e.detail.register(wallet));
        window.dispatchEvent(new CustomEvent('wallet-standard:register-wallet',{detail:api=>api.register(wallet)}));
        """)
        page = context.new_page()
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        def local(route):
            path = urlparse(route.request.url).path.lstrip('/')
            if not path or path.endswith('/'):
                path += 'index.html'
            file = root / 'dist' / path
            if file.is_file():
                route.fulfill(path=str(file), content_type={'.mjs': 'text/javascript', '.css': 'text/css', '.html': 'text/html'}.get(file.suffix, 'application/octet-stream'))
            else:
                route.fulfill(status=404, body='Not found')
        if not hosted:
            context.route('https://www.treegrow.xyz/**', local)
        page.goto('https://www.treegrow.xyz/admin/season-four/')
        page.get_by_text('Mainnet verified', exact=True).wait_for(timeout=60000)
        assert page.title() == 'Season 4 watering test | Arboretum'
        assert page.locator('#submit-action').is_disabled()
        assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
        page.locator('#connect-slush').click()
        page.locator('#account-select').select_option('0')
        page.locator('#use-account').click()
        page.locator('#check-action').click()
        page.get_by_text('Ready for your review', exact=True).wait_for(timeout=60000)
        assert page.locator('#review-panel').is_visible()
        assert page.evaluate('window.__signatureCalls') == 0
        assert page.locator('#submit-action').is_disabled()
        page.screenshot(path=str(out / f'{width}.png'), full_page=True)
        text = page.locator('body').inner_text()
        (out / f'{width}.txt').write_text(text, encoding='utf-8')
        page.reload()
        page.get_by_text('Mainnet verified', exact=True).wait_for(timeout=60000)
        assert page.locator('#submit-action').is_disabled()
        assert not errors, errors
        results.append({'width':width,'mainnetVerified':True,'refreshVerified':True,'overflow':False,'pageErrors':errors,'mockWalletConnections':1,'realWalletConnections':0,'readinessSimulationPassed':True,'signatures':0,'transactions':0})
        context.close()
    browser.close()
(out / 'summary.json').write_text(json.dumps(results, indent=2),encoding='utf-8')
print(json.dumps(results))
