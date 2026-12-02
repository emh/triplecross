import { newId, post, visit } from './api.mjs';
import {applyMove,completed,emptyGame,formatTime,puzzleData,puzzleNumber,crossing,matchingWords,moveHistoryStatus,preferredAxis} from './model.mjs';

const $=id=>document.getElementById(id);
const board=$('board'), bank=$('bank'), removeWord=$('removeWord'), hint=$('hint');
const howTo = $('howTo'), finish = $('finish');
const names = { 2: 'Tiny', 3: 'Small', 4: 'Medium', 5: 'Large' };
const sizeTags = { 2: 'XS', 3: 'S', 4: 'M', 5: 'L' };
const params = new URLSearchParams(location.search);
const requested = Number(params.get('size'));
const tutorial = params.get('mode') === 'tutorial';
const category = tutorial ? 2 : Object.hasOwn(names, requested) ? requested : 3;
const practice = params.get('mode') === 'practice';
for (const [size, name] of Object.entries(names)) {
  const current = Number(size) === category;
  if (!practice && !current) continue;
  const tag = document.createElement(practice ? 'a' : 'abbr');
  tag.className = 'edition-tag';
  tag.textContent = sizeTags[size];
  tag.title = name;
  tag.setAttribute('aria-label', name);
  if (current) tag.setAttribute('aria-current', 'true');
  if (practice) tag.href = '?size=' + size + '&mode=practice';
  tag.dataset.size = size;
  $('sizeTags').append(tag);
}
const round = { size: category };
if (!practice && !tutorial && params.has('day')) round.day = params.get('day');
if (practice) {
  round.practiceId = history.state?.practiceId ?? newId();
  history.replaceState({ ...history.state, practiceId: round.practiceId }, '');
}
const newPractice = $('newPractice');
let puzzle, game, won = false, busy = false, noticeTimer;
let lineFilter = null, clockStart = null;
let pendingPlacement = null;
let guide;
const cellEls=[];
function buildBoard(){
  board.replaceChildren();cellEls.length=0;
  const size=puzzle.size;
  document.querySelector('main').dataset.size=size;
  board.style.setProperty('--grid-side',puzzle.gridSide);
  document.querySelector('main').style.setProperty('--size',size);
  board.setAttribute('aria-label',puzzle.boxes.length+' '+size+' by '+size+' word squares');
  for(const b of puzzle.boxes){
    const group=document.createElement('div');
    group.className='box';group.role='group';group.setAttribute('aria-label','Box '+(b+1));
    for(let n=0;n<puzzle.cellCount;n++){
      const el=document.createElement('button');
      el.type='button';el.tabIndex=-1;el.className='cell';el.dataset.box=b;el.dataset.n=n;group.append(el);cellEls.push(el);
    }
    board.append(group);
  }
}
function wordListScroller(){
  return getComputedStyle(bank).overflowY==='visible'?document.scrollingElement:bank;
}
function elapsedNow() {
  return game.elapsedMs + (clockStart === null ? 0 : performance.now() - clockStart);
}
function updateClock() {
  if (!game) return;
  game.elapsedMs = elapsedNow();
  clockStart = won || document.hidden || howTo.open ? null : performance.now();
}
let lastCheckpoint = 0;
function checkpoint() {
  if (guide && game) {
    const snapshot = { ...game, elapsedMs: Math.floor(elapsedNow()), hints: game.hints.map(s => [s, puzzle.answer[s]]) };
    history.replaceState({ ...history.state, tutorial: { snapshot, step: guide.step, selection: lineFilter } }, '');
    return;
  }
  if (!game || won) return;
  const elapsedMs = Math.floor(elapsedNow());
  if (elapsedMs <= lastCheckpoint) return;
  lastCheckpoint = elapsedMs;
  post('time', { ...round, elapsedMs }, true).catch(() => { lastCheckpoint = 0; });
}
function acceptSnapshot(snapshot) {
  const localTime = game ? elapsedNow() : 0;
  for (const [slot, word] of snapshot.hints) puzzle.answer[slot] = word;
  game = { ...snapshot, hints: snapshot.hints.map(([slot]) => slot) };
  won = snapshot.complete;
  if (!won) game.elapsedMs = Math.max(localTime, game.elapsedMs);
  clockStart = null;
  updateClock();
}
function announce(s){$('live').textContent=s;}
function renderResults(){
  finish.hidden = !won;
  if (!won) return;
  const time = formatTime(game.elapsedMs);
  const moves = game.moves, hints = game.hints.length;
  $('shareText').value = `I finished Triple Cross ${sizeTags[round.size]} #${puzzleNumber(puzzle.bank)} in ${time} with ${moves} ${moves === 1 ? 'move' : 'moves'} and ${hints} ${hints === 1 ? 'hint' : 'hints'}.`;
  $('shareText').hidden = true;
  $('shareStatus').textContent = '';
  $('finish-time').textContent=time;
  $('finish-hints').textContent=String(game.hints.length);
  $('finish-moves').textContent=String(game.moves);
}
function notice(s){
  clearTimeout(noticeTimer);const el=$('notice');el.textContent=s;el.hidden=!s;
  if(s){announce(s);noticeTimer=setTimeout(()=>el.hidden=true,1800);}
}
function slotDesc(s){return 'box '+(1+puzzle.boxOf(s))+', '+puzzle.names[s%puzzle.stride];}
function selectedSlot(selection=lineFilter){
  if(!selection)return null;
  const {box,n,axis}=selection;
  return puzzle.roleAt(box,Math.floor(n/puzzle.size),n%puzzle.size,axis);
}
function selectedWord(){
  if(!lineFilter)return null;
  const {box,n,axis}=lineFilter;
  return crossing(puzzle,game,box,Math.floor(n/puzzle.size),n%puzzle.size)[axis];
}
function clearSelection(){
  const scroll=lineFilter?.scrollBefore??wordListScroller().scrollTop;
  lineFilter=null;render();wordListScroller().scrollTop=scroll;
  announce('All words.');
}
function selectLine(cell, {activate=true}={}){
  let axis=lineFilter?.axis??0;
  if(activate){
    const onSelectedLine=selectedSlot({...cell,axis})===selectedSlot();
    axis=onSelectedLine ? 1-axis : preferredAxis(puzzle,game,cell.box,cell.n,axis);
  }
  const scrollBefore=lineFilter?.scrollBefore??wordListScroller().scrollTop;
  lineFilter={...cell,axis,scrollBefore};
  const count=render();
  wordListScroller().scrollTop=0;
  const entry=selectedWord();
  const detail=entry ? entry.word+(entry.fixed?', fixed.':', can be replaced or removed.') :
    count+' matching '+(count===1?'word.':'words.');
  announce(slotDesc(selectedSlot())+', '+detail);
}
function highlightSelection(){
  if(won)return;
  const slot=selectedSlot();
  if(slot==null)return;
  const base=puzzle.boxOf(slot)*puzzle.cellCount;
  for(const n of puzzle.cellsOf(slot))cellEls[base+n].classList.add('highlighted');
}
function span(cls,text){const el=document.createElement('span');el.className=cls;el.textContent=text;return el;}
function drawBoard(){
  for(const box of puzzle.boxes)for(let n=0;n<puzzle.cellCount;n++){
    const r=Math.floor(n/puzzle.size),c=n%puzzle.size,el=cellEls[box*puzzle.cellCount+n];
    const [a,d]=crossing(puzzle,game,box,r,c);
    el.replaceChildren();el.className='cell';
    let label='Box '+(box+1)+', row '+(r+1)+', column '+(c+1);
    if(a||d){
      const hits=[a,d].filter(Boolean);
      if(hits.some(h=>h.fixed))el.classList.add('fixed');
      label+=', '+hits.map(h=>h.word+' '+(puzzle.axisOf(h.slot)?'down':'across')+(h.fixed?', fixed':'')).join(', ');
      if(a&&d&&a.letter!==d.letter) {
        el.classList.add('split');el.append(span('half across',a.letter),span('half down',d.letter));
      }else el.textContent=hits[0].letter;
    }else label+=', empty';
    el.setAttribute('aria-label',label);
  }
  highlightSelection();
}
function buildBank(){
  const actions=$('bankActions');
  bank.replaceChildren(actions);
  for(const w of puzzle.bank){
    const el=document.createElement('button');el.type='button';el.dataset.word=w;el.className='tile';el.setAttribute('aria-label',w);
    const strip=span('strip','');for(const l of w)strip.append(span('',l));
    el.append(strip);bank.insertBefore(el,actions);
  }
}
function syncHistoryButtons() {
  const available = game && !busy && !won && (!guide || guide.accepts('undo', {}));
  const history = guide && game ? moveHistoryStatus(game) : game;
  $('undo').disabled = !available || !history.canUndo;
  $('redo').disabled = !available || !history.canRedo;
}
function setBusy(value) {
  busy = value;
  newPractice.disabled = busy;
  syncHistoryButtons();
}
function render(){
  drawBoard();
  syncHistoryButtons();
  const slot=selectedSlot(), entry=selectedWord();
  bank.hidden=won||Boolean(entry?.fixed);
  const matches=slot!==null&&!bank.hidden ? new Set(matchingWords(puzzle,game,slot)) : null;
  if(!bank.hidden){
    for(const tile of bank.querySelectorAll('.tile')){
      tile.hidden=!!matches&&!matches.has(tile.dataset.word);
      tile.disabled=slot===null;
      if(entry)tile.setAttribute('aria-pressed',String(tile.dataset.word===entry.word));
      else tile.removeAttribute('aria-pressed');
    }
  }
  removeWord.hidden=won||!entry||entry.fixed;
  if(!removeWord.hidden){
    const label='Remove '+entry.word+' from '+slotDesc(slot);
    removeWord.setAttribute('aria-label',label);
    removeWord.title=label;
  }
  renderResults();
  hint.disabled=won||Boolean(entry?.fixed);
  hint.title=slot===null?'Reveal a random word':'Reveal '+slotDesc(slot);
  $('noMatches').hidden=won||matches?.size!==0;
  guide?.update(lineFilter, slot, won);
  return matches?.size??puzzle.bank.length;
}
async function play(action, details = {}) {
  if (!game || busy || won) return false;
  setBusy(true);
  board.setAttribute('aria-busy', 'true');
  try {
    let refreshed = false;
    if (guide) {
      if (!guide.accepts(action, details)) {
        notice('Try the outlined move.');
        return false;
      }
      const error = applyMove(puzzle, game, { action, ...details });
      if (error) throw new Error(error);
      won = game.complete = completed(puzzle, game);
      updateClock();
      guide.advance();
      checkpoint();
    } else {
      const result = await post('action', {
        ...round, revision: game.revision, elapsedMs: Math.floor(elapsedNow()), action, ...details
      });
      acceptSnapshot(result.game);
      refreshed = result.refreshed;
    }
    notice('');
    render();
    if (won) {
      announce('Puzzle complete.');
      $('shareResult').focus();
    }
    else if (refreshed) notice('Board updated from your saved game.');
    else {
      const messages = { hint: 'Hint added.', remove: 'Word removed.', undo: 'Move undone.', redo: 'Move redone.' };
      announce(messages[action] ?? details.word + ' placed.');
    }
    return true;
  } catch (error) {
    notice(error.message === 'Failed to fetch' ? 'Connection lost. Try your move again.' : error.message);
    return false;
  } finally {
    setBusy(false);
    board.removeAttribute('aria-busy');
  }
}
board.addEventListener('click',e=>{
  const cell=e.target.closest('.cell');
  if(won||busy||!cell)return;
  board.focus({preventScroll:true});
  selectLine({box:Number(cell.dataset.box),n:Number(cell.dataset.n)});
});
bank.addEventListener('click',async e=>{
  const tile=e.target.closest('.tile'), slot=selectedSlot();
  if(won||slot===null||bank.hidden||!tile||tile.hidden||tile.disabled)return;
  const word=tile.dataset.word;
  if(busy){
    // A quick second tap can arrive before the Worker confirms the first.
    if(pendingPlacement?.slot===slot && pendingPlacement.word===word)pendingPlacement.clear=true;
    return;
  }
  if(word===game.mine[slot]){
    await play('remove', { slot });
    return;
  }
  pendingPlacement={slot,word,clear:false};
  const placed=await play('place', { word, slot });
  const clear=pendingPlacement.clear;
  pendingPlacement=null;
  if(placed && clear && game.mine[slot]===word)await play('remove', { slot });
});
async function removeSelectedWord(){
  const slot = selectedSlot();
  if (slot === null || !game.mine[slot]) return;
  if (await play('remove', { slot })) {
    wordListScroller().scrollTop = 0;
    board.focus({ preventScroll: true });
  }
}
removeWord.addEventListener('click',removeSelectedWord);
$('undo').addEventListener('click', () => play('undo'));
$('redo').addEventListener('click', () => play('redo'));
document.addEventListener('click',e=>{
  if(!lineFilter||won||howTo.open)return;
  if(!e.target.closest('#board, button, a, dialog'))clearSelection();
}, {capture:true});
hint.addEventListener('click', () => play('hint', {slot:selectedSlot()}));
$('shareResult').addEventListener('click', async () => {
  const field = $('shareText'), status = $('shareStatus');
  const text = field.value;
  try {
    if (navigator.share && (!navigator.canShare || navigator.canShare({ text }))) {
      await navigator.share({ text });
      return;
    }
  } catch (error) {
    if (error.name === 'AbortError') return;
  }
  try {
    await navigator.clipboard.writeText(text);
    status.textContent = 'Result copied to clipboard.';
  } catch {
    status.textContent = 'Select and copy your result.';
    field.hidden = false;
    field.focus();
    field.select();
  }
});

document.addEventListener('keydown',e=>{
  if(!game||busy||won||howTo.open||e.altKey||e.ctrlKey||e.metaKey)return;
  if(e.key==='Escape'&&lineFilter){
    clearSelection();board.focus({preventScroll:true});return;
  }
  if(e.target!==board)return;
  const {box,n}=lineFilter??{box:0,n:0};
  if(e.key==='Enter'||e.key===' '){
    e.preventDefault();selectLine({box,n});return;
  }
  if(e.key==='Delete'||e.key==='Backspace'){
    e.preventDefault();removeSelectedWord();return;
  }
  const offsets={ArrowUp:[-1,0],ArrowDown:[1,0],ArrowLeft:[0,-1],ArrowRight:[0,1]};
  const delta=offsets[e.key];
  if(!delta)return;
  e.preventDefault();
  const width=puzzle.width;
  const r=Math.floor(box/puzzle.gridSide)*puzzle.size+Math.floor(n/puzzle.size)+delta[0];
  const c=box%puzzle.gridSide*puzzle.size+n%puzzle.size+delta[1];
  selectLine(puzzle.cellFromWorld((r+width)%width,(c+width)%width),{activate:false});
});
$('openHelp').addEventListener('click', () => {
  howTo.showModal();
  updateClock();
  howTo.querySelector('.help-copy').scrollTop = 0;
});
howTo.addEventListener('close', () => {
  updateClock();
  if (document.activeElement === document.body) board.focus({ preventScroll: true });
});
document.addEventListener('visibilitychange', () => {
  updateClock();
  if (document.hidden) checkpoint();
});
window.addEventListener('pagehide', () => {
  if (game) game.elapsedMs = elapsedNow();
  clockStart = null;
  checkpoint();
});
window.addEventListener('pageshow', updateClock);
setInterval(() => { if (clockStart !== null) checkpoint(); }, 30000);

async function openPuzzle() {
  const loading = $('loading');
  loading.textContent = practice ? 'Loading practice puzzle…' : 'Loading puzzle…';
  try {
    if (tutorial) {
      const { createGuide, tutorialBoard } = await import('./tutorial.mjs');
      const saved = history.state?.tutorial;
      guide = createGuide(saved?.step);
      document.querySelector('main').dataset.mode = 'tutorial';
      $('tutorialCongrats').hidden = false;
      $('tutorialLink').hidden = true;
      showPuzzle({
        board: tutorialBoard,
        game: saved?.snapshot ?? { ...emptyGame(puzzleData(tutorialBoard)), complete: false }
      }, saved?.selection);
    } else {
      const result = await post('start', practice ? { ...round, previousPracticeId: history.state?.previousPracticeId } : round);
      if (!practice) round.day = result.day;
      showPuzzle(result);
    }
    loading.hidden = true;
    if (won && location.hash === '#finish') finish.scrollIntoView({ block: 'nearest' });
  } catch {
    loading.textContent = 'The puzzle could not be loaded. ';
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.textContent = 'Try again';
    retry.addEventListener('click', openPuzzle, { once: true });
    loading.append(retry);
  }
}
function showPuzzle(result, selection = null) {
  const rulesVersion = result.board.rulesVersion ?? 1;
  puzzle = puzzleData({ ...result.board, rulesVersion });
  game = null;
  lineFilter = selection;
  lastCheckpoint = 0;
  acceptSnapshot(result.game);
  const edition = tutorial ? 'Tutorial' : (practice ? 'Practice #' : '#') + puzzleNumber(result.board.bank);
  $('edition').textContent = edition;
  newPractice.hidden = !practice;
  document.title = names[round.size] + ' ' + edition + ' · Triple Cross';
  buildBoard();
  buildBank();
  render();
}

async function changePractice(size, control) {
  if (!practice || !game || busy) return;
  setBusy(true);
  control.setAttribute('aria-busy', 'true');
  try {
    const practiceId = newId();
    const result = await post('start', { size, practiceId, previousPracticeId: round.practiceId });
    checkpoint();
    const url = new URL(location.href);
    url.searchParams.set('size', size);
    history.replaceState({ ...history.state, practiceId }, '', url);
    round.practiceId = practiceId;
    round.size = size;
    for (const tag of $('sizeTags').children) {
      if (Number(tag.dataset.size) === size) tag.setAttribute('aria-current', 'true');
      else tag.removeAttribute('aria-current');
    }
    notice('');
    showPuzzle(result);
    announce(names[size] + ' ' + $('edition').textContent);
  } catch {
    notice('Could not get a new puzzle. Try again.');
  } finally {
    control.removeAttribute('aria-busy');
    setBusy(false);
  }
}
newPractice.addEventListener('click', () => changePractice(round.size, newPractice));
$('sizeTags').addEventListener('click', event => {
  const tag = event.target.closest('a');
  if (!tag || !game || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  const size = Number(tag.dataset.size);
  if (size !== round.size) changePractice(size, tag);
});
visit('play').catch(() => {});
openPuzzle();
