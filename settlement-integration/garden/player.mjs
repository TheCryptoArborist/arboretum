// Connected-player reads only. This module has no signing or transaction builder.
import { createReader } from '../reader.mjs';
import { SETTLEMENT_DEPLOYMENT } from '../deployment-config.mjs';
import { canonicalAddress, moveFields, objectMatchesRoute, normalizeSettlementFields, rewardState, routeType, u64 } from '../model.mjs';
export const PLAYER_ROUTE = Object.freeze({ ...SETTLEMENT_DEPLOYMENT, id: 'settlement', available: true, READ_ONLY: true });
const requireThat = (ok, message) => { if (!ok) throw Error(message); };
export function fresh(time, now = Date.now()) {
  requireThat(Number.isSafeInteger(time) && now - time <= 120000 && time - now <= 15000, 'Network data is stale. Refresh to check your wallet again.');
}
export const RECEIPT_QUERY = `query PlayerReceipt($digest:String!){transaction(digest:$digest){digest effects{status checkpoint{sequenceNumber}}}}`;
export function createPlayerReader({ reader = createReader(), now = Date.now, batchReceipts = false } = {}) {
  return async function readPlayer(address) {
    const owner = canonicalAddress(address);
    requireThat(owner, 'Choose a valid Sui account.');
    const snap = await reader.state(PLAYER_ROUTE.REGISTRY_ID);
    fresh(snap.nowMs, now());
    requireThat(objectMatchesRoute(snap.registry, PLAYER_ROUTE, 'Registry'), 'The test Registry identity does not match.');
    const season = normalizeSettlementFields(snap.registry, { route: PLAYER_ROUTE, nowMs: snap.nowMs });
    const objects = await reader.owned(owner, routeType(PLAYER_ROUTE, 'Seed'), snap.checkpoint);
    // Other registries are separate inventories. Malformed objects from this registry fail closed.
    const seeds = objects.filter(seed => {
      const registry = canonicalAddress(moveFields(seed).registry_id);
      requireThat(registry, 'A Seed is missing its Registry identity.');
      return registry === PLAYER_ROUTE.REGISTRY_ID;
    });
    const seen = new Set();
    for (const seed of seeds) {
      requireThat(objectMatchesRoute(seed, PLAYER_ROUTE, 'Seed'), 'A Seed has an unsupported type or version.');
      requireThat(canonicalAddress(moveFields(seed).owner) === owner, 'The Seed belongs to another wallet.');
      requireThat(!seen.has(seed.objectId), 'The Seed inventory contains a duplicate.'); seen.add(seed.objectId);
    }
    const needsHistory = seeds.some(seed => u64(moveFields(seed).season_id) !== season.seasonId);
    const processed = seeds.some(seed => moveFields(seed).reward_processed === true);
    const [archives, events] = await Promise.all([
      needsHistory ? reader.all(routeType(PLAYER_ROUTE, 'SeasonArchive'), 2000, snap.checkpoint) : [],
      processed ? reader.events(routeType(PLAYER_ROUTE, 'RewardEntitlementProcessed'), 2000, snap.checkpoint) : [],
    ]);
    const confirmed = new Map();
    if (batchReceipts) {
      const digests = [...new Set(events.filter(e => canonicalAddress(e.parsedJson?.owner) === owner &&
        seen.has(e.parsedJson?.seed_id)).map(e => e.digest))];
      for (let offset = 0; offset < digests.length; offset += 12) {
        const batch = digests.slice(offset, offset + 12);
        const params = batch.map((_, i) => '$d' + i + ':String!').join(',');
        const fields = batch.map((_, i) => 'r' + i + ':transaction(digest:$d' + i + '){digest effects{status checkpoint{sequenceNumber}}}').join(' ');
        const result = await reader.query('query PlayerReceipts(' + params + '){' + fields + '}',
          Object.fromEntries(batch.map((digest, i) => ['d' + i, digest])));
        batch.forEach((digest, i) => confirmed.set(digest, { transaction: result['r' + i] }));
      }
    }
    const rows = [];
    for (const seed of seeds) {
      const fields = moveFields(seed), seasonId = u64(fields.season_id);
      const historical = seasonId !== season.seasonId;
      const ledgers = historical ? archives.filter(a => objectMatchesRoute(a, PLAYER_ROUTE, 'SeasonArchive') && u64(moveFields(a).season_id) === seasonId) : [snap.registry];
      requireThat(ledgers.length === 1, 'A unique season archive could not be verified.');
      const matching = events.filter(e => e.type === routeType(PLAYER_ROUTE, 'RewardEntitlementProcessed') &&
        canonicalAddress(e.parsedJson?.owner) === owner && canonicalAddress(e.parsedJson?.seed_id) === canonicalAddress(seed.objectId) &&
        canonicalAddress(e.parsedJson?.registry_id) === PLAYER_ROUTE.REGISTRY_ID && u64(e.parsedJson?.season_id) === seasonId);
      requireThat(matching.length <= 1, 'Conflicting reward receipts were found.');
      const receipt = matching[0];
      if (receipt) {
        if (!confirmed.has(receipt.digest)) confirmed.set(receipt.digest, await reader.query(RECEIPT_QUERY, { digest: receipt.digest }));
        const tx = confirmed.get(receipt.digest)?.transaction;
        requireThat(tx?.digest === receipt.digest && tx.effects?.status === 'SUCCESS' && Number.isSafeInteger(tx.effects?.checkpoint?.sequenceNumber) &&
          tx.effects.checkpoint.sequenceNumber <= snap.checkpoint, 'The reward transaction is not confirmed at this checkpoint.');
      }
      const reward = rewardState(seed, ledgers[0], { route: PLAYER_ROUTE, nowMs: snap.nowMs, archive: historical, receipt });
      requireThat(reward.status !== 'unknown', reward.reason || 'The Seed reward could not be verified.');
      rows.push({ id: seed.objectId, seasonId: seasonId.toString(), growth: u64(fields.growth_points).toString(),
        streak: u64(fields.watering_streak).toString(), reward, digest: receipt?.digest ?? null });
    }
    fresh(snap.nowMs, now());
    rows.sort((a, b) => BigInt(a.seasonId) > BigInt(b.seasonId) ? -1 : BigInt(a.seasonId) < BigInt(b.seasonId) ? 1 : a.id.localeCompare(b.id));
    return { owner, checkpoint: snap.checkpoint, nowMs: snap.nowMs, season, rows, plantingIndex: canonicalAddress(moveFields(snap.registry).planted_saplings?.id) };
  };
}

// Generation tokens invalidate late network results on account/network changes and disconnect.
export function createPlayerController({ read = createPlayerReader(), render, now = Date.now }) {
  let identity = null, generation = 0, snapshot = null, pending = null, destroyed = false;
  const emit = state => { if (!destroyed) render(state); };
  function select(account, network = 'mainnet', status = 'connected') {
    const owner = canonicalAddress(account?.address);
    const valid = status === 'connected' && owner && network === 'mainnet' && account?.chains?.includes('sui:mainnet');
    const next = valid ? owner : null;
    generation++; pending = null; snapshot = null; identity = next;
    if (!valid) {
      emit({ phase: status === 'connecting' || status === 'reconnecting' ? 'connecting' : account ? 'wrong-network' : 'disconnected' });
      return Promise.resolve(false);
    }
    return refresh();
  }
  function refresh() {
    if (!identity || destroyed) return Promise.resolve(false);
    if (pending) return pending;
    const owner = identity, token = generation;
    snapshot = null; emit({ phase: 'loading', owner });
    const task = Promise.resolve().then(() => read(owner)).then(value => {
      if (destroyed || token !== generation) return false;
      requireThat(value.owner === owner, 'The returned inventory belongs to another wallet.');
      fresh(value.nowMs, now()); snapshot = value; emit({ phase: 'ready', ...value }); return true;
    }).catch(error => {
      if (!destroyed && token === generation) { snapshot = null; emit({ phase: 'unavailable', owner, message: error.message }); }
      return false;
    }).finally(() => { if (token === generation) pending = null; });
    pending = task; return task;
  }
  function expire() {
    if (!snapshot) return;
    try { fresh(snapshot.nowMs, now()); } catch (error) { snapshot = null; emit({ phase: 'unavailable', owner: identity, message: error.message }); }
  }
  return { select, refresh, expire, destroy() { generation++; destroyed = true; snapshot = null; pending = null; identity = null; } };
}
