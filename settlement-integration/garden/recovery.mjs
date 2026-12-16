// Read-only owner review adapter. Discovery finds candidates; the existing exact
// transaction validators establish every receipt. No wallet or storage APIs.
import { createReader } from '../reader.mjs';
import { EXPECTED, INPUTS_QUERY, INPUT_VARIABLES, PROOF_QUERY, PROOF_VARIABLES,
  CONFIRM_QUERY, CONFIRM_VARIABLES, contents, inspectState } from '../../settlement-cycle-four/common.mjs';
import { validateConfirmedRollover } from '../../settlement-cycle-four/rollover-core.mjs';
import { inspectCare, validateConfirmedPlant, validateConfirmedWater, validateConfirmedClaim,
  plantReceiptFieldVariables, PLANT_RECEIPT_FIELD_QUERY } from '../../settlement-cycle-four/care-core.mjs';

export const OWNER = EXPECTED.sender;
export const ACTIONS = Object.freeze(['rollover', 'plant', 'water', 'claim']);
const TYPES = { rollover: 'SeasonStarted', plant: 'SeedPlanted', water: 'SeedWatered', claim: 'RewardEntitlementProcessed' };
const requireThat = (condition, message) => { if (!condition) throw Error(message); };
const identity = state => JSON.stringify([state.registry, state.adminCap, ...state.ownedSeeds]
  .map(x => [x.address, x.version, x.digest]));

export function candidateDigests(action, events, seedId) {
  requireThat(ACTIONS.includes(action) && Array.isArray(events), 'Receipt discovery is incomplete.');
  const type = `${EXPECTED.packageId}::settlement::${TYPES[action]}`;
  const matches = events.filter(event => {
    const value = event.parsedJson;
    if (event.type !== type || event.sender !== OWNER || !value) return false;
    if (action === 'rollover') return value.season_id === EXPECTED.seasonId;
    if (value.seed_id !== seedId || value.owner !== OWNER) return false;
    return action !== 'claim' || (value.registry_id === EXPECTED.registryId && value.season_id === EXPECTED.seasonId);
  });
  requireThat(matches.length <= 20, 'Too many matching receipts. Manual review is required.');
  return [...new Set(matches.map(x => x.digest))];
}

export function createJourneyReader({ reader = createReader(), now = Date.now } = {}) {
  const read = async (query, variables) => {
    requireThat(!/\b(mutation|executeTransaction|simulateTransaction)\b/.test(query), 'Only public reads are allowed.');
    return { data: await reader.query(query, variables) };
  };
  return async function recover() {
    const proof = await read(PROOF_QUERY, PROOF_VARIABLES);
    const initial = await inspectState(await read(INPUTS_QUERY, INPUT_VARIABLES), proof, { nowMs: now() });
    const receipts = {};
    if (initial.status === 'rollover-ready') return { state: initial, care: null, receipts, owner: OWNER };
    requireThat(contents(initial.registry).current_season_id === '4', 'This review supports Season 4 only.');
    requireThat(initial.seasonSeeds.length <= 1, 'This review supports one owner-test Seed.');
    const seed = initial.seasonSeeds[0], seedId = seed?.address;
    const history = {};
    // Every history scan is bounded, paginated and pinned to one checkpoint.
    const needed = seed ? ACTIONS : ['rollover'];
    const scans = await Promise.all(needed.map(action => reader.events(
      `${EXPECTED.packageId}::settlement::${TYPES[action]}`, 2000, initial.checkpoint.sequenceNumber)));
    needed.forEach((action, index) => { history[action] = candidateDigests(action, scans[index], seedId); });
    async function verify(action, required) {
      const candidates = history[action] ?? [], valid = [];
      for (const digest of candidates) {
        // A candidate is never accepted on an event alone. Any unreadable or
        // invalid matching receipt leaves the view unavailable, not "complete".
        const raw = await read(CONFIRM_QUERY, { ...CONFIRM_VARIABLES, digest });
        const options = { nowMs: now() };
        let receipt;
        if (action === 'rollover') receipt = await validateConfirmedRollover(raw, digest, proof, options);
        else if (action === 'plant') {
          const variables = await plantReceiptFieldVariables(raw, digest);
          if (variables) options.unchangedPlantField = await read(PLANT_RECEIPT_FIELD_QUERY, variables);
          receipt = await validateConfirmedPlant(raw, digest, proof, receipts.rollover, options);
        } else receipt = await (action === 'water' ? validateConfirmedWater : validateConfirmedClaim)(
          raw, digest, proof, receipts.rollover, receipts.plant, options);
        valid.push(receipt);
      }
      requireThat(valid.length <= 1, 'More than one matching receipt needs manual review.');
      requireThat(!required || valid.length === 1, `The ${action} receipt is not indexed yet. Refresh to try again.`);
      if (valid.length) receipts[action] = valid[0];
    }
    await verify('rollover', true);
    if (seed) {
      await verify('plant', true);
      await verify('water', BigInt(contents(seed).watering_streak) > 1n);
      await verify('claim', contents(seed).reward_processed);
    }
    const state = await inspectState(await read(INPUTS_QUERY, INPUT_VARIABLES), proof, { nowMs: now() });
    requireThat(state.checkpoint.sequenceNumber >= initial.checkpoint.sequenceNumber && identity(initial) === identity(state),
      'Your garden changed during verification. Refresh to load the latest receipts.');
    const care = inspectCare(state, receipts.rollover, receipts.plant ?? null, { nowMs: now() });
    return { owner: OWNER, state, care, receipts };
  };
}
