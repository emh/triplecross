import assert from 'node:assert/strict';
import fs from 'node:fs';
const library=process.argv.includes('--library');
const {puzzleData,puzzleNumber,emptyGame,addHint,completed,attempt,remove,inspectBoard,crossing,matchingWords} =
  await import(library?'../../public/model.mjs':'../dist/model.mjs');

const packs=[['puzzles.json',3,3],['puzzles-4.json',4,3],['puzzles-5.json',5,3]];
if(library)packs.push(['puzzles-tiny.json',3,2]);
const directory=new URL(library?'../../server/puzzles/':'../dist/',import.meta.url);
const book=packs.flatMap(([name,size,gridSide])=>{
  const pack=JSON.parse(fs.readFileSync(new URL(name,directory)));
  if(library)assert.equal(pack.length,750,name);
  for(const board of pack){
    assert.equal(board.gridSide??3,gridSide,name);
    assert.equal(board.rows.length,gridSide*gridSide,name);
    assert(board.rows.every(rows=>rows.length===size),name);
  }
  return pack;
});
const ids=new Set();
const banks=new Set();
const labels=new Set();
const vocabulary=new Set(['words.txt','long-words.txt'].flatMap(name=>
  fs.readFileSync(new URL(name,import.meta.url),'utf8').trim().split(/\s+/)));
function verifyBoard(raw){
  const p=puzzleData(raw),bank=new Set(raw.bank), all=[];
  assert.equal(raw.rulesVersion,2);
  const gridSide=Math.sqrt(raw.rows.length);
  assert(raw.bank.every(w=>new RegExp('^[A-Z]{'+p.size+'}$').test(w)));
  assert(raw.bank.every(w=>vocabulary.has(w)));
  assert.equal(raw.bank.length,bank.size);
  assert.deepEqual(bank,new Set(p.answer));
  const signature=[...bank].sort().join(',');
  assert(!banks.has(signature),'Duplicate word bank');
  banks.add(signature);
  if(library){
    const label=gridSide+'x'+p.size+' #'+puzzleNumber(raw.bank);
    assert(!labels.has(label),'Duplicate puzzle label '+label);
    labels.add(label);
  }
  assert(raw.rows.every(rows=>rows.length===p.size));
  const prefixes=new Set([...bank].flatMap(w=>Array.from(w,(_,i)=>w.slice(0,i+1))));
  function enumerateRows(rows,columns) {
    if(rows.length===p.size){
      const words=[...rows,...columns];
      if(new Set(words).size===2*p.size)all.push(words);
      return;
    }
    for(const word of bank){
      const next=columns.map((v,i)=>v+word[i]);
      if(next.every(c=>prefixes.has(c)))enumerateRows([...rows,word],next);
    }
  }
  enumerateRows([],Array(p.size).fill(''));
  function count(clues) {
    const candidates=raw.rows.map((_,b)=>all.filter(square=>clues.every(([i,s,w])=>i!==b||square[s]===w)));
    const order=candidates.map((_,i)=>i).sort((a,b)=>candidates[a].length-candidates[b].length);
    // Derive physical row/column coordinates independently of the game model and solver.
    const rowWords=Array.from({length:gridSide*p.size},()=>new Set());
    const colWords=Array.from({length:gridSide*p.size},()=>new Set());
    const chosen=[], answers=[];
    function walk(d) {
      if(d===raw.rows.length){answers.push(chosen.flat());return;}
      const b=order[d];
      const lanes=[...rowWords.slice(Math.floor(b/gridSide)*p.size,(Math.floor(b/gridSide)+1)*p.size),
        ...colWords.slice((b%gridSide)*p.size,(b%gridSide+1)*p.size)];
      for(const square of candidates[b]){
        if(square.some((w,s)=>lanes[s].has(w)))continue;
        square.forEach((w,s)=>lanes[s].add(w));chosen[b]=square;walk(d+1);
        square.forEach((w,s)=>lanes[s].delete(w));
        if(answers.length===2)return;
      }
    }
    walk(0);return answers;
  }
  for(const b of raw.rows.keys()){
    const lines=p.answer.slice(b*p.stride,(b+1)*p.stride);
    assert.equal(new Set(lines).size,2*p.size,'Repeated word in sub-grid '+(b+1));
  }
  assert.equal(new Set(raw.clues.map(([b,s])=>b*p.stride+s)).size,raw.clues.length);
  for(const [box,slot,word] of raw.clues){
    assert(Number.isInteger(box)&&box>=0&&box<raw.rows.length);
    assert(Number.isInteger(slot)&&slot>=0&&slot<p.stride);
    assert.equal(word,p.answer[box*p.stride+slot]);
  }
  assert.equal(new Set(raw.clues.map(([box])=>box)).size,raw.rows.length,'Every square needs a starting word');
  assert.deepEqual(count(raw.clues),[p.answer]);
  for(const clue of raw.clues)assert.equal(count(raw.clues.filter(c=>c!==clue)).length,2);
  const id=raw.rows.flat().join('');
  assert(!ids.has(id));ids.add(id);
  for(const axis of [0,p.size]){
    const game=emptyGame(p);
    assert(!completed(p,game));
    for(let b=0;b<raw.rows.length;b++)for(let i=0;i<p.size;i++){
      const s=b*p.stride+axis+i;
      if(!p.given[s])assert.equal(attempt(p,game,p.answer[s],s),'');
    }
    assert(completed(p,game));
    assert(game.moves<p.answer.length);
  }
  const game=emptyGame(p), [box,s,w]=raw.clues[0], given=p.stride*box+s;
  assert.equal(game.elapsedMs,0);
  assert(!remove(p,game,given));
  assert(attempt(p,game,w,given));
  assert.equal(game.moves,0);
  const neighbor=s<p.size ? Math.floor(box/gridSide)*gridSide+(box+1)%gridSide : (box+gridSide)%raw.rows.length;
  const repeat=neighbor*p.stride+s;
  for(const target of [repeat,p.opposite(given)]){
    assert(!matchingWords(p,game,target).includes(w));
    assert(attempt(p,game,w,target));
    assert.equal(game.moves,0);
    assert.equal(game.mine[target],null);
  }
  const editable=p.given.findIndex((w,slot)=>!w && slot%p.stride<p.size);
  assert(editable>=0);
  const targetBox=p.boxOf(editable);
  // Compare the picker to independent whole-board validation before each row,
  // including the last row, which completes every column of the box.
  for(let row=0;row<p.size;row++){
    const target=targetBox*p.stride+row;
    if(p.given[target])continue;
    const expected=raw.bank.filter(word=>{
      const mine=[...game.mine];mine[target]=word;
      return !inspectBoard(p,{...game,mine}).conflicts.size;
    });
    assert.deepEqual(matchingWords(p,game,target),expected);
    assert.equal(attempt(p,game,p.answer[target],target),'');
  }
  assert(remove(p,game,editable));

}
for(const puzzle of book)verifyBoard(puzzle);
function verifyHints(raw){
  const p=puzzleData(raw), game=emptyGame(p);
  const blank=raw.rows.findIndex((_,b)=>!raw.clues.some(([box])=>box===b));
  const first=addHint(p,game,()=>0);
  assert.equal(first,blank*p.stride);
  assert.equal(game.moves,0);
  assert.equal(crossing(p,game,blank,0,0,first)[0].fixed,true);
  assert.deepEqual(matchingWords(p,game,first),[p.answer[first]]);
  assert(attempt(p,game,p.answer[first],first));
  assert(!remove(p,game,first));
  for(let box=0;box<raw.rows.length;box++){
    const saved=structuredClone(game);
    for(const choice of [0,0.999]){
      const copy=structuredClone(saved),random=[(box+0.5)/raw.rows.length,choice];
      const slot=addHint(p,copy,()=>random.shift());
      const options=p.roles.map(role=>box*p.stride+role).filter(s=>!p.given[s]&&s!==first);
      assert.equal(slot,choice===0?options[0]:options.at(-1));
    }
  }
  const partial=emptyGame(p);
  for(let r=0;r<p.size;r++)attempt(p,partial,p.answer[blank*p.stride+r],blank*p.stride+r);
  while(!completed(p,partial)){
    const slot=addHint(p,partial,()=>0);
    assert(slot!==null && p.boxOf(slot)!==blank,'Skip squares already spelled by crossings');
    assert(partial.hints.length<=p.answer.length-raw.clues.length);
  }
  assert.equal(addHint(p,partial),null);
  assert.equal(partial.moves,p.size);
  const wrong=raw.bank.find(w=>w!==p.answer[first]);
  partial.mine[first]=wrong; // A conflicting placement restored from an older game.
  assert.equal(addHint(p,partial,()=>0),first);
  assert.equal(partial.mine[first],null);
  assert(completed(p,partial));
  assert.equal(p.given[first],null);
  assert(!crossing(p,emptyGame(p),blank,0,0)[0]);
}
for(const [,size,gridSide] of packs){
  const raw=book.find(board=>board.rows[0].length===size && board.rows.length===gridSide*gridSide);
  // Exercise hint tie-breaking with one empty square and equally filled neighbors.
  verifyHints({...raw,clues:raw.rows.slice(1).map((rows,i)=>[i+1,0,rows[0]])});
}
for(const puzzle of book){
  const p=puzzleData(puzzle), gridSide=Math.sqrt(puzzle.rows.length);
  for(let r=0;r<p.width;r++)for(let c=0;c<p.width;c++){
    const {box,n}=p.cellFromWorld(r,c);
    assert.equal(Math.floor(box/gridSide)*p.size+Math.floor(n/p.size),r);
    assert.equal(box%gridSide*p.size+n%p.size,c);
    for(const axis of [0,1]){
      const slot=p.roleAt(box,r%p.size,c%p.size,axis);
      assert.equal(p.axisOf(slot),axis);
      assert.equal(p.boxOf(slot),box);
      assert(p.cellsOf(slot).includes(n));
      assert.equal(p.opposite(p.opposite(slot)),slot);
    }
  }
}
console.log(book.length+' distinct word banks verified. Every square has a starting word, each board has one solution, and every clue is necessary.');
