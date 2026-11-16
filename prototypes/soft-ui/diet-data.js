(function dietDataV3(){
const P=window.P,s=P.state,copy=x=>JSON.parse(JSON.stringify(x));
P.dietStorage='meiwei-prototype-diet-v3';
P.dietSeed=[
...P.allergenOptions.map(([name,icon,description],i)=>({id:'allergen-'+i,kind:'allergen',name,icon,terms:description.split('、'),active:true,legacy:[name]})),
...[
['香菜','leaf',['芫荽']],['葱','sprout',['小葱','大葱','香葱']],['姜','sprout',['生姜']],['蒜','sprout',['大蒜','蒜末']],['辣椒','flame',['青椒','红椒']],['茄子','carrot',[]],['苦瓜','leaf',[]],['芹菜','leaf',['西芹']],['香菇','cooking-pot',[]],['洋葱','sprout',[]],['牛肉','beef',[]],['三文鱼','fish',[]]
].map(([name,icon,terms],i)=>({id:'avoid-'+i,kind:'avoid',name,icon,terms,active:true,legacy:[name]}))
];
P.parseDietTerms=value=>String(value||'').split(/[、,，\n]/).map(t=>t.trim()).filter(Boolean);
P.normalizeDiet=value=>String(value||'').trim().toLowerCase().replace(/\s/g,'');
P.validDietLibrary=value=>Array.isArray(value)&&value.length<150&&value.every(o=>o&&typeof o.id==='string'&&/^[a-z0-9-]+$/.test(o.id)&&['allergen','avoid'].includes(o.kind)&&typeof o.name==='string'&&o.name.trim().length>0&&o.name.length<=24&&Array.isArray(o.terms)&&o.terms.every(t=>typeof t==='string')&&typeof o.active==='boolean')&&new Set(value.map(o=>o.id)).size===value.length;
P.readDiet=()=>{try{const v=JSON.parse(localStorage.getItem(P.dietStorage)||'null');return v?.version===3&&P.validDietLibrary(v.options)?v:null;}catch{return null;}};
const saved=P.readDiet();
P.dietById=id=>s.dietLibrary.find(o=>o.id===id);
P.dietOptions=kind=>s.dietLibrary.filter(o=>o.kind===kind);
P.dietNames=ids=>ids.map(id=>P.dietById(id)?.name).filter(Boolean);
P.resolveDiet=(names,kind)=>[...new Set((Array.isArray(names)?names:P.parseDietTerms(names)).map(name=>P.dietOptions(kind).find(o=>[o.name,...(o.legacy||[])].some(n=>P.normalizeDiet(n)===P.normalizeDiet(name)))?.id).filter(Boolean))];
P.validDietIds=(ids,kind)=>(Array.isArray(ids)?ids:[]).filter(id=>P.dietById(id)?.kind===kind);
P.setupDiet=()=>{
s.dietLibrary??=copy(saved?.options||P.dietSeed);
s.personalDiet??={allergen:P.resolveDiet(s.allergies,'allergen'),avoid:P.resolveDiet(s.avoids,'avoid')};
if(saved?.personal&&!s.dietInitialized)s.personalDiet={allergen:P.validDietIds(saved.personal.allergen,'allergen'),avoid:P.validDietIds(saved.personal.avoid,'avoid')};
s.mealDiet??={allergen:[],avoid:[]};s.dietPicker??={scope:'personal',kind:'allergen',returnModal:'preferences'};
s.libraryKind??='allergen';s.libraryQuery??='';s.showInactive??=false;s.pickerQuery??='';s.libraryReturn??=null;s.optionDraft??={id:'',name:'',terms:''};
s.motionKind??='pot';s.motionMode??='lively';s.dietInitialized=true;
s.archived=[];
P.dishes.forEach(d=>{d.allergenIds??=P.resolveDiet(d.allergens,'allergen');});
s.editor.allergenIds??=P.resolveDiet(s.editor.allergens,'allergen');
P.syncDietLabels();
};
P.dishAllergens=d=>P.dietNames(d.allergenIds||P.resolveDiet(d.allergens,'allergen'));
P.syncDietLabels=()=>{
P.allergenOptions=P.dietOptions('allergen').map(o=>[o.name,o.icon,o.terms.join('、')]);
s.allergies=P.dietNames(s.personalDiet.allergen);s.avoids=P.dietNames(s.personalDiet.avoid);
s.editor.allergens=P.dietNames(s.editor.allergenIds||[]).join('、');
P.dishes.forEach(d=>{if(d.allergenIds)d.allergens=P.dietNames(d.allergenIds).join('、')});
};
P.persistDiet=()=>{try{localStorage.setItem(P.dietStorage,JSON.stringify({version:3,options:s.dietLibrary,personal:s.personalDiet}));return true;}catch{return false;}};
P.selectedDiet=(scope,kind)=>scope==='recipe'?(s.editor.allergenIds||[]):scope==='meal'?s.mealDiet[kind]:s.personalDiet[kind];
P.setSelectedDiet=(scope,kind,ids)=>{if(scope==='recipe')s.editor.allergenIds=ids;else if(scope==='meal')s.mealDiet[kind]=ids;else s.personalDiet[kind]=ids;P.syncDietLabels();};
P.inheritedDiet=()=>{
const own=s.selectedPeople.includes(s.nickname),other=s.selectedPeople.includes('阿予');
return {allergen:[...new Set([...(own?s.personalDiet.allergen:[]),...(other?P.resolveDiet(['甲壳类'],'allergen'):[])])],avoid:own?[...s.personalDiet.avoid]:[]};
};
P.effectiveDiet=()=>{const inherited=P.inheritedDiet();return {allergen:[...new Set([...inherited.allergen,...s.mealDiet.allergen])],avoid:[...new Set([...inherited.avoid,...s.mealDiet.avoid])]};};
P.dietConflicts=d=>{
if(!d)return [];
const restrictions=P.effectiveDiet(),allergens=d.allergenIds||P.resolveDiet(d.allergens,'allergen'),ingredients=d.ingredients.map(r=>P.normalizeDiet(Array.isArray(r)?r[0]:r.name));
return [
...restrictions.allergen.filter(id=>allergens.includes(id)),
...restrictions.avoid.filter(id=>{const o=P.dietById(id);return o&&[o.name,...o.terms].some(t=>ingredients.includes(P.normalizeDiet(t)));})
].map(id=>P.dietById(id)).filter(Boolean);
};
P.isBlocked=d=>P.dietConflicts(d).length>0;
P.eligibleDishes=()=>P.dishes.filter(d=>!s.archived.includes(d.id)&&!P.isBlocked(d)&&(!s.forms.stockOnly||d.stock));
P.planIsValid=()=>s.plan.every(id=>!P.isBlocked(P.dishes.find(d=>d.id===id)));
P.makeDietPlan=()=>{
const list=P.eligibleDishes(),start=s.planVersion%Math.max(1,list.length),ordered=[...list.slice(start),...list.slice(0,start)],result=[];let remaining=Number(s.forms.minutes||60);
for(const d of ordered)if(result.length<3&&d.minutes<=remaining){result.push(d.id);remaining-=d.minutes;}
return result;
};
P.dietUsage=id=>{
let count=s.personalDiet.allergen.includes(id)||s.personalDiet.avoid.includes(id)?1:0;
if(s.mealDiet.allergen.includes(id)||s.mealDiet.avoid.includes(id))count++;
count+=P.dishes.filter(d=>d.allergenIds?.includes(id)).length;
if(s.editor.allergenIds?.includes(id))count++;
return count;
};
P.setupDiet();
const initial=P.initial;
P.initial=()=>({...initial(),dietLibrary:copy(s.dietLibrary),personalDiet:copy(s.personalDiet),mealDiet:{allergen:[],avoid:[]},dietPicker:{scope:'personal',kind:'allergen',returnModal:'preferences'},libraryKind:'allergen',libraryQuery:'',showInactive:false,pickerQuery:'',libraryReturn:null,optionDraft:{id:'',name:'',terms:''},motionKind:'pot',motionMode:s.motionMode||'lively',dietInitialized:true});
const configure=P.configureV2;
P.configureV2=()=>{configure();P.setupDiet();};
const loadEditor=P.loadEditor;
P.loadEditor=id=>{loadEditor(id);s.editor.allergenIds=[...(P.dishes.find(d=>d.id===id)?.allergenIds||[])];P.syncDietLabels();};
const row=P.dishRow;
P.dishRow=(d,mode='choose')=>{
let html=row(d,mode);const conflict=P.dietConflicts(d);
if(conflict.length)html=html.replace(/<span class="allergen-caption">[\s\S]*?<\/span>/,`<span class="allergen-caption">${P.icons('info')}避开：${conflict.map(o=>P.esc(o.name)).join('、')}</span>`);
return html;
};
const additions=[
{id:'diet-library',title:'饮食选项管理',group:'家庭与设置',description:'统一新增、改名和删除过敏原与不吃食材，所有选择入口共用；不再设置停用与恢复。',modules:[['新增过敏原选项','diet-new:allergen'],['管理不吃的食材','diet-kind:avoid'],['在推荐条件中选择','modal:conditions']]}
];
const at=P.pages.findIndex(p=>p.id==='components');P.pages.splice(at,0,additions[0]);P.pages.forEach((p,i)=>p.number=String(i+1).padStart(2,'0'));
P.pages.find(p=>p.id==='recommend').description='统一选择过敏原与不吃食材；继承家人偏好，本餐追加单独保留。推荐时显示小锅 SVG 加载动画。';
P.pages.find(p=>p.id==='recommend').modules=[['选择本餐条件','modal:conditions'],['饮食选项管理','go:diet-library'],['推荐失败示例','state:ai-error']];
})();
