(function eventsV3(){
const P=window.P,{state:s,icons:I,esc:E}=P,copy=x=>JSON.parse(JSON.stringify(x)),toggle=(a,v)=>a.includes(v)?a.filter(x=>x!==v):[...a,v],originalDispatch=P.dispatch;
const originalTags=[...P.tagDefaults];
const error=message=>{s.formError=message;P.render();};
const ensureManage=()=>{if(s.role==='member'){s.scenario='permission';P.close();P.render();return false;}return true;};
const renderLibrary=()=>{P.close();P.render();};
const openDiet=(scope,kind,returnModal)=>{s.dietPicker={scope,kind,returnModal};s.pickerQuery='';P.open('diet-picker');};
const openLibrary=(newEntry=false)=>{
s.libraryReturn={route:s.route,modal:s.modal,picker:copy(s.dietPicker)};
s.libraryKind=s.modal==='diet-picker'?s.dietPicker.kind:'allergen';s.libraryQuery='';const name=s.pickerQuery;P.go('diet-library');
if(newEntry){s.optionDraft={id:'',name:name||'',terms:''};P.open('diet-edit');}
};
P.runAnimatedTask=(kind,work,duration=1500)=>{
if(s.busy)return;s.busy=true;s.loadingKind=kind;const token=++s.requestToken;P.render();
setTimeout(()=>{if(token!==s.requestToken)return;s.busy=false;s.loadingKind='';work();P.render();},duration);
};
const filtered=P.filteredDishes;P.filteredDishes=()=>filtered().filter(d=>!d.temporary);
const eligible=P.eligibleDishes;P.eligibleDishes=()=>eligible().filter(d=>!d.temporary);
P.deleteEntity=()=>{
const {kind,id}=s.deletion;
if(kind==='dish'){
const num=Number(id);P.dishes.splice(0,P.dishes.length,...P.dishes.filter(d=>d.id!==num));
for(const key of ['mine','family','final','plan','repeat','wishes','archived','wheelPool','draws'])s[key]=s[key].filter(x=>x!==num);
if(s.wheelResult===num)s.wheelResult=null;
if(s.dish===num)s.dish=P.dishes[0]?.id??0;
if(s.editingDish===num){s.editingDish=undefined;s.editor={...P.initial().editor,tags:'',allergens:'',allergenIds:[]};}
if(s.cookingDish>=s.final.length)s.cookingDish=0;
}
if(kind==='tag'){
P.tagDefaults=P.tagDefaults.filter(t=>t!==id);P.dishes.forEach(d=>d.tags=d.tags.filter(t=>t!==id));s.editor.tags=P.parseDietTerms(s.editor.tags).filter(t=>t!==id).join('、');s.tagFilters=s.tagFilters.filter(t=>t!==id);
}
if(kind==='stock'){const stock=P.stocks.find(x=>x.id===Number(id));P.stocks.splice(0,P.stocks.length,...P.stocks.filter(x=>x.id!==Number(id)));if(stock)s.stockChanges.unshift([stock.name,'删除库存记录','刚刚']);s.expandedStock=s.expandedStock.filter(x=>x!==Number(id));}
if(kind==='diet'){
const option=P.dietById(id);s.dietLibrary=s.dietLibrary.filter(o=>o.id!==id);
for(const container of [s.personalDiet,s.mealDiet])for(const key of ['allergen','avoid'])container[key]=container[key].filter(x=>x!==id);
P.dishes.forEach(d=>{d.allergenIds=(d.allergenIds||[]).filter(x=>x!==id)});
s.editor.allergenIds=(s.editor.allergenIds||[]).filter(x=>x!==id);s.excludeAllergens=s.excludeAllergens.filter(x=>x!==option?.name);P.syncDietLabels();P.persistDiet();
}
if(kind==='history')s.historyRecords=s.historyRecords.filter(r=>r.id!==id);
if(kind==='history-all')s.historyRecords=[];
P.close();
if(kind==='dish'&&['detail','edit','cooking'].includes(s.route)){s.detailSnapshot=null;P.go('menu');}
else if(['history','history-all'].includes(kind)&&s.route==='completed'){s.historyDetailId=null;P.go('history');}
else P.render();
P.toast('已删除'+({dish:'菜品',tag:'标签',stock:'库存记录',diet:'饮食选项',history:'这条历史菜单','history-all':'全部历史菜单'}[kind]||''));
};
P.dispatch=async action=>{
const [type,...parts]=action.split(':'),value=parts.join(':'),id=Number(parts[0]);
switch(type){
case 'diet-open':openDiet(parts[0],parts[1],s.modal);return;
case 'diet-clear-query':s.pickerQuery='';P.render();return;
case 'diet-toggle':{
const {scope,kind}=s.dietPicker;P.setSelectedDiet(scope,kind,toggle(P.selectedDiet(scope,kind),value));P.render();return;
}
case 'diet-picker-done':{
const target=s.dietPicker.returnModal;P.close();P.render();if(target)P.open(target);return;
}
case 'diet-manage':openLibrary();return;
case 'diet-add-from-picker':if(ensureManage())openLibrary(true);return;
case 'diet-library-back':{
const back=s.libraryReturn;s.libraryReturn=null;if(!back){P.go('profile');return;}s.dietPicker=back.picker;P.go(back.route);if(back.modal)P.open(back.modal);return;
}
case 'diet-kind':s.libraryKind=value;s.libraryQuery='';P.render();return;
case 'diet-new':if(!ensureManage())return;s.libraryKind=value||s.libraryKind;s.optionDraft={id:'',name:'',terms:''};P.open('diet-edit');return;
case 'diet-edit':{const option=P.dietById(value);if(!option)return;s.libraryKind=option.kind;s.optionDraft={id:option.id,name:option.name,terms:option.terms.join('\n')};P.open('diet-edit');return;}
case 'diet-edit-back':renderLibrary();return;
case 'diet-save':{
if(!ensureManage())return;
const draft=s.optionDraft,name=draft.name.trim(),terms=[...new Set(P.parseDietTerms(draft.terms))],kind=s.libraryKind;
if(!name||name.length>24){error('选项名称填写 1–24 个字。');return;}
if(terms.length>20||terms.some(t=>t.length>24)){error('最多填写 20 个示例或别名，每项不超过 24 个字。');return;}
if(P.dietOptions(kind).some(o=>o.id!==draft.id&&P.normalizeDiet(o.name)===P.normalizeDiet(name))){error('已经有这个选项了，换个名字或直接选择已有项。');return;}
const existing=P.dietById(draft.id),oldName=existing?.name;
if(existing){existing.legacy=[...new Set([...(existing.legacy||[]),existing.name])];existing.name=name;existing.terms=terms;}
else s.dietLibrary.push({id:'custom-'+kind+'-'+Date.now().toString(36),kind,name,terms,icon:kind==='allergen'?'leaf':'carrot',active:true,legacy:[name]});
if(oldName)s.excludeAllergens=s.excludeAllergens.map(x=>x===oldName?name:x);
P.syncDietLabels();const stored=P.persistDiet();P.close();P.render();P.toast(stored?'选项已保存，各处都能选择':'本次选项已保存，浏览器未允许本机存储');return;
}
case 'tag-manage':s.tagReturn={route:s.route,modal:s.modal};s.tagQuery='';P.go('tag-library');return;
case 'tag-library-back':{const back=s.tagReturn;s.tagReturn=null;P.go(back?.route||'menu');if(back?.modal)P.open(back.modal);return;}
case 'tag-new':s.tagDraft={oldName:'',name:''};P.open('tag-edit');return;
case 'tag-edit':s.tagDraft={oldName:value,name:value};P.open('tag-edit');return;
case 'tag-save':{
const name=s.tagDraft.name.trim(),old=s.tagDraft.oldName;
if(!name||name.length>16||/[、,，\n]/.test(name)){error('填写一个 1–16 个字的标签。');return;}
if(name!==old&&P.allTags().some(t=>P.normalizeDiet(t)===P.normalizeDiet(name))){error('已经有这个标签了。');return;}
P.tagDefaults=[...new Set([...P.tagDefaults.filter(t=>t!==old),name])];P.dishes.forEach(d=>d.tags=[...new Set(d.tags.map(t=>t===old?name:t))]);s.editor.tags=P.parseDietTerms(s.editor.tags).map(t=>t===old?name:t).join('、');s.tagFilters=s.tagFilters.map(t=>t===old?name:t);P.close();P.render();P.toast('标签保存好了');return;
}
case 'delete-open':{
const kind=parts[0],target=parts.slice(1).join(':');if(kind==='diet'&&!ensureManage())return;
s.deletion={kind,id:target,returnModal:s.modal};P.open('delete-confirm');return;
}
case 'delete-cancel':{const back=s.deletion.returnModal;P.close();P.render();if(back&&back!=='delete-confirm')P.open(back);return;}
case 'delete-confirm':P.deleteEntity();return;
case 'history-record':if(!s.historyRecords.some(r=>r.id===value)){P.toast('这条记录已删除');return;}s.historyDetailId=value;s.detailSnapshot=null;P.go('completed');return;
case 'snapshot-dish':{const d=P.currentRecord().dishes[id];if(!d)return;s.detailSnapshot=copy(d);s.historyMode=true;P.go('detail',{preserve:true});return;}
case 'history-repeat-toggle':s.repeatSnapshotIndices=toggle(s.repeatSnapshotIndices,id);P.render();return;
case 'repeat-meal':{
const record=P.currentRecord(),chosen=s.repeatSnapshotIndices.map(index=>record.dishes[index]).filter(d=>d&&!P.isBlocked(d));if(!chosen.length){P.toast('这些菜与当前饮食选择重合，请调整选择');return;}
let nextId=Math.max(-1,...P.dishes.map(d=>d.id))+1;const candidates=chosen.map(d=>({...copy(d),id:nextId++,temporary:true}));P.dishes.push(...candidates);s.mine=candidates.map(d=>d.id);s.family=[];s.final=[...s.mine];s.mealDate=s.forms.repeatDate||'2026-11-12';s.mealName=s.forms.repeatName||record.mealName;s.mealStatus='collecting';s.completedOnce=false;s.mealRecordId=null;s.currentMealSnapshot=null;s.historyDetailId=null;s.detailSnapshot=null;s.purchased=false;P.go('meal');P.toast('把这份喜欢，安排进新的一餐');return;
}
case 'modal':
if(value==='recipe-allergens'){openDiet('recipe','allergen',null);return;}
if(value==='archive-dish'){return P.dispatch('delete-open:dish:'+s.dish);}
break;
case 'back':
if(s.route==='diet-library'&&s.libraryReturn)return P.dispatch('diet-library-back');
if(s.route==='tag-library'&&s.tagReturn)return P.dispatch('tag-library-back');
break;
case 'go':
if(value==='repeat')s.repeatSnapshotIndices=P.currentRecord().dishes.map((_,index)=>index);
if(!['completed','repeat','detail'].includes(value))s.detailSnapshot=null;
if(value==='diet-library')s.libraryReturn=null;
if(value==='tag-library')s.tagReturn=null;
break;
case 'detail':case 'edit-current':s.detailSnapshot=null;break;
case 'new-dish':
await originalDispatch(action);s.editor.allergenIds=[];s.editor.allergens='';s.editor.tags='';P.render();return;
case 'save-editor':{
s.editor.allergens=P.dietNames(s.editor.allergenIds||[]).join('、');
await originalDispatch(action);if(!s.formError){const d=P.dishes.find(d=>d.id===s.dish);if(d)d.allergenIds=[...(s.editor.allergenIds||[])];P.render();}return;
}
case 'save-preferences':delete s.forms.extraAvoid;delete s.forms.extraAllergy;P.syncDietLabels();await originalDispatch(action);if(!s.formError)P.persistDiet();return;
case 'blocked':
if(s.mine.includes(id)){s.mine=s.mine.filter(x=>x!==id);P.render();return;}
P.toast('已避开 '+P.dietConflicts(P.dishes.find(d=>d.id===id)).map(o=>o.name).join('、'));return;
case 'generate-plan':
if(s.busy)return;
P.runAnimatedTask('plan',()=>{s.planVersion++;s.plan=P.makeDietPlan();P.toast(s.plan.length?'这次搭配，已带上家人的饮食选择':'暂时没有合适的菜，可以调整条件');},1600);return;
case 'save-conditions':{
const minutes=Number(s.forms.minutes??60);if(!Number.isFinite(minutes)||minutes<1||minutes>300){error('整餐时间请填写 1–300 分钟。');return;}s.forms.minutes=minutes;delete s.forms.mealAvoids;P.close();P.dispatch('generate-plan');return;
}
case 'replace':{
const used=new Set(s.plan),timeUsed=s.plan.filter(x=>x!==id).reduce((sum,other)=>sum+(P.dishes.find(d=>d.id===other)?.minutes||0),0);
const next=P.eligibleDishes().find(d=>!used.has(d.id)&&d.minutes+timeUsed<=Number(s.forms.minutes||60));if(next){s.plan=s.plan.map(x=>x===id?next.id:x);P.render();P.cheer('换一道，也合你的口味');}else P.toast('当前条件下，没有其他合适的替换');return;
}
case 'adopt-plan':if(!P.planIsValid()){P.toast('饮食条件更新了，请重新搭配');return;}break;
case 'recognize-recipe':if(!s.captureText.trim()&&!s.capturePhoto)return;P.runAnimatedTask('recipe',()=>{s.captureResult=true;P.toast('菜谱初稿整理好了');});return;
case 'recognize-stock':if(!s.stockText.trim()&&!s.stockPhoto)return;P.runAnimatedTask('stock',()=>P.go('stock-draft'));return;
case 'ask-cooking':P.runAnimatedTask('cooking',()=>{s.forms.cookingAnswer=true},1300);return;
case 'refresh-review':P.runAnimatedTask('review',()=>{s.reviewExpanded=true},1400);return;
case 'rule-mode':s.ruleMode=true;s.scenario='normal';s.busy=false;s.plan=P.makeDietPlan();P.go('recommend');return;
case 'cancel-loading':s.loadingKind='';break;
case 'wheel-source':{
s.wheelSource=value;const source=P.eligibleDishes().filter(d=>value!=='我的想吃'||s.wishes.includes(d.id)).filter(d=>value!=='推荐菜'||s.plan.includes(d.id));if(!source.length){P.close();s.scenario='empty';P.render();return;}s.wheelPool=Array.from({length:6},(_,i)=>source[i%source.length].id);s.wheelResult=null;s.wheelRotation=0;P.render();return;
}
case 'spin':{
const safe=s.wheelPool.filter(id=>!P.isBlocked(P.dishes.find(d=>d.id===id)));if(!safe.length){s.scenario='empty';P.render();return;}s.wheelPool=Array.from({length:6},(_,i)=>safe[i%safe.length]);break;
}
case 'complete-meal':{
const snapshot=P.makeMealSnapshot(s.mealRecordId||'meal-'+Date.now().toString(36),s.mealDate,s.final);snapshot.feedback=s.feedback;snapshot.mealName=s.mealName;snapshot.servings=s.servings;snapshot.consumption=s.skipStock?[]:copy(s.consumption);
await originalDispatch(action);
if(s.mealStatus==='completed'&&s.completedOnce){s.mealRecordId=snapshot.id;s.currentMealSnapshot=snapshot;s.historyDetailId=null;if(!s.historyRecords.some(r=>r.id===snapshot.id))s.historyRecords.unshift(snapshot);P.render();}return;
}
case 'target':case 'save-meal':
if(s.mealStatus==='completed'){s.mealRecordId=null;s.currentMealSnapshot=null;s.completedOnce=false;}break;
case 'reset':
P.renderReviewDialog('重置原型体验','<p>恢复示例菜谱、库存和历史菜单。你管理的饮食选项库与设计意见会保留。</p><div class="row">'+P.btn('取消','review-close')+P.btn('恢复初始示例','reset-confirm','primary')+'</div>');return;
case 'reset-confirm':
P.tagDefaults=[...originalTags];await originalDispatch(action);P.setupDiet();s.historyRecords=P.seedHistory();s.historyDetailId=null;s.currentMealSnapshot=null;s.detailSnapshot=null;P.render();return;
case 'wish':{
await originalDispatch(action);document.querySelector(`[data-action="wish:${id}"]`)?.classList.add('feedback-pop');return;
}
}
return originalDispatch(action);
};
const render=P.render;let previousRoute=s.route;
P.render=()=>{
document.documentElement.dataset.motion=s.motionMode||'lively';
render();
document.querySelector('.version-pill').textContent='V 03';document.querySelector('.studio-brand small').textContent='杏桃日常 / V03';
if(previousRoute!==s.route){document.querySelector('#phone').classList.add('route-arrived');document.querySelector('#app').classList.add('animate-list');setTimeout(()=>document.querySelector('#phone')?.classList.remove('route-arrived'),550);}
previousRoute=s.route;
};
document.addEventListener('click',event=>{
const button=event.target.closest('#phone button');if(!button||button.disabled||s.motionMode==='reduced'||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
const rect=document.querySelector('#phone').getBoundingClientRect(),dot=document.createElement('span');dot.className='tap-glow';dot.setAttribute('aria-hidden','true');dot.style.left=(event.clientX-rect.left)+'px';dot.style.top=(event.clientY-rect.top)+'px';document.querySelector('#phone').append(dot);setTimeout(()=>dot.remove(),600);
},true);
P.render();
})();
