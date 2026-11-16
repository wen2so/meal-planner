(function behaviorChecks(){
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),assert=require('node:assert/strict');
const nodes={textContent:'',classList:{add(){},remove(){}},dataset:{}},stored=new Map();
const context={window:{},localStorage:{getItem:k=>stored.get(k)||null,setItem:(k,v)=>stored.set(k,v)},document:{documentElement:{dataset:{}},querySelector:()=>nodes,addEventListener(){}},setTimeout:()=>0,matchMedia:()=>({matches:false})};
vm.createContext(context);
for(const file of ['data.js','screens-daily.js','screens-flow.js','screens-manage.js','overlays.js','shell.js','refine-catalog.js','refine-views.js','diet-data.js','diet-views.js','motion-views.js','deletion-views.js'])vm.runInContext(fs.readFileSync(path.join(__dirname,file),'utf8'),context,{filename:file});
const P=context.window.P,s=P.state;
P.render=()=>{};P.renderModal=()=>{};P.toast=()=>{};P.dispatch=async()=>{};P.open=name=>s.modal=name;P.close=()=>s.modal=null;P.go=route=>{s.route=route;s.modal=null;};P.cheer=()=>{};
vm.runInContext(fs.readFileSync(path.join(__dirname,'v3-events.js'),'utf8'),context,{filename:'v3-events.js'});
(async()=>{
let scenarios=0;
s.libraryKind='allergen';s.optionDraft={id:'',name:'芒果',terms:'芒果干'};await P.dispatch('diet-save');
const mango=s.dietLibrary.find(o=>o.name==='芒果');assert.ok(mango);
P.setSelectedDiet('personal','allergen',[mango.id]);P.setSelectedDiet('meal','allergen',[mango.id]);
s.editor.allergenIds=[mango.id];P.dishes.find(d=>d.id===4).allergenIds.push(mango.id);
s.optionDraft={id:mango.id,name:'芒果类',terms:'芒果、芒果干'};await P.dispatch('diet-save');
assert.equal(P.dietById(mango.id).name,'芒果类');assert.ok(s.allergies.includes('芒果类'));assert.ok(P.dishAllergens(P.dishes.find(d=>d.id===4)).includes('芒果类'));scenarios++;
const frozen=P.makeMealSnapshot('frozen','2026-11-12',[4]);s.historyRecords.push(frozen);
s.deletion={kind:'diet',id:mango.id};await P.dispatch('delete-confirm');
assert.ok(!P.dietById(mango.id));assert.ok(!s.personalDiet.allergen.includes(mango.id));assert.ok(!s.mealDiet.allergen.includes(mango.id));assert.ok(!s.editor.allergenIds.includes(mango.id));assert.ok(P.dishes.every(d=>!d.allergenIds.includes(mango.id)));assert.ok(frozen.dishes[0].allergens.includes('芒果类'));assert.ok(!JSON.parse(stored.get(P.dietStorage)).options.some(o=>o.id===mango.id));scenarios++;
s.libraryKind='avoid';s.optionDraft={id:'',name:'蘑菇',terms:'香菇'};await P.dispatch('diet-save');
const mushroom=s.dietLibrary.find(o=>o.name==='蘑菇'),personal=JSON.stringify(s.personalDiet);
P.setSelectedDiet('meal','avoid',[mushroom.id]);assert.equal(P.isBlocked(P.dishes.find(d=>d.id===6)),true);assert.ok(!P.eligibleDishes().some(d=>d.id===6));assert.ok(!P.makeDietPlan().includes(6));assert.equal(JSON.stringify(s.personalDiet),personal);
P.setSelectedDiet('meal','avoid',[]);assert.equal(P.isBlocked(P.dishes.find(d=>d.id===6)),false);scenarios++;
const count=P.dishes.length;s.tagFilters=['快手'];s.deletion={kind:'tag',id:'快手'};await P.dispatch('delete-confirm');
assert.equal(P.dishes.length,count);assert.ok(!P.allTags().includes('快手'));assert.ok(P.dishes.every(d=>!d.tags.includes('快手')));assert.equal(s.tagFilters.length,0);scenarios++;
const historyDish=s.historyRecords[0].dishes[0],historyName=historyDish.name;
s.deletion={kind:'dish',id:'0'};await P.dispatch('delete-confirm');assert.ok(!P.dishes.some(d=>d.id===0));for(const key of ['mine','family','final','plan','wheelPool','wishes'])assert.ok(!s[key].includes(0),key);
assert.equal(historyDish.name,historyName);assert.ok(P.snapshotDishHtml(historyDish).includes(historyName));scenarios++;
const inventory=JSON.stringify(P.stocks),selected=JSON.stringify(s.mine);s.deletion={kind:'history',id:s.historyRecords[0].id};await P.dispatch('delete-confirm');assert.equal(JSON.stringify(P.stocks),inventory);assert.equal(JSON.stringify(s.mine),selected);
s.deletion={kind:'history-all',id:'all'};await P.dispatch('delete-confirm');assert.equal(s.historyRecords.length,0);assert.equal(JSON.stringify(P.stocks),inventory);scenarios++;
const firstStock=P.stocks[0],remainingStock=P.stocks.slice(1).map(x=>x.id);s.deletion={kind:'stock',id:String(firstStock.id)};await P.dispatch('delete-confirm');assert.equal(JSON.stringify(P.stocks.map(x=>x.id)),JSON.stringify(remainingStock));scenarios++;
const beforeOptions=s.dietLibrary.length;s.libraryKind='avoid';s.optionDraft={id:'',name:'蘑菇',terms:''};await P.dispatch('diet-save');assert.equal(s.dietLibrary.length,beforeOptions);assert.match(s.formError,/已经有/);scenarios++;
for(const d of [...P.dishes]){s.deletion={kind:'dish',id:String(d.id)};await P.dispatch('delete-confirm');}
assert.equal(P.dishes.length,0);for(const route of ['menu','meal','detail','cooking','wheel','recommend','archive','history','completed','repeat'])assert.doesNotThrow(()=>P.views[route](),route+' after all recipes deleted');scenarios++;
console.log(JSON.stringify({passed:true,scenarios,checks:['shared choices and rename','delete referenced option','meal-only aliases and recommendation exclusion','delete tag associations','delete dish with frozen history','delete history without inventory changes','delete stock record','duplicate validation','empty recipe collection rendering']},null,2));
})().catch(error=>{console.error(error);process.exitCode=1;});
})();
