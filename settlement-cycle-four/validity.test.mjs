import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Transaction } from '@mysten/sui/transactions';
import { inspectState, validateExpiration } from './common.mjs';
import { prepareRollover, validateRolloverSimulation } from './rollover-core.mjs';
import { createCareFixtures } from './care-fixtures.mjs';
import * as care from './care-core.mjs';

const load = name => JSON.parse(fs.readFileSync(new URL(`./verification/validity-20261207/${name}.json`, import.meta.url)));
const inputs = load('inputs'), proof = load('proof'), simulation = load('simulation');
const effects = simulation.data.simulateTransaction.effects;
const decoded = Transaction.from(effects.transaction.transactionBcs).getData();

test('captured mainnet readiness accepts the exact new Validity bytes and predecessor proof', async () => {
  const nowMs = Date.parse(simulation.data.checkpoint.timestamp);
  const state = await inspectState(inputs, proof, { nowMs });
  assert.equal(state.status, 'rollover-ready');
  assert.equal(decoded.expiration.$kind, 'Validity');
  const packet = await prepareRollover(state);
  const result = await validateRolloverSimulation(simulation, packet, state, proof, { nowMs });
  assert.equal(result.status, 'simulated');
  assert.equal(result.seasonId, '4');
});

test('Validity retains network, epoch, timestamp, nonce and proposer restrictions', () => {
  validateExpiration(decoded, effects, false);
  for (const mutate of [
    v => { v.chain = '11111111111111111111111111111111'; },
    v => { v.maxEpoch = String(BigInt(v.minEpoch) + 2n); },
    v => { v.minEpoch = null; },
    v => { v.minTimestamp = '1'; },
    v => { v.nonce = -1; },
    v => { v.allowedProposers.epoch = '1'; },
    v => { v.allowedProposers.proposers = []; },
    v => { v.allowedProposers.proposers = [4, 2]; },
    v => { v.allowedProposers.proposers = [2, 2]; },
    v => { v.allowedProposers.proposers = [-1]; },
  ]) {
    const altered = structuredClone(decoded); mutate(altered.expiration.Validity);
    assert.throws(() => validateExpiration(altered, effects, false));
  }
  const later = structuredClone(effects); later.epoch.epochId++;
  assert.throws(() => validateExpiration(decoded, later, true), /Proposer restriction expired/);
  const unrestricted = structuredClone(decoded); unrestricted.expiration.Validity.allowedProposers = null;
  validateExpiration(unrestricted, later, true);
});

test('Validity supports plant 10, water 24, receipt recovery and claim 24 with exact digests', async () => {
  const f = await createCareFixtures({ gasMode: 'address', validity: true });
  for (const action of ['plant', 'water', 'claim']) {
    const item = f[action], name = action[0].toUpperCase() + action.slice(1);
    const contexts = [item.cycle, ...(action === 'plant' ? [] : [item.planting])];
    const opts = { nowMs: item.now };
    const simulated = await care[`validate${name}Simulation`](item.simulation, item.packet, item.state, item.proof, ...contexts, opts);
    const receipt = await care[`validateConfirmed${name}`](item.confirmation, item.digest, item.proof, ...contexts, opts);
    assert.equal(simulated.status, 'simulated');
    assert.equal(receipt.digest, item.digest);
    assert.equal(Transaction.from(item.confirmation.data.transaction.transactionBcs).getData().expiration.$kind, 'Validity');
    const recovered = await care[`validateConfirmed${name}`](structuredClone(item.confirmation), item.digest, item.proof, ...contexts, opts);
    assert.equal(recovered.digest, item.digest);
    if (action !== 'claim') assert.equal(receipt.growthPoints, action === 'plant' ? '10' : '24');
    else assert.equal(receipt.rewardProcessed, true);
  }
});
