export const range = n => Array.from({length:n}, (_,i)=>i);
export function entries(rows) {
  return [...rows, ...rows.map((_,c)=>rows.map(w=>w[c]).join(''))];
}
export const distinctWords = square => new Set(square).size===square.length;
// Fill rows left-to-right. Every column must stay on a dictionary prefix.
export function enumerate(bank, perFirstWord=Infinity) {
  const size=bank[0].length;
  const root={children:new Map()};
  for(const w of bank){
    let node=root;
    for(const ch of w){
      if(!node.children.has(ch))node.children.set(ch,{children:new Map()});
      node=node.children.get(ch);
    }
    node.word=w;
  }
  const rows=[], result=[];
  function visit(columns,limit) {
    if(rows.length===size){
      const square=[...rows,...columns.map(node=>node.word)];
      if(distinctWords(square))result.push(square);
      return;
    }
    const next=Array(size);
    function row(node,c){
      if(c===size){
        if(!rows.includes(node.word)){rows.push(node.word);visit(next,limit);rows.pop();}
        return;
      }
      for(const [ch,child] of node.children) {
        const down=columns[c].children.get(ch);
        if(down){
          next[c]=down;
          row(child,c+1);
          if(result.length>=limit)return;
        }
      }
    }
    row(root,0);
  }
  for(const word of bank){
    const columns=Array.from(word,ch=>root.children.get(ch));
    if(columns.some(node=>!node))continue;
    rows.push(word);
    visit(columns,result.length+perFirstWord);
    rows.pop();
  }
  return result;
}
export function clash(a,boxA,b,boxB,gridSide) {
  const size=a.length/2;
  if(Math.floor(boxA/gridSide)===Math.floor(boxB/gridSide)){
    for(let i=0;i<size;i++)if(a[i]===b[i])return true;
  }
  if(boxA%gridSide===boxB%gridSide){
    for(let i=size;i<2*size;i++)if(a[i]===b[i])return true;
  }
  return false;
}
export function solve(candidates, clues, gridSide, limit=2) {
  const boxes=range(gridSide*gridSide);
  const choices=boxes.map(b=>candidates.filter(v=>clues.every(([i,s,w])=>i!==b || v[s]===w)));
  const result=[], board=Array(boxes.length);
  function visit(open, domains) {
    if(!open.length){ result.push([...board]); return; }
    const b=open.reduce((best,i)=>domains[i].length<domains[best].length?i:best);
    const other=open.filter(i=>i!==b);
    for(const v of domains[b]){
      const next=[...domains];
      for(const i of other)next[i]=domains[i].filter(u=>!clash(v,b,u,i,gridSide));
      if(other.some(i=>!next[i].length))continue;
      board[b]=v;visit(other,next);
      if(result.length>=limit)return;
    }
  }
  visit(boxes,choices);
  return result;
}
