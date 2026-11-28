import { visit } from './api.mjs';

async function refresh() {
  let games;
  try { ({ games } = await visit('home')); } catch { return; }
  for (const choice of document.querySelectorAll('.choice')) {
    const game = games.find(item => item.size === Number(choice.dataset.size));
    choice.querySelector('.play-label').textContent = game ? (game.complete ? 'View result' : 'Resume') : 'Play';
  }
}
window.addEventListener('pageshow', refresh);
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
// A landing page left open overnight should offer the new edition.
let midnight;
function scheduleRollover() {
  clearTimeout(midnight);
  const next = new Date();
  next.setUTCHours(24, 0, 1, 0);
  midnight = setTimeout(() => { refresh(); scheduleRollover(); }, next - Date.now());
}
scheduleRollover();
