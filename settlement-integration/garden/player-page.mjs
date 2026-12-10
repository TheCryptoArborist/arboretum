import { createDAppKit } from '@mysten/dapp-kit-core';
import { SuiGraphQLClient } from '@mysten/sui/graphql';
import { createPlayerController } from './player.mjs';
import { rewardPresentation } from '../ui/panel.mjs';

const kit = createDAppKit({ networks: ['mainnet'], defaultNetwork: 'mainnet', autoConnect: true,
  storageKey: 'arboretum-player-review-wallet', slushWalletConfig: null,
  createClient: network => new SuiGraphQLClient({ network, url: 'https://graphql.mainnet.sui.io/graphql' }) });
const $ = id => document.getElementById(id);
const el = (tag, text, cls) => { const node = document.createElement(tag); if (text != null) node.textContent = text; if (cls) node.className = cls; return node; };
const panels = [...document.querySelectorAll('[data-player]')];
const time = ms => new Date(Number(ms)).toLocaleString('en-US', { timeZone: 'America/Chicago' }) + ' Central';
function render(state) {
  const title = { disconnected: 'Connect to see your Garden', connecting: 'Connecting your wallet', 'wrong-network': 'Choose a Sui mainnet account', loading: 'Checking your Seeds', unavailable: 'Wallet status unavailable', ready: 'Your test Garden' }[state.phase];
  for (const panel of panels) {
    panel.replaceChildren(el('span', 'PLAYER WALLET REVIEW · TEST INVENTORY', 'gj-kicker'), el('h3', title));
    panel.dataset.state = state.phase;
    if (state.owner) panel.append(el('p', 'Selected wallet: ' + state.owner, 'gj-owner'));
    if (state.phase !== 'ready') {
      panel.append(el('p', state.message || (state.phase === 'disconnected' ? 'Connecting shares your public address. It costs no gas and requests no signature.' : 'Balances from another wallet are never carried over.'), 'gj-note'));
    } else {
      const season = state.season;
      panel.append(el('p', `Season ${season.seasonId} · ${season.active ? (season.paused ? 'Paused' : 'Growing') : season.seasonStartMs === 0n ? 'Not started' : season.nowMs < season.seasonStartMs ? 'Scheduled' : 'Growing period ended'}`, 'gj-note'));
      panel.append(el('p', 'This is test inventory. Planting, watering, purchases and claims are not enabled on this wallet-review page.', 'gj-note'));
      if (season.seasonEndMs > 0n) panel.append(el('p', `Growing cutoff: ${time(season.seasonEndMs)} · Claim deadline: ${time(season.claimDeadlineMs)}`, 'gj-note'));
      if (!state.rows.length) panel.append(el('h4', 'No Seeds in this test Garden'), el('p', 'This wallet has no Seeds in the selected test Registry. Your owner-test receipts belong to their original wallet.', 'gj-note'));
      for (const row of state.rows) {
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
const controller = createPlayerController({ render });
let lastIdentity = null;
function connectionChanged() {
  const c = kit.stores.$connection.get(), network = kit.stores.$currentNetwork.get();
  const key = JSON.stringify([c.status, c.account?.address, c.account?.chains, network]);
  if (key !== lastIdentity) { lastIdentity = key; controller.select(c.account, network, c.status); }
  $('wallet-btn').textContent = c.isConnected ? 'Accounts' : 'Connect wallet';
  const select = $('player-accounts'); select.replaceChildren();
  for (const a of c.wallet?.accounts || []) { const option = el('option', a.address); option.value = a.address; option.selected = a.address === c.account?.address; select.append(option); }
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
  try { await fn(); } catch (error) { $('player-wallet-error').textContent = error.message || 'Wallet connection was not completed.'; }
}
$('player-connect-button').onclick = () => action(async () => {
  const wallet = kit.stores.$wallets.get()[Number($('player-wallets').value)];
  if (!wallet) throw Error('Select an installed Sui wallet.');
  await kit.connectWallet({ wallet });
});
$('player-accounts').onchange = () => action(() => {
  const account = kit.stores.$connection.get().wallet?.accounts.find(a => a.address === $('player-accounts').value);
  if (!account) throw Error('This account is no longer available.');
  kit.switchAccount({ account });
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
for (const a of document.querySelectorAll('a[data-player-tab]')) a.onclick = event => { event.preventDefault(); navigate(a.hash.slice(1)); };
$('menu-toggle').onclick = () => { const open = $('nav-links').classList.toggle('open'); $('menu-toggle').setAttribute('aria-expanded', String(open)); };
navigate('garden-sec');
const timer = setInterval(() => controller.expire(), 1000);
window.addEventListener('pagehide', () => { clearInterval(timer); unsubs.forEach(fn => fn()); controller.destroy(); }, { once: true });
