const assert=require('node:assert/strict'), rows=require('./data.json');
const run=require('./engine').createSearch(rows);
const m='Manthan Logistics Private Limited';
for(const r of rows){
 const id=r.company_number;
 assert.deepEqual(run(id).results.map(x=>x.company_number),[id]);
 for(const q of [r.name,r.old_name].filter(Boolean)){
 const matches=run(q).results;
 assert(matches.some(x=>x.company_number===id&&x.score===110));
 assert.equal(matches.length,new Set(matches.map(x=>x.company_number)).size);
 }
}
assert.equal(run(m).results.filter(r=>r.name===m).length,5);
assert.equal(run(m,{state:'Telangana',status:'Active'}).results.length,2);
assert.equal(run('Manthan Logistics',{state:'Delhi',status:'Active'}).recovery[0].count,4);
assert.equal(run('MLPL').results.length,5);
assert(run('Manthn Logistcs').ambiguous);
assert.equal(run('aero').suggestions.length,59);
for(const q of ['aero','manthan motors','private limited','foo chemicals','xzyxyz','U16488TG1997PTC100686']) assert.equal(run(q).results.length,0,q);
assert.equal(run('U16488TG1997PTC100686').suggestions[0].company_number,'U16488TG1997PTC100685');
assert(run('Harbourly Electricals Pvt Ltd').results.some(x=>x.field==='old_name'&&x.name===m));
console.log('Passed');
const fragments=new Map();
for(const r of rows)for(const w of [r.state.replaceAll(' ',''),...r.name.split(' '),...r.old_name.split(' ')]){
 if(['India','Private','Limited','Pvt','Ltd','(India)'].includes(w))continue;
 for(let i=0;i<=w.length-3;i++){
   const k=w.slice(i,i+3).toLowerCase();
   if(!fragments.has(k))fragments.set(k,new Set());
   fragments.get(k).add(r.company_number);
 }
}
for(const [q,ids] of fragments){
 const result=run(q).results,got=new Set(result.map(r=>r.company_number));
 assert.equal(result.length,got.size);
 for(const id of ids)assert(got.has(id),q);
}
for(const q of ['uttr','prad','rdesh','desh','uttr pra','uttr pardesh'])assert.equal(run(q).results.length,70,q);
for(const q of ['mnth','anth','nthn','than'])assert(run(q).results.some(r=>r.name===m),q);
console.log(fragments.size,'fragment checks passed')
