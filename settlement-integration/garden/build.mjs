// Build a separate local/CI review artifact from the preserved original game.
// This is deliberately not called by Netlify or the production build dispatcher.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { build } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const source = path.join(root, 'dist');
const target = path.resolve(root, '../garden-integration-preview');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const baseline = JSON.parse(fs.readFileSync(path.join(root, 'settlement-cycle-four/verification/validity-hosted-20261207/candidate.json')));
assert.equal(baseline.sourceCommit, '0310a8878fcf43d8001e26c8d26d1a2e9d1d7bc0');
assert.equal(baseline.applicationFiles.length, 112);
for (const item of baseline.applicationFiles)
  assert.equal(hash(fs.readFileSync(path.join(source, item.path))), item.sha256, 'Rebuild the unchanged protected baseline first: ' + item.path);
assert.equal(hash(fs.readFileSync(path.join(root, 'netlify.toml'))), baseline.sourceConfigSha256);
fs.mkdirSync(target, { recursive: true });
for (const item of baseline.applicationFiles) {
  const file = path.join(target, item.path); fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.copyFileSync(path.join(source, item.path), file);
}
let html = fs.readFileSync(path.join(source, 'settlement-game.html'), 'utf8');
function once(before, after) { assert.equal(html.split(before).length, 2, 'Missing or ambiguous UI anchor: ' + before.slice(0, 90)); html = html.replace(before, after); }
function replaceSection(id, markup) {
  const start = html.indexOf(`<section id="${id}"`); assert.ok(start > 0);
  const end = html.indexOf('</section>', start); assert.ok(end > start);
  const old = html.slice(start, end + 10); assert.ok(!old.slice(8).includes('<section'));
  once(old, markup);
}
replaceSection('sr-registry', '<section id="sr-registry" data-garden-journey aria-label="Verified Garden progress" aria-live="polite"><h3>Checking your season</h3></section>');
replaceSection('settlement-rewards', '<section id="settlement-rewards" data-garden-journey aria-label="Verified season rewards" aria-live="polite"><h3>Checking your reward receipts</h3></section>');
once('<script type="module" src="/settlement-panel.mjs"></script>', '<script type="module" src="/garden-journey.mjs"></script>');
once('</head>', '<link rel="stylesheet" href="/garden-journey.css">\n</head>');
once('New seasons · Read-only review', 'Your Garden · Owner integration review');
once('Check the new garden on Sui mainnet. Connect a wallet only to review its owned Seeds. Transactions are disabled.',
  'Your original Garden, with automatically verified Season 4 progress and receipts. Public gameplay remains disabled.');
once('<span class="logo-sub">New seasons · Read only</span>', '<span class="logo-sub">Garden · Owner review</span>');
once('<span class="sr-route sr-route-unavailable" aria-disabled="true">New seasons <small>Unavailable · awaiting activation</small></span>',
  '<a class="sr-route" href="/garden-review.html" aria-current="page">Owner review <small>Season 4 · verified receipts</small></a>');
html = html.replaceAll('href="/settlement-game.html"', 'href="/garden-review.html"');
assert.ok(html.includes('data-review-disabled="true"'));
assert.ok(!html.includes('/settlement-panel.mjs'));
fs.writeFileSync(path.join(target, 'garden-review.html'), html);
fs.copyFileSync(path.join(root, 'settlement-integration/garden/page.css'), path.join(target, 'garden-journey.css'));
await build({ entryPoints: [path.join(root, 'settlement-integration/garden/page.mjs')], outfile: path.join(target, 'garden-journey.mjs'),
  bundle: true, minify: true, format: 'esm', platform: 'browser', target: 'es2022', legalComments: 'none',
  logOverride: { 'import-is-undefined': 'error' } });
for (const item of baseline.applicationFiles) {
  assert.equal(hash(fs.readFileSync(path.join(source, item.path))), item.sha256);
  assert.equal(hash(fs.readFileSync(path.join(target, item.path))), item.sha256);
}
const report = { ownerReviewOnly: true, publicGameplayEnabled: false, walletSignatures: false, productionFilesChanged: 0,
  existingAssetsPreserved: 112, newReviewFiles: ['garden-review.html', 'garden-journey.mjs', 'garden-journey.css'],
  output: target, sourceBaseline: baseline.sourceCommit };
fs.writeFileSync(path.join(root, '../garden-integration-build.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report));
