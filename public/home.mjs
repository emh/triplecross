import { visit, formatDay } from './api.mjs';

async function refresh() {
  let day = new Date().toISOString().slice(0, 10), games = [];
  try { ({ day, games } = await visit('home')); } catch { /* The static links still work. */ }
  const date = document.querySelector('time');
  date.dateTime = day;
  date.textContent = formatDay(day);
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
