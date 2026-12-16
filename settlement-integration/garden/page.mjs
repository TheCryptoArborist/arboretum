import { createJourneyReader, OWNER } from './recovery.mjs';
import { createJourneyController } from './presentation.mjs';

const panels = [...document.querySelectorAll('[data-garden-journey]')];
const element = (tag, text, className) => { const node = document.createElement(tag); if (text != null) node.textContent = text;
  if (className) node.className = className; return node; };
function scaffold(panel, title, description, busy = false) {
  panel.replaceChildren();
  const top = element('div', null, 'gj-heading');
  const heading = element('div'); heading.append(element('span', 'SEASON 4 · OWNER REVIEW', 'gj-kicker'), element('h3', title), element('p', description));
  const button = element('button', busy ? 'Checking receipts…' : 'Refresh status', 'sr-button sr-button-primary');
  button.type = 'button'; button.disabled = busy; button.addEventListener('click', () => controller.refresh());
  top.append(heading, button); panel.append(top);
  panel.append(element('p', 'Owner test wallet: ' + OWNER, 'gj-owner'));
  return panel;
}
function render(view) {
  for (const panel of panels) {
    scaffold(panel, view.title, view.description); panel.dataset.state = view.phase;
    const steps = element('ol', null, 'gj-steps');
    for (const step of view.steps) { const li = element('li', null, step.complete ? 'gj-done' : '');
      li.append(element('strong', step.label), element('span', step.complete ? 'Verified' : 'Not completed')); steps.append(li); }
    panel.append(steps);
    const metrics = element('dl', null, 'gj-metrics');
    for (const [label, value] of [['Growth Points', view.points], [view.rewardLabel, view.reward], ['Watering streak', view.streak]]) {
      const block = element('div'); block.append(element('dt', label), element('dd', value)); metrics.append(block);
    }
    panel.append(metrics, element('p', view.pointsNote, 'gj-note'));
    if (view.net) panel.append(element('p', `Network fee: ${view.fee} · Net received: ${view.net}`, 'gj-note'));
    if (view.next) { const link = element('a', view.next, 'sr-button sr-button-primary'); link.href = view.nextHref; panel.append(link);
      panel.append(element('p', 'Continue on the existing owner-test page. This Garden review cannot request a signature.', 'gj-note')); }
    const times = element('dl', null, 'gj-times');
    for (const [label, value] of view.timing) { const row = element('div'); row.append(element('dt', label), element('dd', value)); times.append(row); }
    panel.append(times);
    const details = element('details', null, 'gj-receipts'); details.append(element('summary', 'Verified receipts · found automatically'));
    for (const step of view.steps.filter(step => step.complete)) {
      const row = element('div'); row.append(element('strong', step.label), element('code', step.digest));
      const link = element('a', 'View transaction ↗'); link.href = 'https://suiscan.xyz/mainnet/tx/' + encodeURIComponent(step.digest);
      link.target = '_blank'; link.rel = 'noopener noreferrer'; row.append(link); details.append(row);
    }
    panel.append(details, element('p', `Mainnet verified · checkpoint ${view.checkpoint} · ${view.checkedAt}`, 'gj-note'));
  }
}
const controller = createJourneyController({ recover: createJourneyReader(), render,
  pending() { for (const panel of panels) { scaffold(panel, 'Checking your season', 'Finding and verifying your receipts on Sui mainnet. No digest entry or wallet connection is needed.', true); panel.dataset.state = 'loading'; } },
  unavailable(message) { for (const panel of panels) { scaffold(panel, 'Status unavailable', message); panel.dataset.state = 'unavailable';
    panel.append(element('p', 'No balances or completion state have been assumed. Your on-chain transactions are unchanged.', 'gj-note'));
    const recovery = element('a', 'Open manual receipt recovery', 'sr-button'); recovery.href = 'https://www.treegrow.xyz/admin/season-four/'; panel.append(recovery); } },
});
controller.refresh();
const timer = setInterval(() => controller.expire(), 1000);
window.addEventListener('pagehide', () => { clearInterval(timer); controller.destroy(); }, { once: true });
