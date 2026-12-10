// Local controlled Garden only. Not part of the production/Netlify dispatcher.
import '../../settlement-integration/garden/build-player.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import assert from 'node:assert/strict';
const source = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(source, '../..');
const out = path.resolve(root, '../garden-integration-preview');
const garden = fs.readFileSync(path.join(out, 'player-review.html'), 'utf8');
const head = garden.slice(0, garden.indexOf('</head>')).replace('<title>', '<title>Controlled test · ');
let header = garden.match(/<header>[\s\S]*?<\/header>/)[0];
header = header.replaceAll('data-player-tab', '').replace('href="#garden-sec"', 'href="#cycle-status"')
  .replace('href="#rewards-sec"', 'href="/player-review.html#rewards-sec"').replace('Garden · Player review', 'Garden · Controlled test');
let main = fs.readFileSync(path.join(source, 'index.html'), 'utf8').match(/<main\b[\s\S]*?<\/main>/)[0];
main = main.replace('One watering.<br><span>A full cycle.</span>', 'Your Garden.<br><span>A controlled cycle.</span>')
  .replaceAll('7MLWVofmU1wnoNjqVwYEm3WxRpjMF8AddqojX48YYFKL', '8pAM66UghxheQTwjLzpZ7r1uXw5cka5mtq23T382Dqi4')
  .replaceAll('href="/settlement-game.html"', 'href="/player-review.html"')
  .replace('SUI MAINNET · SEASON 4 · OWNER TEST', 'SUI MAINNET · SEASON 5 · CONTROLLED TEST');
const html = `${head}<link rel="stylesheet" href="/controlled-player.css"></head><body>${header}
<p class="controlled-banner">Controlled test for wallet ending 45c4. Public gameplay remains closed. <a href="/player-review.html">Wallet inventory and past rewards ↗</a></p>
${main}<script type="module" src="/controlled-player.mjs"></script></body></html>`;
assert.equal((html.match(/<script\b/g) || []).length, 1);
assert.ok(!html.includes('settlement-wallet.js'));
fs.writeFileSync(path.join(out, 'garden-test.html'), html);
fs.writeFileSync(path.join(out, 'player-review.html'), garden.replace('Player wallet review · Test inventory only · Public gameplay remains closed.',
  'Player wallet review · Test inventory only · Public gameplay remains closed. <a href="/garden-test.html">Open controlled Season 5 test ↗</a>'));
fs.writeFileSync(path.join(out, 'controlled-player.css'), fs.readFileSync(path.join(source, 'admin.css'), 'utf8') + `
body{background:linear-gradient(#050b12cc,#050b12dd),url('/background6.jpg') center/cover fixed;color:#e2f9ec}
:root{--accent:#61ffca;--text:#e2f9ec;--muted:#bfd6ce}
.controlled-banner{max-width:1160px;margin:2rem auto 0;padding:0 1rem;font-size:.8rem;line-height:1.8}
.controlled-banner a{color:#80efc6}main.wrap{max-width:1160px;padding-bottom:2rem}
.card{background:linear-gradient(135deg,#071d18f5,#0c0f1df5);border-color:#61ffca44}
header{position:relative;top:auto}.hero{padding-top:1rem}.hero h1{font-size:clamp(2rem,5vw,3.5rem)}
@media(max-width:600px){header .logo-sub{font-size:.45rem;letter-spacing:.03em}header .logo{min-width:0}.hero-character{opacity:.35}}
`);
const sdk = path.join(root, 'settlement-cycle-four/node_modules/@mysten/sui');
const manifest = JSON.parse(fs.readFileSync(path.join(sdk, 'package.json')));
assert.equal(manifest.version, '3.1.1');
const alias = Object.fromEntries(Object.entries(manifest.exports).filter(([,value]) => typeof value.import === 'string')
  .map(([key,value]) => ['@mysten/sui' + key.slice(1), path.join(sdk, value.import)]));
const result = await build({ entryPoints: [path.join(source, 'page.mjs')], outfile: path.join(out, 'controlled-player.mjs'), bundle: true,
  alias, metafile: true,
  format: 'esm', platform: 'browser', target: 'es2022', minify: true, legalComments: 'none', logOverride: { 'import-is-undefined': 'error' } });
assert.ok(!Object.keys(result.metafile.inputs).some(file => file.replaceAll('\\','/').startsWith('node_modules/@mysten/sui/')), 'The wallet adapter must not pull in the root SDK 2 decoder.');
console.log('Controlled Garden built at /garden-test.html; mainnet execution requires Peter’s explicit wallet approval.');
