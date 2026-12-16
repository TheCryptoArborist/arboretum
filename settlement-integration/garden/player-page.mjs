import { createDAppKit } from '@mysten/dapp-kit-core';
import { SuiGraphQLClient } from '@mysten/sui/graphql';
import { createPlayerController, createPlayerReader, fresh } from './player.mjs';
import { createReader } from '../reader.mjs';
import { gardenSummary, totals, treePage, usedThisSeason } from './readiness.mjs';
import { rewardPresentation, formatMist } from '../ui/panel.mjs';

const kit = createDAppKit({ networks: ['mainnet'], defaultNetwork: 'mainnet', autoConnect: true,
  storageKey: 'arboretum-player-review-wallet', slushWalletConfig: null,
  createClient: network => new SuiGraphQLClient({ network, url: 'https://graphql.mainnet.sui.io/graphql' }) });
const $ = id => document.getElementById(id);
const el = (tag, text, cls) => { const node = document.createElement(tag); if (text != null) node.textContent = text; if (cls) node.className = cls; return node; };
const panels = [...document.querySelectorAll('[data-player]')];
const time = ms => new Date(Number(ms)).toLocaleString('en-US', { timeZone: 'America/Chicago' }) + ' Central';
const reader = createReader();
function treePicker(state) {
  const box = el('div', null, 'tree-list');
  const label = el('label', 'Your directly held NFTrees');
  const select = el('select');
  label.htmlFor = select.id = 'tree-select';
  const more = el('button', 'Load more NFTrees', 'sr-button');
  const check = el('button', 'Check selected NFTree', 'sr-button');
  const note = el('p', '', 'gj-note');
  note.setAttribute('role', 'status');
  box.append(label, select, check, more, note);
  const trees = new Map(), cursors = new Set();
  let cursor = null, request = 0;
  async function load() {
    const token = ++request;
    check.disabled = more.disabled = select.disabled = true;
    note.textContent = 'Looking for NFTrees in this account…';
    try {
      fresh(state.nowMs);
      const page = await treePage(reader, state, cursor);
      if (!box.isConnected || token !== request) return;
      fresh(state.nowMs);
      if ((page.next && cursors.has(page.next)) || page.trees.some(tree => trees.has(tree.id))) throw Error('Repeated inventory page.');
      for (const tree of page.trees) {
        trees.set(tree.id, tree);
        select.add(new Option(tree.name + ' · …' + tree.id.slice(-8), tree.id));
      }
      cursor = page.next;
      cursors.add(cursor);
      more.hidden = !cursor;
      more.disabled = false;
      select.hidden = check.hidden = !trees.size;
      check.disabled = select.disabled = !trees.size;
      note.textContent = trees.size ? trees.size + ' loaded. Check a tree to see whether it was used this season.' :
        'No NFTrees found in this account. You can still try the practice Garden below.';
    } catch {
      note.textContent = 'NFTrees unavailable. Refresh wallet status to try again.';
    }
  }
  select.onchange = () => { request++; check.disabled = false; note.textContent = 'Check this tree to see its planting history.'; };
  check.onclick = async () => {
    const token = ++request, tree = trees.get(select.value);
    check.disabled = true;
    note.textContent = 'Checking planting history…';
    try {
      fresh(state.nowMs);
      const used = await usedThisSeason(reader, state, tree);
      if (!box.isConnected || token !== request) return;
      fresh(state.nowMs);
      note.textContent = tree.name + (used ? ' · Already used' : ' · No planting recorded') + ' in Season ' + state.season.seasonId + '. Public planting is closed.';
    } catch {
      if (token === request) note.textContent = 'History unavailable. Refresh wallet status to try again.';
    } finally { if (token === request) check.disabled = false; }
  };
  more.onclick = load;
  more.hidden = true;
  queueMicrotask(() => { if (box.isConnected) load(); });
  return box;
}

function render(state) {
  const title = { disconnected: 'Connect to see your Garden', connecting: 'Connecting your wallet', 'wrong-network': 'Choose a Sui mainnet account', loading: 'Checking your Seeds', unavailable: 'Wallet status unavailable', ready: 'Your test Garden' }[state.phase];
  for (const panel of panels) {
    panel.replaceChildren(el('span', 'PLAYER WALLET REVIEW · TEST INVENTORY', 'gj-kicker'), el('h3', title));
    panel.dataset.state = state.phase;
    if (state.owner) panel.append(el('p', 'Selected wallet: ' + state.owner, 'gj-owner'));
    if (state.phase !== 'ready') {
      panel.append(el('p', state.message || (state.phase === 'disconnected' ? 'Connecting shares your public address. It costs no gas and requests no signature.' : 'Balances from another wallet are never carried over.'), 'gj-note'));
    } else {
      const garden = panel.closest('#garden-sec') !== null;
      const { current, title } = gardenSummary(state);
      const { season } = state;
      panel.querySelector('h3').textContent = garden
        ? (title === 'Season complete' ? 'Season ' + season.seasonId + ' complete' : 'Season ' + season.seasonId + ' · ' + title)
        : 'Your reward history';
      if (garden) {
        if (season.seasonEndMs > 0n) panel.append(el('p', 'Growing cutoff · ' + time(season.seasonEndMs) + ' — Claim deadline · ' + time(season.claimDeadlineMs), 'gj-note'));
        panel.append(treePicker(state));
        if (!current.length) panel.append(el('h4', 'No Seeds this season'), el('p', 'Explore the practice cycle below. Previous seasons are in Rewards.', 'gj-note'));
      } else {
        const summary = totals(state.rows);
        if (summary.count) panel.append(el('p', summary.count + (summary.count === 1 ? ' verified receipt' : ' verified receipts') +
          ' · ' + summary.points + ' GP claimed · ' + formatMist(summary.paid) + ' paid before gas'));
        if (summary.pending) panel.append(el('p', summary.pending + ' pending receipts excluded from totals.', 'gj-note'));
        if (!state.rows.length) panel.append(el('h4', 'No Seeds in this test Garden'));
      }
      for (const row of garden ? current : state.rows) {
        const card = el('article', null, 'gj-player-seed'); card.dataset.seed = row.id;
        const reward = rewardPresentation(row.reward, 'settlement');
        card.append(el('h4', `Season ${row.seasonId} Seed`), el('code', row.id, 'gj-owner'), el('p', reward.label));
        const points = row.reward.status === 'paid' || row.reward.status === 'processed_zero' ? `${row.reward.eligibleGP} GP claimed` : row.reward.status === 'processed' ? 'Claimed GP awaiting receipt' : `${row.growth} GP`;
        const metrics = el('dl', null, 'gj-metrics');
        for (const [name, value] of [['Growth Points', points], [reward.amountLabel, reward.amount], ['Watering streak', row.streak]]) {
          const item = el('div'); item.append(el('dt', name), el('dd', value)); metrics.append(item);
        }
        card.append(metrics, el('p', reward.reason, 'gj-note'));
        if (row.digest) { const link = el('a', 'View reward transaction ↗'); link.href = 'https://suiscan.xyz/mainnet/tx/' + encodeURIComponent(row.digest); link.target = '_blank'; link.rel = 'noopener noreferrer'; card.append(link); }
        panel.append(card);
      }
      panel.append(el('p', `Sui mainnet · checkpoint ${state.checkpoint} · ${time(state.nowMs)}`, 'gj-note'));
    }
    if (state.owner) { const refresh = el('button', 'Refresh wallet status', 'sr-button'); refresh.disabled = state.phase === 'loading'; refresh.onclick = () => controller.refresh(); panel.append(refresh); }
  }
}
const controller = createPlayerController({ render, read: createPlayerReader({ reader, batchReceipts: true }) });
let lastIdentity = null;
function connectionChanged() {
  const c = kit.stores.$connection.get(), network = kit.stores.$currentNetwork.get();
  const key = JSON.stringify([c.status, c.account?.address, c.account?.chains, network]);
  if (key !== lastIdentity) { lastIdentity = key; controller.select(c.account, network, c.status); }
  $('wallet-btn').textContent = c.isConnected ? 'Accounts' : 'Connect wallet';
  const select = $('player-accounts'); select.replaceChildren();
  for (const a of c.wallet?.accounts || []) { const option = el('option', a.address.slice(0, 10) + '…' + a.address.slice(-8)); option.value = a.address; option.selected = a.address === c.account?.address; select.append(option); }
  $('player-connected').hidden = !c.isConnected;
  $('player-connect').hidden = c.isConnected;
}
function walletList() {
  const select = $('player-wallets'); select.replaceChildren();
  for (const [index, wallet] of kit.stores.$wallets.get().entries()) { const option = el('option', wallet.name); option.value = String(index); select.append(option); }
  if (!select.options.length) select.append(el('option', 'No compatible Sui wallet detected'));
  $('player-connect-button').disabled = !kit.stores.$wallets.get().length;
}
async function action(fn) {
  $('player-wallet-error').textContent = '';
  try { await fn(); } catch (error) { lastIdentity = null; connectionChanged(); $('player-wallet-error').textContent = error.message || 'Wallet connection was not completed.'; }
}
$('player-connect-button').onclick = () => action(async () => {
  const wallet = kit.stores.$wallets.get()[Number($('player-wallets').value)];
  if (!wallet) throw Error('Select an installed Sui wallet.');
  await kit.connectWallet({ wallet });
});
$('player-accounts').onchange = () => action(() => {
  const account = kit.stores.$connection.get().wallet?.accounts.find(a => a.address === $('player-accounts').value);
  if (!account) throw Error('This account is no longer available.');
  return kit.switchAccount({ account });
});
$('player-disconnect').onclick = () => action(async () => {
  controller.select(null, 'mainnet', 'disconnected'); await kit.disconnectWallet();
});
$('wallet-btn').onclick = () => { $('player-wallet-panel').open = true; $('player-wallet-panel').scrollIntoView({ block: 'center', behavior: 'smooth' }); };
const unsubs = [kit.stores.$connection.subscribe(connectionChanged), kit.stores.$currentNetwork.subscribe(connectionChanged), kit.stores.$wallets.subscribe(walletList)];
function navigate(id) {
  for (const name of ['garden-sec', 'rewards-sec']) { $(name).hidden = name !== id; $(name).style.display = name === id ? 'block' : 'none'; }
  for (const a of document.querySelectorAll('a[data-player-tab]')) a.setAttribute('aria-current', a.hash === '#' + id ? 'page' : 'false');
  $('nav-links').classList.remove('open'); $('menu-toggle').setAttribute('aria-expanded', 'false');
}
for (const a of document.querySelectorAll('a[data-player-tab]')) a.onclick = event => { event.preventDefault(); history.replaceState(null, '', a.hash); navigate(a.hash.slice(1)); $(a.hash.slice(1)).scrollIntoView(); };
$('menu-toggle').onclick = () => { const open = $('nav-links').classList.toggle('open'); $('menu-toggle').setAttribute('aria-expanded', String(open)); };
document.querySelector('a[href="#practice"]').onclick = () => {
  $('nav-links').classList.remove('open');
  $('menu-toggle').setAttribute('aria-expanded', 'false');
};
navigate(location.hash === '#rewards-sec' ? 'rewards-sec' : 'garden-sec');
const timer = setInterval(() => controller.expire(), 1000);
window.addEventListener('pageshow', event => { if (event.persisted) controller.refresh(); });
window.addEventListener('pagehide', event => { if (event.persisted) return; clearInterval(timer); unsubs.forEach(fn => fn()); controller.destroy(); });

const practice = [
  ['Plant a practice Seed', 'Start with an empty plot. Practice skips the real waiting periods.'],
  ['Water practice Seed', '10 GP · Streak 1. In the controlled test, the first watering opens after 21 hours and 36 minutes.'],
  ['Review practice reward', '24 GP · Streak 2. In the Garden, wait until growing ends to review your reward.'],
  ['Claim practice points', '24 GP ready. In a live season, check your share of the pool and the network fee before approving.'],
  ['Practice again', 'Practice complete · 24 GP claimed. Your practice Seed has 0 GP remaining. No funds moved.'],
];
const practiceKey = 'arboretum:practice:v1';
let step = 0;
try { step = Number(sessionStorage.getItem(practiceKey)); } catch { /* Allow practice with storage disabled. */ }
function showPractice() {
  if (!Number.isInteger(step) || step < 0 || step >= practice.length) step = 0;
  $('practice-next').textContent = practice[step][0];
  $('practice-status').textContent = practice[step][1];
  $('practice-reset').hidden = !step || step === 4;
  document.querySelectorAll('#practice li').forEach((li, i) => {
    li.classList.toggle('gj-done', i < step);
    if (i === step) li.setAttribute('aria-current', 'step');
    else li.removeAttribute('aria-current');
  });
  try { sessionStorage.setItem(practiceKey, String(step)); }
  catch { $('practice-status').textContent += ' This tab cannot save practice progress.'; }
}
$('practice-next').onclick = () => { step = (step + 1) % practice.length; showPractice(); };
$('practice-reset').onclick = () => { step = 0; showPractice(); };
showPractice();
