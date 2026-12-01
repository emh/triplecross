// Each board has a distinct bank. Its six-digit label survives library reordering.
export function puzzleNumber(bank) {
  let hash = 2166136261;
  for (const word of [...bank].sort()) {
    for (const letter of word) hash = Math.imul(hash ^ letter.charCodeAt(0), 16777619);
  }
  return 100000 + (hash >>> 0) % 900000;
}
const range = count => Array.from({length:count}, (_,i) => i);

export function puzzleData(raw) {
  const size = raw.size ?? raw.rows[0].length;
  const gridSide = raw.gridSide ?? 3;
  const boxes = range(gridSide*gridSide);
  const stride = 2*size;
  const positions = range(size);
  const roles = range(stride);
  const given = Array(boxes.length*stride).fill(null);
  for (const [b,s,w] of raw.clues) given[b*stride+s] = w;
  // The Worker has the solution. The browser learns only the hints it uses.
  const answer = raw.rows
    ? raw.rows.flatMap(rows => [...rows,...positions.map(c=>rows.map(w=>w[c]).join(''))])
    : Array(given.length).fill(null);
  const names = size===3 ? ['top row','middle row','bottom row','left column','middle column','right column']
    : roles.map(s=>(s<size?'row ':'column ')+(s%size+1));
  // Different axes occupy disjoint ranges. Each full line spans one band of boxes.
  const lines=given.map((_,slot)=>{
    const box=Math.floor(slot/stride), role=slot%stride;
    if(raw.rulesVersion===1)return role;
    if(role<size)return Math.floor(box/gridSide)*size+role;
    return gridSide*size+(box%gridSide)*size+role-size;
  });
  return {
    bank:raw.bank, allowed:new Set(raw.bank), given, answer, size, stride, roles, names, lines,
    gridSide, boxes, cellCount:size*size, width:gridSide*size,
    boxOf:slot=>Math.floor(slot/stride),
    axisOf:slot=>Number(slot%stride>=size),
    roleAt:(box,r,c,axis)=>box*stride+(axis?size+c:r),
    opposite:slot=>slot-slot%stride+(slot%stride+size)%stride,
    cellsOf(slot){
      const role=slot%stride;
      return positions.map(i=>role<size ? role*size+i : i*size+role-size);
    },
    cellFromWorld(r,c){
      return {box:Math.floor(r/size)*gridSide+Math.floor(c/size),n:r%size*size+c%size};
    }
  };
}
export const emptyGame = p => ({
  mine:Array(p.answer.length).fill(null),hints:[],moves:0,elapsedMs:0
});
function fixedWord(p,state,slot){
  return p.given[slot] ?? (state.hints.includes(slot)?p.answer[slot]:null);
}
function placedLines(p,state,lift=null){
  return p.given.map((_,slot)=>fixedWord(p,state,slot)??(slot===lift?null:state.mine[slot]));
}
export function crossing(p,state,box,r,c,lift=-1) {
  return [0,1].map(axis=>{
    const slot=p.roleAt(box,r,c,axis);
    const fixed=fixedWord(p,state,slot);
    const word=fixed ?? (lift===slot?null:state.mine[slot]);
    return word ? {slot,word,letter:word[axis?r:c],fixed:!!fixed} : null;
  });
}
// Reuse one snapshot while checking every candidate for a selected line.
function placementCheck(p,state,slot){
  const placed=placedLines(p,state);
  const before=placed.map((_,s)=>effective(p,placed,s));
  const index=slot%p.size, boxStart=p.boxOf(slot)*p.stride;
  const crossStart=p.opposite(slot)-index;
  return word=>{
    for(let i=0;i<p.size;i++){
      const cross=placed[crossStart+i];
      if(cross && cross[index]!==word[i])return false;
    }
    placed[slot]=word;
    const after=before.slice();
    after[slot]=word;
    for(let i=0;i<p.size;i++)after[crossStart+i]=effective(p,placed,crossStart+i);
    for(let s=boxStart;s<boxStart+p.stride;s++){
      if(s!==slot && after[s]===before[s])continue;
      const entry=after[s];
      if(!entry)continue;
      if(!p.allowed.has(entry))return false;
      for(let other=0;other<after.length;other++){
        if(other!==s && after[other]===entry &&
          (p.boxOf(other)===p.boxOf(s)||p.lines[other]===p.lines[s]))return false;
      }
    }
    return true;
  };
}
export function matchingWords(p,state,slot){
  const fixed=fixedWord(p,state,slot);
  if(fixed)return [fixed];
  return p.bank.filter(placementCheck(p,state,slot));
}
// All perpendicular placements can complete a line without an explicit drop.
function effective(p,lines,slot) {
  if(lines[slot])return lines[slot];
  const index=slot%p.size, opposite=p.opposite(slot)-index;
  let word='';
  for(let i=0;i<p.size;i++){
    const cross=lines[opposite+i];
    if(!cross)return null;
    word+=cross[index];
  }
  return word;
}
export function preferredAxis(p,state,box,n,currentAxis){
  const placed=placedLines(p,state);
  const row=Math.floor(n/p.size), col=n%p.size;
  const rowFilled=Boolean(effective(p,placed,p.roleAt(box,row,col,0)));
  const colFilled=Boolean(effective(p,placed,p.roleAt(box,row,col,1)));
  if(rowFilled===colFilled)return currentAxis;
  return rowFilled ? 1 : 0;
}
export function addHint(p,state,random=Math.random,slot=null){
  if(slot===null){
    const placed=placedLines(p,state), missing=[], incorrect=[];
    for(let s=0;s<p.answer.length;s++){
      const word=effective(p,placed,s);
      if(word===p.answer[s] || fixedWord(p,state,s))continue;
      if(!placementCheck(p,state,s)(p.answer[s]))continue;
      if(word)incorrect.push(s);
      else missing.push(s);
    }
    const targets=missing.length?missing:incorrect;
    if(!targets.length)return null;
    slot=targets[Math.floor(random()*targets.length)];
  }else{
    if(!Number.isInteger(slot)||slot<0||slot>=p.answer.length||fixedWord(p,state,slot))return null;
    if(!placementCheck(p,state,slot)(p.answer[slot]))return null;
  }
  state.mine[slot]=null;
  state.hints.push(slot);
  return slot;
}
// Inspect only the evidence on the board, including words made entirely by crossings.
export function inspectBoard(p,state,lift=null) {
  const placed=placedLines(p,state,lift);
  const words=placed.map((_,slot)=>effective(p,placed,slot));
  const conflicts=new Set();
  for(const box of p.boxes) {
    for(let r=0;r<p.size;r++)for(let c=0;c<p.size;c++){
      const across=p.roleAt(box,r,c,0),down=p.roleAt(box,r,c,1);
      if(placed[across]&&placed[down]&&placed[across][c]!==placed[down][r]){
        conflicts.add(across);conflicts.add(down);
      }
    }
  }
  // Both rules use completed lines, whether dropped directly or spelled by crossings.
  function record(seen,word,slot){
    if(seen.has(word)){
      conflicts.add(seen.get(word));conflicts.add(slot);
    }else seen.set(word,slot);
  }
  const byLine=Array.from({length:2*p.width},()=>new Map());
  for(const box of p.boxes){
    const inBox=new Map();
    for(const role of p.roles){
      const slot=box*p.stride+role,word=words[slot];
      if(!word)continue;
      if(!p.allowed.has(word))conflicts.add(slot);
      record(inBox,word,slot);
      record(byLine[p.lines[slot]],word,slot);
    }
  }
  return {conflicts,complete:!conflicts.size&&words.every(Boolean)};
}
export function completed(p,state){return inspectBoard(p,state).complete;}
export function attempt(p,state,word,to,from=null) {
  if(!p.allowed.has(word)||!Number.isInteger(to)||to<0||to>=p.given.length)return 'Choose a word and a line.';
  if(from!==null && (state.mine[from]!==word || fixedWord(p,state,from)))return 'This word is fixed.';
  if(fixedWord(p,state,to))return 'This word is fixed.';
  if(from===to || (from===null && state.mine[to]===word))return '';
  const next={...state,mine:[...state.mine]};
  if(from!==null)next.mine[from]=null;
  if(!placementCheck(p,next,to)(word))return 'This word does not fit here.';
  next.mine[to]=word;
  state.mine=next.mine;state.moves++;
  return '';
}
export function remove(p,state,from) {
  if(fixedWord(p,state,from) || !state.mine[from])return false;
  state.mine[from]=null;
  return true;
}

export function moveHistoryStatus(state) {
  return { canUndo: !!state.undo?.length, canRedo: !!state.redo?.length };
}

export function applyMove(puzzle, state, data) {
  const slot = data.slot;
  const validSlot = Number.isInteger(slot) && slot >= 0 && slot < puzzle.given.length;
  const before = validSlot ? state.mine[slot] : null;
  let error;
  switch (data.action) {
    case 'undo':
    case 'redo': {
      const undoing = data.action === 'undo';
      const edit = state[data.action]?.pop();
      if (!edit) return 'Nothing to ' + data.action + '.';
      const destination = undoing ? 'redo' : 'undo';
      (state[destination] ??= []).push(edit);
      state.mine[edit.slot] = undoing ? edit.before : edit.after;
      return;
    }
    case 'place':
      error = attempt(puzzle, state, data.word, slot);
      break;
    case 'remove':
      if (!validSlot || !remove(puzzle, state, slot)) error = 'Choose a word you placed.';
      break;
    case 'hint':
      if (slot != null && !validSlot) error = 'Choose a valid line.';
      else if (slot != null && (puzzle.given[slot] || state.hints.includes(slot))) error = 'This word is fixed.';
      else if (addHint(puzzle, state, Math.random, slot) === null) error = 'Remove a conflicting word to make room for the hint.';
      if (!error) {
        // A newly fixed clue can conflict with words from an earlier position.
        state.undo = [];
        state.redo = [];
      }
      return error;
    default: error = 'Unknown move.';
  }
  if (!error && before !== state.mine[slot]) {
    const undo = state.undo ??= [];
    undo.push({ slot, before, after: state.mine[slot] });
    if (undo.length > 256) undo.shift();
    state.redo = [];
  }
  return error;
}

export function formatTime(ms){
  const seconds=Math.floor(ms/1000);
  const hours=Math.floor(seconds/3600);
  const minutes=Math.floor(seconds/60)%60;
  const pad=n=>String(n).padStart(2,'0');
  return (hours?hours+':'+pad(minutes):String(minutes))+':'+pad(seconds%60);
}
