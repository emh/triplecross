import {boxes,puzzleData,emptyGame,addHint,crossing,matchingWords,completed,attempt,remove} from './model.mjs';

const $=id=>document.getElementById(id);
const board=$('board'), bank=$('bank'), removeWord=$('removeWord');
const storageRoot='triple-cross.game.v1';
const howTo=$('howTo'), finish=$('finish'), helpSeenKey='triple-cross.how-to-seen';
const books=new Map(await Promise.all([3,4,5].map(async size=>{
  const file=size===3?'./puzzles.json':'./puzzles-'+size+'.json';
  const response=await fetch(file);
  if(!response.ok)throw Error('Could not load the '+size+'-letter puzzles.');
  return [size,(await response.json()).map(puzzleData)];
})));
const sessions=new Map();
let size=3,layouts,deck,puzzle,game,won,noticeTimer,bankScroll=0;
let lineFilter=null;
let clockStart=null;
const cellEls=[];
function buildBoard(){
  board.replaceChildren();cellEls.length=0;
  document.querySelector('main').dataset.size=size;
  document.querySelector('main').style.setProperty('--size',size);
  board.setAttribute('aria-label','Nine '+size+' by '+size+' word squares');
  for(const button of $('lengths').children)button.setAttribute('aria-pressed',String(Number(button.dataset.length)===size));
  for(const b of boxes){
    const group=document.createElement('div');
    group.className='box';group.role='group';group.setAttribute('aria-label','Box '+(b+1));
    for(let n=0;n<puzzle.cellCount;n++){
      const el=document.createElement('button');
      el.type='button';el.tabIndex=-1;el.className='cell';el.dataset.box=b;el.dataset.n=n;group.append(el);cellEls.push(el);
    }
    board.append(group);
  }
}
function storageKey(){return size===3?storageRoot:storageRoot+'.'+size;}
function wordListScroller(){
  return getComputedStyle(bank).overflowY==='visible'?document.scrollingElement:bank;
}
function shuffledDeck(){
  const order=layouts.map((_,i)=>i);
  for(let i=order.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[order[i],order[j]]=[order[j],order[i]];}return order;
}
function persist({pause=false}={}){
  const now=performance.now();
  if(clockStart!==null)game.elapsedMs+=now-clockStart;
  clockStart=pause||won||document.hidden||howTo.open?null:now;
  const data={deck,game,bankScroll:lineFilter?.scrollBefore??wordListScroller().scrollTop,signature:puzzle.answer.join('')};
  sessions.set(size,data);
  try{localStorage.setItem(storageKey(),JSON.stringify(data));localStorage.setItem(storageRoot+'.size',String(size));}catch{}
}
function restore(){
  try{
    const stored=sessions.get(size)??JSON.parse(localStorage.getItem(storageKey()));
    const p=layouts[stored.deck[0]],g=stored.game;
    const hints=g.hints??[];
    if(!p || !stored.deck.every(i=>Number.isInteger(i)&&layouts[i]) || new Set(stored.deck).size!==stored.deck.length ||
      stored.signature!==p.answer.join('') || !Array.isArray(hints) || new Set(hints).size!==hints.length ||
      !hints.every(i=>Number.isInteger(i)&&i>=0&&i<p.answer.length&&!p.given[i]&&g.mine[i]===null) ||
      g.mine.length!==p.answer.length || !g.mine.every((w,i)=>w===null||(!p.given[i]&&p.allowed.has(w))) ||
      !Number.isSafeInteger(g.moves)||g.moves<0)throw Error();
    deck=stored.deck;puzzle=p;game={mine:g.mine,hints,moves:g.moves,elapsedMs:g.elapsedMs,statsCoverage:g.statsCoverage};bankScroll=Number.isFinite(stored.bankScroll)?stored.bankScroll:0;
    if(!Number.isFinite(game.elapsedMs)||game.elapsedMs<0){
      if(game.moves||hints.length||game.mine.some(Boolean)){
        game.statsCoverage=completed(puzzle,game)?'unrecorded':'partial';
      }
      game.elapsedMs=0;
    }
  }catch{deck=shuffledDeck();puzzle=layouts[deck[0]];game=emptyGame(puzzle);bankScroll=0;}
  won=completed(puzzle,game);
}
function announce(s){$('live').textContent=s;}
function formatTime(ms){
  const seconds=Math.floor(ms/1000);
  const hours=Math.floor(seconds/3600);
  const minutes=Math.floor(seconds/60)%60;
  const pad=n=>String(n).padStart(2,'0');
  return (hours?hours+':'+pad(minutes):String(minutes))+':'+pad(seconds%60);
}
function showFinish(){
  if(!won||finish.open)return;
  const unrecorded=game.statsCoverage==='unrecorded';
  $('finish-time').textContent=unrecorded?'—':formatTime(game.elapsedMs);
  $('finish-hints').textContent=String(game.hints.length);
  $('finish-moves').textContent=String(game.moves);
  finish.showModal();
}
function notice(s){
  clearTimeout(noticeTimer);const el=$('notice');el.textContent=s;el.hidden=!s;
  if(s){announce(s);noticeTimer=setTimeout(()=>el.hidden=true,1800);}
}
function slotDesc(s){return 'box '+(1+puzzle.boxOf(s))+', '+puzzle.names[s%puzzle.stride];}
function selectedSlot(){
  if(!lineFilter)return null;
  const {box,n,axis}=lineFilter;
  return puzzle.roleAt(box,Math.floor(n/size),n%size,axis);
}
function selectedWord(){
  if(!lineFilter)return null;
  const {box,n,axis}=lineFilter;
  return crossing(puzzle,game,box,Math.floor(n/size),n%size)[axis];
}
function clearSelection(){
  const scroll=lineFilter?.scrollBefore??wordListScroller().scrollTop;
  lineFilter=null;render();wordListScroller().scrollTop=scroll;
  announce('All words.');
}
function cycleLine(cell){
  const sameCell=lineFilter?.box===cell.box&&lineFilter.n===cell.n;
  const scrollBefore=lineFilter?.scrollBefore??wordListScroller().scrollTop;
  if(!sameCell){
    lineFilter={...cell,axis:lineFilter?.axis??0,switched:false,scrollBefore};
  }else if(lineFilter.switched){
    lineFilter=null;
  }else{
    lineFilter.axis=1-lineFilter.axis;
    lineFilter.switched=true;
  }
  const count=render();
  wordListScroller().scrollTop=lineFilter?0:scrollBefore;
  if(!lineFilter){announce('All words.');return;}
  const entry=selectedWord();
  const detail=entry ? entry.word+(entry.fixed?', fixed.':', can be removed.') :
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
  for(const box of boxes)for(let n=0;n<puzzle.cellCount;n++){
    const r=Math.floor(n/size),c=n%size,el=cellEls[box*puzzle.cellCount+n];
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
  bank.replaceChildren();
  for(const w of puzzle.bank){
    const el=document.createElement('button');el.type='button';el.dataset.word=w;el.className='tile';el.setAttribute('aria-label',w);
    const strip=span('strip','');for(const l of w)strip.append(span('',l));
    el.append(strip);bank.append(el);
  }
}
function render(){
  drawBoard();
  const slot=selectedSlot(), entry=selectedWord();
  const matches=slot!==null&&!entry ? new Set(matchingWords(puzzle,game,slot)) : null;
  bank.hidden=won||!!entry;
  if(!bank.hidden){
    for(const tile of bank.children){
      tile.hidden=!!matches&&!matches.has(tile.dataset.word);
      tile.disabled=slot===null;
    }
  }
  removeWord.hidden=won||!entry||entry.fixed;
  if(!removeWord.hidden){
    const label='Remove '+entry.word+' from '+slotDesc(slot);
    removeWord.setAttribute('aria-label',label);
    removeWord.title=label;
  }
  $('result').hidden=!won;
  $('hint').disabled=won;
  $('noMatches').hidden=won||matches?.size!==0;
  return matches?.size??puzzle.bank.length;
}
function updateAfterPlay(message){
  won=completed(puzzle,game);
  notice('');persist();render();
  if(won)showFinish();else announce(message);
}
board.addEventListener('click',e=>{
  const cell=e.target.closest('.cell');
  if(won||!cell)return;
  board.focus({preventScroll:true});
  cycleLine({box:Number(cell.dataset.box),n:Number(cell.dataset.n)});
});
bank.addEventListener('click',e=>{
  const tile=e.target.closest('.tile'), slot=selectedSlot();
  if(won||slot===null||bank.hidden||!tile||tile.hidden||tile.disabled)return;
  const word=tile.dataset.word;
  const msg=attempt(puzzle,game,word,slot);
  if(msg){notice(msg);return;}
  updateAfterPlay(word+', '+slotDesc(slot));
  if(!won&&e.detail===0)removeWord.focus({preventScroll:true});
});
function removeSelectedWord(){
  const slot=selectedSlot();
  if(won||slot===null)return;
  const word=game.mine[slot];
  if(!remove(puzzle,game,slot))return;
  updateAfterPlay(word+' removed from '+slotDesc(slot)+'.');
  wordListScroller().scrollTop=0;
  board.focus({preventScroll:true});
}
removeWord.addEventListener('click',removeSelectedWord);
document.addEventListener('click',e=>{
  if(!lineFilter||won||howTo.open||finish.open)return;
  if(e.clientY>=board.getBoundingClientRect().bottom&&e.target.matches('#bank, #noMatches, .top, main, body, html'))clearSelection();
});
$('hint').addEventListener('click',()=>{
  if(won)return;
  const slot=addHint(puzzle,game);
  if(slot===null){notice('Remove a placed word to make room for a hint.');return;}
  updateAfterPlay(puzzle.answer[slot]+' fixed in '+slotDesc(slot)+'.');
});
function newPuzzle(){
  if(finish.open)finish.close();
  clockStart=null;
  const last=deck.shift();
  if(!deck.length){deck=shuffledDeck();if(deck[0]===last)deck.push(deck.shift());}
  puzzle=layouts[deck[0]];game=emptyGame(puzzle);won=false;wordListScroller().scrollTop=0;lineFilter=null;
  window.scrollTo(0,0);notice('');buildBank();render();persist();announce('New puzzle.');
}
$('next').addEventListener('click',newPuzzle);
$('playAgain').addEventListener('click',()=>{
  newPuzzle();
  board.focus({preventScroll:true});
});
$('result').addEventListener('click',showFinish);
$('closeFinish').addEventListener('click',()=>finish.close());
finish.addEventListener('close',()=>{
  if(won)$('result').focus({preventScroll:true});
});

document.addEventListener('keydown',e=>{
  if(won||howTo.open||finish.open||e.altKey||e.ctrlKey||e.metaKey)return;
  if(e.key==='Escape'&&lineFilter){
    clearSelection();board.focus({preventScroll:true});return;
  }
  if(e.target!==board)return;
  const {box,n}=lineFilter??{box:0,n:0};
  if(e.key==='Enter'||e.key===' '){
    e.preventDefault();cycleLine({box,n});return;
  }
  if(e.key==='Delete'||e.key==='Backspace'){
    e.preventDefault();removeSelectedWord();return;
  }
  const offsets={ArrowUp:[-1,0],ArrowDown:[1,0],ArrowLeft:[0,-1],ArrowRight:[0,1]};
  const delta=offsets[e.key];
  if(!delta)return;
  e.preventDefault();
  const width=puzzle.width;
  const r=Math.floor(box/3)*size+Math.floor(n/size)+delta[0];
  const c=box%3*size+n%size+delta[1];
  cycleLine(puzzle.cellFromWorld((r+width)%width,(c+width)%width));
});
function openMode(length){
  size=length;layouts=books.get(size);lineFilter=null;
  restore();buildBoard();buildBank();render();wordListScroller().scrollTop=bankScroll;persist();
  if(won)showFinish();
}
$('lengths').addEventListener('click',e=>{
  const length=Number(e.target.closest('button')?.dataset.length);
  if(!books.has(length)||length===size)return;
  persist({pause:true});notice('');window.scrollTo(0,0);openMode(length);
  announce(length+'-letter puzzle.');
});
document.addEventListener('visibilitychange',()=>persist());
window.addEventListener('pagehide',()=>persist({pause:true}));
window.addEventListener('pageshow',()=>persist());
try{const stored=Number(localStorage.getItem(storageRoot+'.size'));if(books.has(stored))size=stored;}catch{}
openMode(size);

function openHelp(){
  howTo.showModal();
  persist();
  howTo.querySelector('.help-copy').scrollTop=0;
}
$('openHelp').addEventListener('click',openHelp);
howTo.addEventListener('close',()=>{
  try{localStorage.setItem(helpSeenKey,'1');}catch{}
  persist();
  if(document.activeElement===document.body)board.focus({preventScroll:true});
});
let helpSeen=false;
try{helpSeen=localStorage.getItem(helpSeenKey)==='1';}catch{}
if(!helpSeen&&!won)openHelp();
