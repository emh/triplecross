export const range = n => Array.from({length:n}, (_,i)=>i);
export const boxes = range(9);
export function entries(rows) {
  return [...rows, ...rows.map((_,c)=>rows.map(w=>w[c]).join(''))];
}
export const distinctWords = square => new Set(square).size===square.length;
// Fill rows left-to-right. Every column must stay on a dictionary prefix.
export function enumerate(bank) {
  const size=bank[0].length;
  const root=new Map();
  for(const w of bank){
    let node=root;
    for(const ch of w){
      if(!node.has(ch))node.set(ch,new Map());
      node=node.get(ch);
    }
  }
  const rows=[], result=[];
  function visit(columns) {
    if(rows.length===size){
      const square=entries(rows);
      if(distinctWords(square))result.push(square);
      return;
    }
    function row(node,word,next){
      const c=word.length;
      if(c===size){
        if(!rows.includes(word)){rows.push(word);visit(next);rows.pop();}
        return;
      }
      for(const [ch,child] of node) {
        const down=columns[c].get(ch);
        if(down)row(child,word+ch,[...next,down]);
      }
    }
    row(root,'',[]);
  }
  visit(Array(size).fill(root));
  return result;
}
export function clash(a,b) { return a.some((w,s)=>w===b[s]); }
export function solve(candidates, clues, limit=2) {
  const choices=boxes.map(b=>candidates.filter(v=>clues.every(([i,s,w])=>i!==b || v[s]===w)));
  const result=[], board=Array(9);
  function visit(open, domains) {
    if(!open.length){ result.push([...board]); return; }
    const b=open.reduce((best,i)=>domains[i].length<domains[best].length?i:best);
    const other=open.filter(i=>i!==b);
    for(const v of domains[b]){
      const next=[...domains];
      for(const i of other)next[i]=domains[i].filter(u=>!clash(v,u));
      if(other.some(i=>!next[i].length))continue;
      board[b]=v;visit(other,next);
      if(result.length>=limit)return;
    }
  }
  visit(boxes,choices);
  return result;
}
