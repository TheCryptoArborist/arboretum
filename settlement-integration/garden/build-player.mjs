// Isolated player connection review; never a Netlify build target.
import './build.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import assert from 'node:assert/strict';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const out = path.resolve(root, '../garden-integration-preview');
const original = fs.readFileSync(path.join(out, 'garden-review.html'), 'utf8');
const head = original.slice(0, original.indexOf('</head>')).replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, '')
  .replace('data-review-protocol="settlement"', 'data-review-protocol="player"');
let header = original.match(/<header>[\s\S]*?<\/header>/)?.[0]; assert.ok(header);
header = header.replace(/\s+on\w+="[^"]*"/g, '').replace('Garden · Owner review', 'Garden · Player preview');
header = header.replace(/<ul class="nav-links"[\s\S]*?<\/ul>/, `<ul class="nav-links" id="nav-links">
<li><a class="nav-a garden-tab" href="#garden-sec" data-player-tab>My Garden</a></li>
<li><a class="nav-a" href="#rewards-sec" data-player-tab>Rewards</a></li>
<li><a class="nav-a home-link" href="#practice">How to Play</a></li></ul>`);
const markup = `${head}<style>
body{min-height:100vh}#garden-sec,#rewards-sec{scroll-margin-top:6rem}#player-connected select{width:min(100%,38rem)}#player-disconnect{margin-top:.5rem}main{max-width:1240px;margin:2rem auto;padding:0 1rem}.section{opacity:1!important;transform:none!important}
[hidden]{display:none!important}#player-wallet-panel{padding:1rem;border:1px solid #61ffca55;border-radius:16px;margin-bottom:1rem;background:#080e18}
#player-wallet-panel label{display:block;margin:1rem 0 .4rem}#player-wallet-panel select{max-width:100%;padding:.7rem;background:#121925;color:#e2f9ec;border-radius:8px}
.gj-player-seed{border-top:1px solid #a7b8b333;margin:1.5rem 0;padding-top:1rem}.gj-player-seed code{display:block;overflow-wrap:anywhere}
main a{color:#80efc6}main a:focus-visible,button:focus-visible,select:focus-visible{outline:2px solid #ffd86f;outline-offset:3px}
[data-player] h3{font-size:1.7rem;margin:.6rem 0}#player-wallet-error{color:#ffd86f}a[aria-current="page"]{color:#61ffca}
#practice{scroll-margin-top:6rem}#practice button,.tree-list button{margin:.6rem .5rem 0 0}
#practice li{color:#bdd6d3}#practice li[aria-current]{border-color:#ffd86f;color:#ffd86f}
#practice-status,.tree-list p{font-size:.9rem;line-height:1.7}
.tree-list{padding:1rem;border:1px solid #61ffca44;border-radius:12px;margin:1rem 0;background:#07151d}
.tree-list select{display:block;width:100%;max-width:34rem;margin:.6rem 0;background:#101e29;color:#eefaf5;border:1px solid #74928e;border-radius:8px;padding:.8rem}
.gj-metrics dd{overflow-wrap:anywhere}.gj-player-seed{margin-top:1rem}
#player-wallet-panel summary{cursor:pointer}
[data-player-tab][aria-current="false"]{box-shadow:none!important;background:transparent!important;border-color:transparent!important}
@media(max-width:540px){.gj-metrics{grid-template-columns:1fr}.gj-metrics dd{font-size:1rem;white-space:nowrap}.gj-steps{grid-template-columns:1fr 1fr}}
</style></head><body>${header}<main>
<p class="gj-note">Player preview · Sui mainnet test inventory · Public gameplay is closed.</p>
<details id="player-wallet-panel" open><summary>Choose your wallet and account</summary>
<div id="player-connect"><label for="player-wallets">Installed Sui wallet</label><select id="player-wallets"></select> <button class="sr-button" id="player-connect-button" disabled>Connect selected wallet</button></div>
<div id="player-connected" hidden><label for="player-accounts">Selected account</label><select id="player-accounts"></select> <button class="sr-button" id="player-disconnect">Disconnect</button></div>
<p class="gj-note">Connecting shares your public address. This review cannot request a signature or spend funds.</p><p id="player-wallet-error" role="status"></p></details>
<section class="section" id="garden-sec"><h2 class="sec-title">My Garden</h2><div data-player data-garden-journey aria-live="polite"></div></section>
<section class="section" id="rewards-sec" hidden><h2 class="sec-title">Rewards</h2><div data-player data-garden-journey aria-live="polite"></div></section>
<section id="practice" data-garden-journey aria-labelledby="practice-title">
<span class="gj-kicker">PRACTICE · NO WALLET OR GAS</span><h3 id="practice-title">Grow a sample Seed</h3>
<p class="gj-note">Try a shortened season. Practice points stay here and have no cash value. Your real Garden stays separate.</p>
<ol class="gj-steps"><li>Plant</li><li>Water</li><li>Review</li><li>Claim</li></ol>
<p id="practice-status" aria-live="polite"></p>
<button type="button" class="sr-button" id="practice-next"></button>
<button type="button" class="sr-button" id="practice-reset">Reset practice</button>
</section></main><script type="module" src="/player-review.mjs"></script></body></html>`;
assert.equal((markup.match(/<script\b/g) || []).length, 1);
assert.ok(!markup.includes('settlement-wallet.js'));
fs.writeFileSync(path.join(out, 'player-review.html'), markup);
await build({ entryPoints: [path.join(root, 'settlement-integration/garden/player-page.mjs')], outfile: path.join(out, 'player-review.mjs'), bundle: true, minify: true, format: 'esm', platform: 'browser', target: 'es2022', logOverride: { 'import-is-undefined': 'error' } });
console.log('Player wallet review built. No production assets or configuration changed.');
