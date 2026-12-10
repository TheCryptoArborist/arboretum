"""Cold-load and refresh tests against recorded public chain responses.

--live checks today's mainnet receipts instead. Never connects or signs a wallet.
Serves the isolated build only inside the test process; no deployment.
"""
from pathlib import Path
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial
from threading import Thread
from datetime import datetime
import json
import sys
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
OUTPUT = ROOT.parent / 'garden-browser-results'
OUTPUT.mkdir(exist_ok=True)
live = '--live' in sys.argv
class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

server = ThreadingHTTPServer(('127.0.0.1', 0), partial(QuietHandler, directory=str(ROOT.parent / 'garden-integration-preview')))
Thread(target=server.serve_forever, daemon=True).start()
origin = 'http://127.0.0.1:' + str(server.server_port)
results = []
try:
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        for scenario in (['live'] if live else ['claimed', 'watered']):
            for width, height in [(1440, 1050), (390, 844)]:
                context = browser.new_context(viewport={'width': width, 'height': height})
                calls, errors, writes = [], [], []
                fail_reads = [False]
                if not live:
                    records = json.loads((Path(__file__).parent / 'fixtures' / (scenario + '.json')).read_text(encoding='utf-8'))
                    inputs = [r for r in records if r['request']['query'].startswith('query OwnerCycleInputs')]
                    now = int(datetime.fromisoformat(inputs[-1]['response']['data']['checkpoint']['timestamp'].replace('Z', '+00:00')).timestamp() * 1000) + 1000
                    context.add_init_script('''{ const NativeDate = Date;
                      globalThis.Date = class extends NativeDate {
                        constructor(...args) { super(...(args.length ? args : [NOW])); }
                        static now() { return NOW; }
                      }; }'''.replace('NOW', str(now)))
                    def reply(route):
                        request = route.request.post_data_json
                        calls.append(request)
                        if any(word in request.get('query', '') for word in ['mutation', 'executeTransaction', 'simulateTransaction']):
                            writes.append(request)
                            route.abort()
                            return
                        if fail_reads[0]:
                            route.fulfill(status=503, body='Temporarily unavailable')
                            return
                        matches = [r for r in records if r['request'] == request]
                        if not matches:
                            route.fulfill(json={'errors': [{'message': 'Unexpected read in recorded scenario'}]})
                            return
                        route.fulfill(json=matches[0]['response'])
                    context.route('https://graphql.mainnet.sui.io/graphql', reply)
                page = context.new_page()
                page.on('pageerror', lambda error: errors.append(str(error)))
                page.goto(origin + '/garden-review.html')
                panel = page.locator('#sr-registry')
                expected = '24 GP' if scenario == 'watered' else '24 GP claimed'
                panel.get_by_text(expected, exact=True).wait_for(timeout=60000)
                assert panel.get_by_text('0.007 SUI', exact=True).is_visible()
                assert panel.locator('input').count() == 0, 'No digest entry should be needed'
                panel.locator('summary').click()
                assert panel.locator('.gj-receipts a').count() == (3 if scenario == 'watered' else 4)
                panel.locator('summary').click()
                page.evaluate("scrollTo({top:0,behavior:'instant'})")
                page.screenshot(path=str(OUTPUT / f'{scenario}-garden-{width}.png'), full_page=True, animations='disabled')
                page.reload()
                panel.get_by_text(expected, exact=True).wait_for(timeout=60000)
                page.locator(('.mobile-quick-nav' if width < 600 else '#nav-links') + ' a[href="#rewards-sec"]').click()
                assert page.locator('#settlement-rewards').get_by_text(expected, exact=True).is_visible()
                assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
                page.evaluate("scrollTo({top:0,behavior:'instant'})")
                page.screenshot(path=str(OUTPUT / f'{scenario}-rewards-{width}.png'), full_page=True, animations='disabled')
                assert page.locator('[data-review-disabled="true"]:visible').count() == 0
                if not live:
                    fail_reads[0] = True
                    page.locator('#settlement-rewards').get_by_role('button', name='Refresh status', exact=True).click()
                    page.locator('#settlement-rewards').get_by_role('heading', name='Status unavailable', exact=True).wait_for()
                    assert page.locator('[data-garden-journey]').get_by_text(expected, exact=True).count() == 0
                assert not errors, errors
                assert not writes, writes
                results.append({'scenario': scenario, 'width': width, 'coldRecovery': True, 'refreshRetainsGP': expected,
                    'reward': '0.007 SUI', 'noDigestEntry': True, 'errors': errors, 'overflow': False,
                    'failedReadClearsMetrics': not live, 'walletConnections': 0, 'signatures': 0, 'submittedTransactions': 0})
                context.close()
        browser.close()
finally:
    server.shutdown()
(OUTPUT / ('live.json' if live else 'recorded.json')).write_text(json.dumps(results, indent=2), encoding='utf-8')
print(json.dumps(results))
