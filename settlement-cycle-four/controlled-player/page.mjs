import './admin.mjs';
const menu = document.getElementById('menu-toggle');
menu?.addEventListener('click', () => {
  const open = document.getElementById('nav-links').classList.toggle('open');
  menu.setAttribute('aria-expanded', String(open));
});
document.getElementById('wallet-btn')?.addEventListener('click', () => {
  document.getElementById('wallet-list').scrollIntoView({ behavior: 'smooth', block: 'center' });
});
