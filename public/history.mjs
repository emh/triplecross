import { post, visit } from './api.mjs';
import { formatTime } from './model.mjs';

const table = document.querySelector('table');
const status = document.getElementById('historyStatus');
const retry = document.getElementById('retry');
const end = new URLSearchParams(location.search).get('end');
const dateFormat = new Intl.DateTimeFormat(undefined, {
  month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC'
});

function appendText(cell, text, className) {
  const span = document.createElement('span');
  span.className = className;
  span.textContent = text;
  cell.append(span);
}

function showEntries(entries) {
  const body = document.createElement('tbody');
  let day, row;
  for (const entry of entries) {
    if (entry.day !== day) {
      day = entry.day;
      row = body.insertRow();
      const heading = document.createElement('th');
      heading.scope = 'row';
      const date = document.createElement('time');
      date.dateTime = day;
      date.textContent = dateFormat.format(new Date(day));
      heading.append(date);
      row.append(heading);
    }
    const cell = row.insertCell();
    const { number, size, game } = entry;
    appendText(cell, '#' + number, 'number');
    if (game) {
      appendText(cell, formatTime(game.elapsedMs), 'stat');
      appendText(cell, game.moves + (game.moves === 1 ? ' move' : ' moves'), 'stat');
      appendText(cell, game.hints + (game.hints === 1 ? ' hint' : ' hints'), 'stat');
    }
    const link = document.createElement('a');
    link.href = '../play/?size=' + size + '&day=' + day + (game?.complete ? '#finish' : '');
    link.textContent = game?.complete ? 'Results' : game ? 'Resume' : 'Play';
    const sizeName = table.tHead.rows[0].cells[cell.cellIndex].textContent;
    link.setAttribute('aria-label', link.textContent + ' · ' + sizeName + ' #' + number + ' · ' + day);
    cell.append(link);
  }
  table.tBodies[0].replaceWith(body);
}

let requestId = 0;
async function refresh() {
  const id = ++requestId;
  retry.hidden = true;
  if (table.hidden) status.textContent = 'Loading history…';
  try {
    const page = await post('history', end ? { end } : {});
    if (id !== requestId) return;
    showEntries(page.entries);
    for (const direction of ['newer', 'older']) {
      const link = document.getElementById(direction);
      link.hidden = !page[direction];
      if (page[direction]) link.href = '?end=' + page[direction];
    }
    table.hidden = false;
    status.textContent = '';
  } catch (error) {
    if (id !== requestId) return;
    status.textContent = error.message === 'Invalid history date.' ? 'This date is outside the puzzle history.' : 'Could not load puzzle history.';
    retry.hidden = false;
  }
}

retry.addEventListener('click', refresh);
window.addEventListener('pageshow', refresh);
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
visit('history').catch(() => {});
