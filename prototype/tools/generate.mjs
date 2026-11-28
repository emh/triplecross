import fs from 'node:fs';
import {enumerate, solve, clash, range, entries, distinctWords} from './solver.mjs';
const tiny=process.argv[2]==='tiny';
const gridSide=tiny?2:3;
const boxes=range(gridSide*gridSide);
const size=tiny?3:Number(process.argv[2]??3);
if(![3,4,5].includes(size))throw Error('Expected a word length of 3, 4 or 5.');
const library=process.argv.includes('--library');
const bankKey=library?(await import('../../public/model.mjs')).puzzleNumber:bank=>bank.join(',');
const roles=range(size*2), count=library?750:size===3?32:6;
const file=tiny?'puzzles-tiny.json':size===3?'puzzles.json':'puzzles-'+size+'.json';
const sample=new URL('../dist/'+file,import.meta.url);
const directory=new URL(library?'../../server/puzzles/':'../dist/',import.meta.url);
const list=size===3?'./words.txt':'./long-words.txt';
const vocabulary=fs.readFileSync(new URL(list,import.meta.url),'utf8').trim().split(/\s+/).filter(w=>w.length===size);
let seed=0xdc3865;
const random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
const pick=a=>a[Math.floor(random()*a.length)];
function shuffled(a){
  a=[...a];for(let i=a.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;
}
function catalog(){
  if(size===3)return enumerate(vocabulary);
  const dictionary=new Set(vocabulary);
  const seeds=JSON.parse(fs.readFileSync(new URL('./seed-squares.json',import.meta.url)))[size];
  const squares=seeds.map(entries).filter(v=>distinctWords(v)&&v.every(w=>dictionary.has(w)));
  // Sample the full vocabulary for variety when constructing the daily library.
  // The subsequent uniqueness proof always enumerates the entire final bank.
  if(library)squares.push(...enumerate(shuffled(vocabulary),6));
  const byRows=new Map();
  for(const square of squares){
    for(const oriented of [square,[...square.slice(size),...square.slice(0,size)]]){
      byRows.set(oriented.slice(0,size).join(''),oriented);
    }
  }
  return [...byRows.values()];
}
const squares=catalog();
const byRole=roles.map(()=>new Map());
for(const square of squares)for(const s of roles){
  const index=byRole[s],word=square[s];
  if(!index.has(word))index.set(word,[]);
  index.get(word).push(square);
}
function makeBoard(){
  const chosen=Array(boxes.length), filled=[];
  for(const box of shuffled(boxes)){
    const anchor=filled.length ? chosen[pick(filled)] : null;
    const role=pick(roles);
    // Include reusable words in the bank, sometimes in the very same local slot.
    const pool=anchor && random()<0.75
      ? byRole[random()<0.5?role:(role+size)%roles.length].get(anchor[role])
      : squares;
    const candidate=pool && pick(pool);
    if(!candidate || filled.some(b=>chosen[b]===candidate || clash(candidate,box,chosen[b],b,gridSide)))return null;
    chosen[box]=candidate;
    filled.push(box);
  }
  return {chosen,bank:[...new Set(chosen.flat())].sort()};
}

function startingClues(chosen,bank){
  const all=enumerate(bank);
  const slots=shuffled(boxes.flatMap(b=>roles.map(s=>[b,s,chosen[b][s]])));
  // Start with one clue per square. Each additional clue rules out a concrete
  // alternative to the intended solution. Only the bank is used by the solver.
  let clues=boxes.map(b=>slots.find(([box])=>b===box));
  while(true){
    const solutions=solve(all,clues,gridSide);
    if(!solutions.length)throw Error('Generated solution violates the board rules');
    if(solutions.length===1)break;
    const witness=solutions.find(board=>slots.some(([b,s,w])=>board[b][s]!==w));
    clues.push(slots.find(([b,s,w])=>witness[b][s]!==w));
  }
  for(const clue of shuffled(clues)){
    const remaining=clues.filter(c=>c!==clue);
    if(solve(all,remaining,gridSide).length===1)clues=remaining;
  }
  return clues.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
}

const pack=library && !tiny?JSON.parse(fs.readFileSync(sample,'utf8')):[];
const coversEverySquare=clues=>new Set(clues.map(([box])=>box)).size===boxes.length;
if(pack.some(p=>p.rulesVersion!==2||!coversEverySquare(p.clues)))throw Error('Regenerate the sample packs first');
const keys=new Set(pack.map(p=>bankKey(p.bank)));
for(let trial=0;trial<count*2000&&pack.length<count;trial++){
  const board=makeBoard();
  if(!board)continue;
  const {chosen,bank}=board, key=bankKey(bank);
  if(keys.has(key))continue;
  const clues=startingClues(chosen,bank);
  // Minimizing can remove a square's last clue. Only keep boards that still cover every square.
  if(!coversEverySquare(clues))continue;
  pack.push({rulesVersion:2,...(tiny?{gridSide}:{}),bank,rows:chosen.map(v=>v.slice(0,size)),clues});
  keys.add(key);
  if(library&&pack.length%100===0)console.log(size+' letters: '+pack.length+'/'+count);
}
if(pack.length!==count)throw Error('Generation budget exhausted after '+pack.length+' verified boards.');
fs.mkdirSync(directory,{recursive:true});
const out=new URL(file,directory);
const content=library?'[\n'+pack.map(p=>JSON.stringify(p)).join(',\n')+'\n]\n':JSON.stringify(pack);
fs.writeFileSync(out,content);
console.log(pack.length+' uniquely solvable puzzles.');
