import { visit } from './api.mjs';

function drawPreview(preview, { letters, squares, clues }) {
  preview.style.setProperty('--letters', letters);
  preview.style.setProperty('--squares', squares);
  const boxes = [];
  for (let box = 0; box < squares * squares; box++) {
    const square = document.createElement('div');
    square.className = 'preview-square';
    const roles = new Set(clues.filter(([b]) => b === box).map(([, role]) => role));
    for (let row = 0; row < letters; row++) {
      for (let col = 0; col < letters; col++) {
        const cell = document.createElement('i');
        if (roles.has(row) || roles.has(letters + col)) cell.className = 'fixed';
        square.append(cell);
      }
    }
    boxes.push(square);
  }
  preview.replaceChildren(...boxes);
}

let previewDay = '';
async function refresh() {
  let response;
  try { response = await visit('home'); } catch { return; }
  const { day, games, previews } = response;
  if (day < previewDay) return;
  for (const choice of document.querySelectorAll('.choice')) {
    if (previews && day !== previewDay) drawPreview(choice.querySelector('.size-preview'), previews[choice.dataset.size]);
    const game = games.find(item => item.size === Number(choice.dataset.size));
    choice.querySelector('.play-label').textContent = game ? (game.complete ? 'View result' : 'Resume') : 'Play';
  }
  if (previews) previewDay = day;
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
