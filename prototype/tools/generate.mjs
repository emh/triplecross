import fs from 'node:fs';
import {enumerate, solve, clash, range, entries, boxes, distinctWords} from './solver.mjs';
const size=Number(process.argv[2]??3);
if(![3,4,5].includes(size))throw Error('Expected a word length of 3, 4 or 5.');
const roles=range(size*2), count=size===3?32:6;
const out=new URL(size===3?'../dist/puzzles.json':'../dist/puzzles-'+size+'.json',import.meta.url);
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
  return seeds.map(entries).filter(v=>distinctWords(v)&&v.every(w=>dictionary.has(w)))
    .flatMap(v=>[v,[...v.slice(size),...v.slice(0,size)]]);
}
const squares=catalog();
const byRole=roles.map(()=>new Map());
for(const square of squares)for(const s of roles){
  const index=byRole[s],word=square[s];
  if(!index.has(word))index.set(word,[]);
  index.get(word).push(square);
}
function fits(candidate,chosen){
  return chosen.every(v=>!clash(v,candidate) && !v.slice(size).every((w,i)=>w===candidate[i]));
}
// A shared word in opposite slots prevents one square from freely transposing.
function linkedSquare(square,chosen){
  for(const s of shuffled(roles)){
    const opposite=(s+size)%roles.length;
    const pool=byRole[opposite].get(square[s])??[];
    for(const candidate of shuffled(pool)){
      if(fits(candidate,chosen))return candidate;
    }
  }
  return null;
}
function makeBoard(){
  const chosen=[];
  for(let pair=0;pair<4;pair++){
    const first=pick(squares);
    if(!fits(first,chosen))return null;
    chosen.push(first);
    const second=linkedSquare(first,chosen);
    if(!second)return null;
    chosen.push(second);
  }
  for(const anchor of shuffled(chosen)){
    const last=linkedSquare(anchor,chosen);
    if(!last)continue;
    chosen.push(last);
    return {chosen:shuffled(chosen),bank:[...new Set(chosen.flat())].sort()};
  }
  return null;
}
const pack=[];
for(let trial=0;trial<12000&&pack.length<count;trial++){
  const board=makeBoard();if(!board)continue;
  const {chosen,bank}=board, all=enumerate(bank);
  for(const blank of shuffled(boxes)){
    const others=boxes.filter(i=>i!==blank);
    // Even if all other boxes were solved, this blank must be determined.
    if(all.filter(v=>others.every(b=>!clash(v,chosen[b]))).length!==1)continue;
    const ranks=chosen.map(v=>shuffled(roles).map(s=>({s,n:all.filter(q=>q[s]===v[s]).length})).sort((a,b)=>a.n-b.n));
    for(let t=0;t<12;t++){
      const clues=others.map(b=>{
        const s=t===0?ranks[b][0].s:ranks[b][Math.floor(random()**2.5*roles.length)].s;
        return [b,s,chosen[b][s]];
      });
      const across=clues.filter(([,slot])=>slot<size).length;
      if(across<2 || across>6 || new Set(clues.map(([,slot])=>slot)).size<4)continue;
      if(solve(all,clues).length!==1)continue;
      pack.push({bank, rows:chosen.map(v=>v.slice(0,size)), clues});
      break;
    }
    if(pack.at(-1)?.bank===bank)break;
  }
}
if(pack.length!==count)throw Error('Generation budget exhausted after '+pack.length+' verified boards.');
fs.writeFileSync(out,JSON.stringify(pack));
console.log(pack.length+' unique puzzles with eight prefilled words each.');
