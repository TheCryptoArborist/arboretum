import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createReader, objectData } from '../reader.mjs';
import { createPlayerReader } from './player.mjs';
import { totals, treePage, usedThisSeason, gardenSummary } from './readiness.mjs';

const records = JSON.parse(fs.readFileSync(new URL('./fixtures/player-six.json', import.meta.url)));
const owner = records.find(r => r.request.query.startsWith('query IntegrationOwned')).request.variables.owner;
const now = () => Number(records[0].response.data.checkpoint.query.clock.asMoveObject.contents.json.timestamp_ms);
function replay(mutate = () => {}) {
  return createReader({ fetchImpl: async (_, init) => {
    const req = JSON.parse(init.body);
    const rec = records.find(r => JSON.stringify(r.request) === JSON.stringify(req));
    assert.ok(rec, 'unexpected query');
    const data = structuredClone(rec.response);
    mutate(data.data, req.query);
    return { ok: true, json: async () => data };
  } });
}
const read = reader => createPlayerReader({ reader, now, batchReceipts: true })(owner);
test('six-season account separates current Garden and verified gross totals', async () => {
  const state = await read(replay());
  const summary = gardenSummary(state);
  assert.equal(summary.current.length, 1);
  assert.equal(summary.current[0].seasonId, '6');
  assert.equal(summary.current[0].growth, '0');
  assert.equal(summary.current[0].reward.eligibleGP, 24n);
  assert.deepEqual(totals(state.rows), { paid: 42000000n, points: 88n, count: 6, pending: 0 });
  assert.deepEqual(totals([{ reward: { status: 'estimate', amountMist: 5n } }, { reward: { status: 'processed' } }]),
    { paid: 0n, points: 0n, count: 0, pending: 1 });
});
test('a mismatched digest in a batched receipt never contributes to a payout', async () => {
  await assert.rejects(read(replay((data, q) => {
    if (q.startsWith('query PlayerReceipts')) data.r0.digest = data.r1.digest;
  })), /not confirmed/);
});
test('tree pages reject foreign collection, missing identity, duplicate and checkpoint drift', async () => {
  const snap = await read(replay());
  for (const mutate of [
    cp => { cp.sequenceNumber++; },
    cp => { cp.query.address.objects.nodes[0].contents.type.repr = 'wrong'; },
    cp => { delete cp.query.address.objects.nodes[0].contents.json.id; },
    cp => { cp.query.address.objects.nodes.push(cp.query.address.objects.nodes[0]); },
  ]) await assert.rejects(treePage(replay(data => mutate(data.checkpoint)), snap));
});
test('planting follows the NFTree ID across owners and seasons', async () => {
  const snap = await read(replay());
  const raw = JSON.parse(fs.readFileSync(new URL('../../settlement-cycle-four/season-six/verification/mainnet/fields.json', import.meta.url))).data.checkpoint.query.plantedSapling;
  const tree = { id: raw.asMoveObject.contents.json.name };
  const reader = { object: async (key, cp) => {
    assert.equal(key, raw.address); assert.equal(cp, snap.checkpoint);
    return objectData(raw);
  } };
  assert.equal(await usedThisSeason(reader, snap, tree), false);
  raw.asMoveObject.contents.json.value = '6';
  assert.equal(await usedThisSeason(reader, snap, tree), true);
  raw.asMoveObject.contents.json.value = '7';
  await assert.rejects(usedThisSeason(reader, snap, tree), /Invalid NFTree season/);
});
