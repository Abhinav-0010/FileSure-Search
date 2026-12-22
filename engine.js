"use strict";
// Optimal string alignment distance, including adjacent transpositions.
// Free leading and trailing target characters in fragment mode.
function distance(a,b,fragment=false){
  let prev=Array.from({length:b.length+1},(_,j)=>fragment?0:j), older;
  for(let i=1;i<=a.length;i++){
    const row=[i];
    for(let j=1;j<=b.length;j++){
      row[j]=Math.min(prev[j]+1,row[j-1]+1,prev[j-1]+(a[i-1]!==b[j-1]));
      if(i>1&&j>1&&a[i-1]===b[j-2]&&a[i-2]===b[j-1])
        row[j]=Math.min(row[j],older[j-2]+1);
    }
    older=prev;prev=row;
  }
  return fragment?Math.min(...prev):prev[b.length];
}
function oneEdit(a,b){
  if(a.length>b.length) return oneEdit(b,a);
  let i=0;
  while(i<a.length&&a[i]===b[i]) i++;
  if(b.length===a.length+1) return a.slice(i)===b.slice(i+1);
  return a.length===b.length&&i<a.length&&(
    a.slice(i+1)===b.slice(i+1)||
    (a[i]===b[i+1]&&a[i+1]===b[i]&&a.slice(i+2)===b.slice(i+2)));
}
function normalize(s){
  return s.normalize('NFKD').toLowerCase().replace(/[.']/g,'').replace(/[^a-z0-9]+/g,' ')
    .trim().replace(/\bpvt\b/g,'private').replace(/\bltd\b/g,'limited');
}
const legal=w=>['india','private','limited'].includes(w);
const sound=w=>w[0]+w.slice(1).replace(/ph/g,'f').replace(/[aeiouh]/g,'').replace(/(.)\1+/g,'$1');
function createSearch(rows){
  const ids=new Map(), names=[], index=new Map(), vocab=new Map(), initials=new Map();
  function add(map,key,val){
    if(!map.has(key)) map.set(key,new Set());
    map.get(key).add(val);
  }
  for(const r of rows){
    const id=r.company_number;
    if(!id||ids.has(id)) throw Error('Missing or duplicate company number');
    ids.set(id,r);
    for(const field of ['name','old_name']){
      if(!r[field]) continue;
      const full=normalize(r[field]), words=full.split(' '), core=words.filter(w=>!legal(w));
      const entry={r,field,full,words,core};
      names.push(entry);
      for(const w of words) add(vocab,w,id);
      for(const key of [full,words.join(''),core.join('')]) add(index,key,entry);
      add(initials,words.map(w=>w[0]).join(''),entry);
    }
  }
  const weight=w=>1+Math.log((rows.length+1)/(1+vocab.get(w).size));
  const states=[...new Set(rows.map(r=>r.state))];
  const labels=new Map();
  for(const e of names) for(const w of e.words) if(!legal(w)) labels.set(w,w[0].toUpperCase()+w.slice(1));
  function parse(raw){
    const q=normalize(raw), parts=q.split(' ');
    let pick=null;
    if(q.length>100||/\d/.test(q)||index.has(q))return {text:raw};
    for(let i=0;i<parts.length;i++)for(let n=1;n<=2&&i+n<=parts.length;n++){
      const chunk=parts.slice(i,i+n),frag=chunk.join('');
      if(frag.length<3||chunk.some(w=>legal(w)||labels.has(w)))continue;
      const exactWord=[...labels.keys()].some(w=>w.includes(frag));
      for(const state of states){
        const joined=normalize(state).replaceAll(' ','');
        const exact=frag===joined, literal=joined.includes(frag);
        const d=literal?0:distance(frag,joined,true);
        const limit=frag.length>=10?3:frag.length>=7?2:frag.length>=4?1:0;
        if(!literal&&(exactWord||initials.has(q)||d>limit))continue;
        const rank=exact?150:(literal?100+frag.length:70+frag.length-4*d)+(n===2&&parts.length===2?40:0);
        if(!pick||rank>pick.rank)pick={rank,state,exact,literal,text:parts.filter((_,j)=>j<i||j>=i+n).join(' ')};
      }
    }
    return pick||{text:raw};
  }
  return function search(query='',filters={},mode='hybrid'){
    const raw=query.trim(), p=parse(raw), q=normalize(p.text);
    const out=base(p.text,{...filters,queryState:p.state},mode);
    const extraStates=[];
    if(p.state&&!q&&!p.exact){
      const key=normalize(raw).replaceAll(' ','');
      for(const state of states)if(state!==p.state&&normalize(state).replaceAll(' ','').includes(key))extraStates.push(state);
    }
    const fixes=new Set();
    function offer(text){
      if(text&&normalize(text)!==normalize(raw)&&fixes.size<5)fixes.add(text);
    }
    if(p.state&&!p.exact) offer([p.text,p.state].filter(Boolean).join(' '));
    if(q&&!/\d/.test(q)&&q.length<=100){
      const words=q.split(' ');
      const corrected=words.map(w=>{
        if(legal(w)||labels.has(w)||w.length<3)return labels.get(w)||w;
        const choices=[...labels.keys()].map(v=>[v,distance(w,v,true)]).filter(([v,d])=>d<= (w.length>=7?2:w.length>=4?1:0)).sort((a,b)=>a[1]-b[1]);
        return labels.get(choices[0]?.[0])||w;
      });
      const suffix=p.state?' '+p.state:'';
      offer(corrected.join(' ')+suffix);
      for(const r of [...out.results,...out.suggestions].slice(0,50)){
        if(['Similar spelling','Partial name','Initials','Possible spelling','Only some words match'].includes(r.reason))
          offer(r[r.field]+suffix);
      }
    }else if(/\d/.test(q)) for(const r of out.suggestions.slice(0,3))offer(r.company_number);
    if(p.state&&out.results.length){
      if(!q){
        out.ambiguous=false;
        for(const r of out.results){r.reason=p.exact?'State':p.literal?'Partial state':'Similar state spelling';r.field='state'}
      }
      out.decision=p.state+(q?' · '+out.decision:'');
    }
    if(p.state&&!q&&!p.exact){
      const key=normalize(raw).replaceAll(' ','');
      const alsoNames=[...labels.keys()].filter(w=>w.includes(key));
      if(initials.has(key)||alsoNames.length||extraStates.length){
        const combined=new Map();
        const merge=items=>items.forEach(r=>{if(!combined.has(r.company_number))combined.set(r.company_number,r)});
        if(alsoNames.length||initials.has(key)){
          merge(base(key,filters,mode).results);
          for(const word of alsoNames)offer(labels.get(word));
        }
        merge(out.results);
        for(const state of extraStates){
          offer(state);
          merge(base('',{...filters,queryState:state},mode).results.map(r=>({...r,field:'state',reason:'Partial state'})));
        }
        out.results=[...combined.values()];
        if(out.results.length){
          out.decision=(alsoNames.length||initials.has(key))?'Name or state fragment':'State fragment';
          out.recovery=[];out.hint='';out.gap=null;out.ambiguous=false;
        }
      }
    }
    if(filters.minimum!==''&&filters.maximum!==''&&Number(filters.minimum)>Number(filters.maximum))
      out.hint='Minimum capital exceeds maximum. Adjust either amount.';
    return {...out,fixes:[...fixes],state:p.state,remaining:p.text};
  }
  function base(query='',filters={},mode='hybrid'){
    const raw=query.trim(), q=normalize(raw), compact=q.replaceAll(' ',''), id=compact.toUpperCase();
    const hits=new Map(), alternatives=new Map();
    function keep(map,r,score,reason,field='name'){
      const key=r.company_number, old=map.get(key);
      if(!old||old.score<score) map.set(key,{...r,score,reason,field});
    }
    function match(e,score,reason){
      keep(hits,e.r,score,reason,e.field);
    }
    let hint='';
    if(!raw) rows.forEach(r=>keep(hits,r,0,'Browse'));
    else if(!q||q.length>100) hint='Enter a shorter name or company number using letters or digits.';
    else if(/\d/.test(id)){
      if(ids.has(id)) keep(hits,ids.get(id),120,'Exact CIN','company_number');
      else if(id.length<4) hint='Enter at least four characters of the CIN.';
      else {
        for(const [cin,r] of ids){
          if(cin.includes(id)) keep(hits,r,cin.endsWith(id)?99:95,'Partial CIN','company_number');
          else if(mode!=='exact'&&Math.abs(cin.length-id.length)<=1&&oneEdit(cin,id))
            keep(alternatives,r,80,'CIN differs by one edit','company_number');
        }
        hint='Check the company number or try the last six digits.';
      }
    } else {
      for(const e of index.get(q)||[]) if(e.full===q) match(e,110,'Exact normalized name');
      const tokens=[...new Set(q.split(' '))], keys=tokens.filter(w=>!legal(w));
      if(mode!=='exact'&&keys.length){
        for(const e of index.get(compact)||[]) match(e,100,'Joined or shortened name');
        if(mode==='hybrid'&&compact.length>=3)
          for(const e of initials.get(compact)||[]) match(e,72,'Initials');
        // Compare once per dictionary word, then reuse across all companies.
        const options=keys.map(k=>{
          const m=new Map();
          for(const w of vocab.keys()){
            if(legal(w)) continue;
            if(k===w) m.set(w,1);
            else if(w.startsWith(k)&&k.length>=2) m.set(w,.92);
            else if(k.length>=3&&w.includes(k)) m.set(w,.84);
            else if(k.length>=4||(keys.length>1&&k.length===3)){
              const limit=k.length>=7?2:1;
              const d=Math.abs(k.length-w.length)<=limit?distance(k,w):99;
              if(d<=limit) m.set(w,1-d/Math.max(k.length,w.length)-.08);
              else if(k.length>=4&&distance(k,w,true)<=limit) m.set(w,k.length===4?.69:.73);
              else if(mode==='hybrid'&&k.length>=5&&sound(k)===sound(w)) m.set(w,.51);
            }
          }
          if(k.length===4&&[...m.values()].some(v=>v<.69))for(const [word,value] of m)if(value===.69)m.delete(word);
          if([...m.values()].some(v=>v>=.84))for(const [word,value] of m)if(value<.84)m.delete(word);
          return m;
        });
        for(const e of names){
          let sum=0,total=0,min=1,first=-1,ordered=true;
          const used=new Set();
          for(const opts of options){
            let best=0,chosen;
            for(const w of e.core) if(!used.has(w)&&opts.get(w)>best){best=opts.get(w);chosen=w}
            if(!chosen){min=0;continue}
            used.add(chosen);
            const pos=e.core.indexOf(chosen);
            if(pos<first) ordered=false;
            first=pos;
            const wt=mode==='hybrid'?weight(chosen):1;
            sum+=best*wt;total+=wt;min=Math.min(min,best);
          }
          if(!total) continue;
          const suffix=tokens.filter(legal);
          const score=Math.round(90*sum/total)+(ordered?2:0)+suffix.reduce((s,w)=>s+(e.words.includes(w)?2:-3),0);
          if(!min){
            if(used.size&&sum/total>=.9) keep(alternatives,e.r,35+used.size,'Only some words match',e.field);
          }else if(min<.6||(keys.length===1&&keys[0].length<=4&&min<.84&&min!==.69)){
            keep(alternatives,e.r,score,'Possible spelling',e.field);
          }else match(e,score,min===1?'All keywords':keys.every(k=>e.core.some(w=>w.includes(k)))?'Partial name':'Similar spelling');
        }
      }
      if(!keys.length) hint='Add a distinctive word such as Manthan or Logistics.';
      else if(compact.length<2) hint='Type at least two letters.';
      else hint='Try fewer words, an earlier name or part of the CIN.';
    }
    const active=['state','status','year','minimum','maximum','queryState'].filter(k=>filters[k]!=null&&filters[k]!=='');
    const passes=(r,skip)=>active.every(k=>k===skip||(k==='minimum'?+r.paid_up_capital_inr>=+filters[k]:k==='maximum'?+r.paid_up_capital_inr<=+filters[k]:k==='queryState'?r.state===filters[k]:(k==='year'?r.incorporated.slice(0,4):r[k])===String(filters[k])));
    const sort=(a,b)=>b.score-a.score||a.name.localeCompare(b.name)||a.company_number.localeCompare(b.company_number);
    const all=[...hits.values()].sort(sort), results=all.filter(r=>passes(r));
    const recovery=[];
    if(!results.length&&all.length){
      for(const k of active){
        const count=all.filter(r=>passes(r,k)).length;
        if(count) recovery.push({remove:k,count});
      }
      if(!recovery.length) recovery.push({remove:'all',count:all.length});
      hint='Selected filters exclude every match.';
    }
    const suggestions=all.length?[]:[...alternatives.values()].filter(r=>passes(r)).sort(sort);
    const gap=results.length>1?results[0].score-results[1].score:null;
    const ambiguous=gap!==null&&gap<=4;
    return {results,suggestions,recovery,gap,ambiguous,hint:results.length?'':hint,
      decision:!raw?'Browse':!results.length?'No reliable match':ambiguous?'Multiple close matches':results[0].reason};
  }
}
if(typeof module!=='undefined') module.exports={createSearch,normalize,distance};
