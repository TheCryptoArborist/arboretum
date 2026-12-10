function formatMist(value) {
  const amount = BigInt(value), sign = amount < 0n ? '-' : '', absolute = amount < 0n ? -amount : amount;
  const fraction = (absolute % 1000000000n).toString().padStart(9, '0').replace(/0+$/, '');
  return `${sign}${absolute / 1000000000n}${fraction ? '.' + fraction : ''} SUI`;
}

export const OWNER_PAGE = 'https://www.treegrow.xyz/admin/season-four/';
const LABELS = { rollover: 'Season started', plant: 'Seed planted', water: 'Watered to 24 GP', claim: 'Reward claimed' };
const time = value => value ? new Date(Number(value)).toLocaleString('en-US', {
  timeZone: 'America/Chicago', dateStyle: 'medium', timeStyle: 'medium' }) + ' · Central' : 'Not set yet';

export function journeyPresentation(journey) {
  const { care, receipts, state, owner } = journey;
  const phase = care?.status ?? state.status;
  const claimed = phase === 'claimed';
  if (claimed && (!receipts.claim || receipts.claim.status !== 'confirmed')) throw Error('A verified claim receipt is required.');
  const steps = Object.entries(LABELS).map(([action, label]) => ({ action, label,
    complete: receipts[action]?.status === 'confirmed', digest: receipts[action]?.digest ?? null }));
  const views = {
    'rollover-ready': ['Ready for a new season', 'Review the season start before planting.', 'Review season start'],
    'plant-ready': ['Ready to plant', 'Plant your test Seed, then save its watering reminder.', 'Review planting'],
    'waiting-water': ['Your Seed is growing', 'Return when watering opens. No wallet approval is needed now.', null],
    'water-ready': ['Time to water', 'Your first watering can grow this Seed from 10 to 24 GP.', 'Review watering'],
    'watered': ['Watering complete · 24 GP', 'Your 24 GP are recorded on Sui. Return after the growing cutoff to claim.', null],
    'claim-ready': ['Your reward is ready', 'Review the reward and network fee before approving your claim.', 'Review claim'],
    'claimed': ['Season complete', 'Your reward has been paid. No further wallet action is needed.', null],
    'expired': ['Claim window closed', 'The deadline has passed. Your recorded receipts remain available below.', null],
    'plant-window-closed': ['Planting window closed', 'There is not enough time left for the planned first watering.', null],
    'closed': ['This season is unavailable', 'Refresh status to check the latest season state.', null],
  };
  const [title, description, next] = views[phase] ?? ['Status needs review', 'Refresh to verify your garden before continuing.', null];
  const points = claimed ? receipts.claim.eligibleGrowthPoints : care?.growthPoints ?? '0';
  return { phase, title, description, owner, steps, next,
    nextHref: next ? OWNER_PAGE : null,
    points: `${points} GP${claimed ? ' claimed' : ''}`,
    pointsNote: claimed ? 'Claimed points are preserved in your receipt; the current Seed GP reset to zero after processing.' : 'Verified from the current Seed state.',
    rewardLabel: claimed ? 'Reward paid' : phase === 'claim-ready' ? 'Available reward' : 'Current reward estimate',
    reward: claimed ? formatMist(receipts.claim.rewardMist) : care?.rewardMist != null ? formatMist(care.rewardMist) : 'Not available yet',
    fee: claimed ? formatMist(receipts.claim.gasEstimateMist) : null,
    net: claimed ? formatMist(receipts.claim.netReceiveMist) : null,
    streak: care?.wateringStreak ?? '0',
    timing: [['Season started', time(receipts.rollover?.actualStartMs)], ['Watering opens', time(receipts.plant?.waterReadyMs)],
      ['Growing cutoff', time(receipts.rollover?.cutoffMs)], ['Claim deadline', time(receipts.rollover?.claimDeadlineMs)]],
    checkpoint: String(state.checkpoint.sequenceNumber), checkedAt: time(Date.parse(state.checkpoint.timestamp)),
    checkpointTime: Date.parse(state.checkpoint.timestamp),
  };
}

export function createJourneyController({ recover, render, pending, unavailable, now = Date.now, maxAge = 120000 }) {
  let inFlight = null, snapshot = null, destroyed = false;
  function clear(message) { snapshot = null; if (!destroyed) unavailable(message); }
  function expire() {
    if (snapshot && (now() - snapshot.checkpointTime > maxAge || snapshot.checkpointTime - now() > 15000)) {
      clear('This snapshot is no longer current. Refresh to verify your garden again.'); return true;
    }
    return false;
  }
  function refresh() {
    if (destroyed) return Promise.resolve(false);
    if (inFlight) return inFlight;
    snapshot = null; pending();
    inFlight = Promise.resolve().then(recover).then(result => {
      if (destroyed) return false;
      const view = journeyPresentation(result);
      if (!Number.isFinite(view.checkpointTime) || now() - view.checkpointTime > maxAge || view.checkpointTime - now() > 15000)
        throw Error('The network snapshot is stale. Refresh to try again.');
      snapshot = view; render(view); return true;
    }).catch(error => { clear(error?.message || 'The garden could not be verified.'); return false; })
      .finally(() => { inFlight = null; });
    return inFlight;
  }
  return { refresh, expire, destroy() { destroyed = true; snapshot = null; } };
}
