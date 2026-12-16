import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createReader } from '../reader.mjs';
import { createPlayerReader, createPlayerController } from './player.mjs';
const records = JSON.parse(fs.readFileSync(new URL('./fixtures/player.json', import.meta.url)));
const owner = records.find(r => r.request.query.startsWith('query IntegrationOwned')).request.variables.owner;
const other = '0x' + 'a'.repeat(64);
const now = Number(records[0].response.data.checkpoint.query.clock.asMoveObject.contents.json.timestamp_ms);
const account = address => ({ address, chains: ['sui:mainnet'] });
function reader(change = () => {}, address = owner) {
  return createReader({ fetchImpl: async (_, init) => {
    const request = JSON.parse(init.body);
    assert.ok(!/mutation|executeTransaction|simulateTransaction/.test(request.query));
    if (request.query.startsWith('query IntegrationOwned') && address !== owner) request.variables.owner = owner;
    const record = records.find(r => JSON.stringify(r.request) === JSON.stringify(request));
    assert.ok(record, 'Unexpected read: ' + request.query.slice(0, 50));
    const data = structuredClone(record.response); change(data, request);
    return { ok: true, json: async () => data };
  } });
}
test('cold mainnet replay recovers four Seeds and correct per-season paid amounts', async () => {
  const value = await createPlayerReader({ reader: reader(), now: () => now })(owner);
  assert.equal(value.rows.length, 4); assert.equal(value.rows[0].seasonId, '4');
  assert.equal(value.rows[0].reward.eligibleGP, 24n); assert.equal(value.rows[0].reward.amountMist, 7000000n);
  assert.equal(value.rows[0].digest, '8pAM66UghxheQTwjLzpZ7r1uXw5cka5mtq23T382Dqi4');
  assert.equal(value.season.active, false);
});
test('ordinary empty account gets no owner receipts or inferred reward', async () => {
  const r = reader((data, req) => { if (req.query.startsWith('query IntegrationOwned')) data.data.checkpoint.query.address.objects.nodes = []; }, other);
  const value = await createPlayerReader({ reader: r, now: () => now })(other);
  assert.equal(value.owner, other); assert.deepEqual(value.rows, []);
});
for (const [name, change] of [
  ['wrong owner', (d,q) => { if(q.query.startsWith('query IntegrationOwned')) d.data.checkpoint.query.address.objects.nodes[0].contents.json.owner = other; }],
  ['wrong Registry type', (d,q) => { if(q.query.startsWith('query IntegrationState')) d.data.checkpoint.query.registry.asMoveObject.contents.type.repr = '0x2::bad::Registry'; }],
  ['failed receipt transaction', (d,q) => { if(q.query.startsWith('query PlayerReceipt')) d.data.transaction.effects.status = 'FAILURE'; }],
  ['future receipt transaction', (d,q) => { if(q.query.startsWith('query PlayerReceipt')) d.data.transaction.effects.checkpoint.sequenceNumber = 999999999; }],
  ['missing archive', (d,q) => { if(q.query.startsWith('query IntegrationAll')) d.data.checkpoint.query.objects.nodes = []; }],
  ['pagination failure', (d,q) => { if(q.query.startsWith('query IntegrationOwned')) d.data.checkpoint.query.address.objects.pageInfo = {hasNextPage:true,endCursor:null}; }],
  ['bad reward amount', (d,q) => { if(q.query.startsWith('query IntegrationEvents')) d.data.checkpoint.query.events.nodes.forEach(e => {e.contents.json.amount_mist = '999999999';}); }],
]) test(name + ' fails closed', async () => {
  await assert.rejects(createPlayerReader({ reader: reader(change), now: () => now })(owner));
});
test('unindexed receipt says processed, never zero or paid', async () => {
  const r = reader((d,q) => { if(q.query.startsWith('query IntegrationEvents')) d.data.checkpoint.query.events.nodes = []; });
  const value = await createPlayerReader({ reader:r, now:()=>now })(owner);
  assert.ok(value.rows.every(r => r.reward.status === 'processed' && r.reward.amountMist === null));
});
test('late old-account result cannot overwrite new account or disconnection', async () => {
  const pending = [], states = [];
  const c = createPlayerController({ read: address => new Promise(resolve => pending.push({address,resolve})), render:s=>states.push(s), now:()=>now });
  const a = c.select(account(owner)); await Promise.resolve();
  const b = c.select(account(other)); await Promise.resolve();
  pending[1].resolve({owner:other,nowMs:now,rows:[]}); await b;
  pending[0].resolve({owner,nowMs:now,rows:[{privateOldRow:true}]}); await a;
  assert.equal(states.at(-1).owner, other);
  const late = c.refresh(); await Promise.resolve(); c.select(null, 'mainnet', 'disconnected');
  pending[2].resolve({owner:other,nowMs:now,rows:[]}); await late;
  assert.equal(states.at(-1).phase, 'disconnected');
});
test('wrong network, reconnecting and missing chain do not read', async () => {
  let calls=0; const states=[]; const c=createPlayerController({read:()=>{calls++;},render:s=>states.push(s)});
  await c.select(account(owner),'testnet'); await c.select(account(owner),'mainnet','reconnecting');
  await c.select({address:owner,chains:[]}); assert.equal(calls,0); assert.equal(states.at(-1).phase,'wrong-network');
});
test('refresh deduplication, stale expiry, failure and destroy clear or suppress results', async () => {
  const states=[]; let time=now, fail=false, calls=0;
  const c=createPlayerController({read:async owner=>{calls++; if(fail)throw Error('offline'); return {owner,nowMs:now,rows:[]};},render:s=>states.push(s),now:()=>time});
  const first=c.select(account(owner)); assert.equal(first,c.refresh()); await first; assert.equal(calls,1);
  time+=120001; c.expire(); assert.equal(states.at(-1).phase,'unavailable'); assert.equal(states.at(-1).rows,undefined);
  fail=true; await c.refresh(); assert.equal(states.at(-1).message,'offline');
  const count=states.length; c.destroy(); await c.refresh(); assert.equal(states.length,count);
});
