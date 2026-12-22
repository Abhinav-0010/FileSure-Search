const assert=require('node:assert/strict'), fs=require('node:fs');
const html=fs.readFileSync('FileSure-Search-v5.1.html','utf8');
class Element{
 constructor(tag){Object.assign(this,{tag,children:[],value:'',dataset:{},validity:{valid:true},style:{setProperty(){}},classList:{toggle(){}},textContent:''})}
 set innerHTML(value){this.replaceChildren()}
 replaceChildren(){this.children=[];this.textContent=''}
 append(e){this.children.push(e)}
 add(e){this.append(e)}
 setAttribute(k,v){this[k]=v}
 focus(){} blur(){} showModal(){} close(){} scrollIntoView(){}
}
const nodes={},document={getElementById:id=>nodes[id]??=new Element(),createElement:k=>new Element(k),querySelectorAll:()=>[],querySelector:()=>new Element()};
for(const [,id] of html.matchAll(/ id="([^"]+)"/g))nodes[id]=new Element();
const script=html.split('<script>')[1].split('</script>')[0];
for(const [,id] of script.matchAll(/\$\('([^']+)'\)/g))assert(nodes[id],id);
new Function('document','Option','matchMedia','localStorage',script)(document,Element,()=>({addEventListener(){}}),{getItem(){return null},setItem(){}});
const n=nodes;
const query=q=>{n.q.value=q;n.form.onsubmit({preventDefault(){}})};
const count=x=>assert.equal(n.count.textContent,'('+x+')');
count(600);assert.equal(n.list.children.length,12);n.next.onclick();assert(n.bounds.textContent.startsWith('13'));
query('uttr pardesh');count(70);n.fixes.children[1].onclick();count(70);
query('aero');count(0);n.empty.children[2].onclick();count(59);
query('a'.repeat(600));count(0);assert(n.empty.children[1].textContent.includes('100'));
query('Manthan Logistics');n.state.value='Delhi';n.state.onchange();count(0);n.empty.children[2].onclick();count(7);
n.reset.onclick();n.preset.value='custom';n.preset.onchange();n.minimum.value='9000';n.maximum.value='500';n.minimum.oninput();count(0);
n.reset.onclick();n.list.children[0].children.at(-1).onclick();n.saved.onclick();count(1);n.list.children[0].children[0].children[1].children[0].onclick();assert(n.detail.children.length>1);n.home.onclick();count(600);
console.log('UI logic passed');
