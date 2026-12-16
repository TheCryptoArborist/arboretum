import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createReader } from '../reader.mjs';
import { createJourneyReader, candidateDigests, OWNER } from './recovery.mjs';
import { journeyPresentation, createJourneyController } from './presentation.mjs';

const fixture = name => JSON.parse(fs.readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url)));
const canonical = value => JSON.stringify(value, (_, x) => x && !Array.isArray(x) && typeof x === 'object'
  ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x);
function replay(name = 'claimed', mutate = () => {}) {
  const records = fixture(name); mutate(records);
  const initial = records.find(x => x.request.query.startsWith('query OwnerCycleInputs')).response;
  const now = Date.parse(initial.data.checkpoint.timestamp) + 1000;
  const queues = new Map();
  for (const entry of records) { const key = canonical(entry.request); if (!queues.has(key)) queues.set(key, []); queues.get(key).push(entry.response); }
  let requests = 0;
  const reader = createReader({ fetchImpl: async (url, args) => {
    assert.equal(url, 'https://graphql.mainnet.sui.io/graphql');
    assert.equal(args.credentials, 'omit');
    const request = JSON.parse(args.body);
    assert.doesNotMatch(request.query, /\b(mutation|executeTransaction|simulateTransaction)\b/);
    const queue = queues.get(canonical(request)); assert.ok(queue?.length, 'Unexpected or unbounded query: ' + request.query.slice(0, 80));
    requests++; return { ok: true, json: async () => structuredClone(queue.shift()) };
  } });
  return { recover: createJourneyReader({ reader, now: () => now }), now, requests: () => requests };
}

test('cold recovery finds all four actual receipts without digests, wallet or local storage', async () => {
  const source = replay(), journey = await source.recover(), view = journeyPresentation(journey);
  assert.equal(source.requests(), 12);
  assert.equal(view.points, '24 GP claimed'); assert.equal(view.reward, '0.007 SUI');
  assert.equal(view.fee, '0.001575051 SUI'); assert.equal(view.net, '0.005424949 SUI');
  assert.equal(view.next, null); assert.equal(view.nextHref, null);
  assert.equal(view.steps.length, 4); assert.ok(view.steps.every(x => x.complete));
  assert.equal(journey.care.growthPoints, '0');
  assert.equal(journey.receipts.claim.digest, '8pAM66UghxheQTwjLzpZ7r1uXw5cka5mtq23T382Dqi4');
});

test('the real pre-claim snapshot recovers 24 GP independently on every refresh', async () => {
  for (let run = 0; run < 2; run++) {
    const journey = await replay('watered').recover(), view = journeyPresentation(journey);
    assert.equal(view.phase, 'watered'); assert.equal(view.points, '24 GP'); assert.equal(view.next, null);
    assert.ok(view.steps[2].complete); assert.equal(view.steps[3].complete, false);
  }
});

for (const [label, mutate] of [
  ['missing claim history', records => { records.find(x => x.request.variables.type?.endsWith('RewardEntitlementProcessed')).response.data.checkpoint.query.events.nodes = []; }],
  ['wrong event owner', records => { const nodes = records.find(x => x.request.variables.type?.endsWith('SeedWatered')).response.data.checkpoint.query.events.nodes;
    for (const node of nodes) node.sender.address = '0x' + '1'.repeat(64); }],
  ['truncated transaction bytes', records => { const receipt = records.find(x => x.request.variables.digest === '8pAM66UghxheQTwjLzpZ7r1uXw5cka5mtq23T382Dqi4'); receipt.response.data.transaction.transactionBcs = 'AAAA'; }],
  ['unindexed planting receipt', records => { const receipt = records.find(x => x.request.variables.digest === '75jZT41tgy9WA9ieSPVB7CZguVziWutvHvpAuSK6TFRk'); receipt.response.data.transaction.effects.checkpoint = null; }],
  ['incomplete history pagination', records => { const record = records.find(x => x.request.variables.type); record.response.data.checkpoint.query.events.pageInfo = { hasNextPage: true, endCursor: null }; }],
  ['wrong history checkpoint', records => { records.find(x => x.request.variables.type).response.data.checkpoint.sequenceNumber++; }],
  ['state changing during recovery', records => { records.at(-1).response.data.registries.nodes[0].digest = '11111111111111111111111111111111'; }],
]) test(`recovery never displays completion after ${label}`, async () => {
  await assert.rejects(() => replay('claimed', mutate).recover());
});

test('event discovery rejects unrelated identities and bounds candidate work', () => {
  const record = fixture('claimed').find(x => x.request.variables.type?.endsWith('SeedWatered'));
  const events = record.response.data.checkpoint.query.events.nodes.map(x => ({ type: x.contents.type.repr,
    parsedJson: x.contents.json, sender: x.sender.address, digest: x.transaction.digest }));
  const seed = '0x681e50a560b690c7b797fd8c52eaa23d8036980202066372595cb14e96c2ca99';
  assert.equal(candidateDigests('water', events, seed).length, 1);
  assert.deepEqual(candidateDigests('water', events, '0x' + '0'.repeat(64)), []);
  assert.deepEqual(candidateDigests('water', events.map(x => ({ ...x, sender: OWNER + '0' })), seed), []);
  assert.throws(() => candidateDigests('water', Array(21).fill(events.find(x => x.parsedJson.seed_id === seed)), seed), /Too many/);
});

test('refresh deduplicates pending requests; failure clears prior verified metrics', async () => {
  const source = replay(), journey = await source.recover(); let fail = false, calls = 0, view, error, loading = 0;
  const controller = createJourneyController({ recover: async () => { calls++; if (fail) throw Error('Offline'); return journey; },
    now: () => source.now, render: next => { view = next; }, pending: () => { loading++; view = null; }, unavailable: text => { view = null; error = text; } });
  const first = controller.refresh(); assert.equal(controller.refresh(), first); assert.equal(await first, true);
  assert.equal(calls, 1); assert.equal(view.points, '24 GP claimed');
  fail = true; assert.equal(await controller.refresh(), false); assert.equal(view, null); assert.equal(error, 'Offline'); assert.equal(loading, 2);
});

test('stale snapshots expire and destroyed controllers cannot repaint late results', async () => {
  const source = replay(), journey = await source.recover(); let now = source.now, renders = 0, cleared = 0;
  const controller = createJourneyController({ recover: async () => journey, now: () => now,
    render: () => renders++, pending: () => {}, unavailable: () => cleared++ });
  await controller.refresh(); now += 135000; assert.equal(controller.expire(), true); assert.equal(cleared, 1);
  await controller.refresh(); assert.equal(renders, 1); assert.equal(cleared, 2);
  let resolve; const pending = new Promise(done => { resolve = done; });
  const abandoned = createJourneyController({ recover: () => pending, now: () => source.now,
    render: () => renders++, pending: () => {}, unavailable: () => cleared++ });
  const request = abandoned.refresh(); abandoned.destroy(); resolve(journey); await request; assert.equal(renders, 1);
});

test('presentation separates growth, ready actions and receipt-confirmed payment', () => {
  const base = { owner: OWNER, state: { checkpoint: { sequenceNumber: 1, timestamp: '2026-12-10T00:00:00Z' } }, receipts: {}, care: null };
  for (const status of ['plant-ready', 'water-ready', 'claim-ready']) {
    const view = journeyPresentation({ ...base, care: { status, growthPoints: '10', rewardMist: '7000000' } });
    assert.ok(view.next); assert.equal(view.nextHref, 'https://www.treegrow.xyz/admin/season-four/');
  }
  assert.throws(() => journeyPresentation({ ...base, care: { status: 'claimed' } }), /verified claim/);
  for (const status of ['waiting-water', 'expired', 'closed', 'plant-window-closed'])
    assert.equal(journeyPresentation({ ...base, care: { status } }).next, null);
});
