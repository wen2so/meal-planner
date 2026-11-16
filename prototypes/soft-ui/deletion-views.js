(function deletionViewsV3(){
const P=window.P,{state:s,icons:I,esc:E,btn:B,link:L,ib:IB,title:Title,nav:N,section:H}=P,V=P.views,copy=x=>JSON.parse(JSON.stringify(x));
P.makeMealSnapshot=(id,date,ids)=>({id,date,mealName:'晚餐',servings:3,dishes:copy(ids.map(id=>P.dishes.find(d=>d.id===id)).filter(Boolean)),consumption:copy(s.consumption),feedback:'很喜欢'});
P.seedHistory=()=>[P.makeMealSnapshot('history-1','2026-11-11',[0,1,2]),P.makeMealSnapshot('history-2','2026-11-10',[4,5,2]),P.makeMealSnapshot('history-3','2025-10-05',[7,3])];
P.setupHistory=()=>{s.historyRecords??=P.seedHistory();s.historyDetailId??=null;s.currentMealSnapshot??=null;s.detailSnapshot??=null;s.repeatSnapshotIndices??=[];s.deletion??={kind:'dish',id:'0',returnModal:null};s.tagDraft??={oldName:'',name:''};s.tagQuery??='';};
P.setupHistory();
const initial=P.initial;P.initial=()=>({...initial(),historyRecords:P.seedHistory(),historyDetailId:null,currentMealSnapshot:null,detailSnapshot:null,repeatSnapshotIndices:[],deletion:{kind:'dish',id:'0',returnModal:null},tagDraft:{oldName:'',name:''},tagQuery:''});
P.currentRecord=()=>s.historyRecords.find(r=>r.id===s.historyDetailId)||s.currentMealSnapshot||P.makeMealSnapshot('current','2026-11-12',s.final);
P.snapshotDishHtml=d=>`${d.image?`<img class="recipe-hero" src="${P.photos[d.image]}" alt="${E(d.name)}">`:''}${Title(E(d.name),'保留这次用餐时的配方。')}<div class="recipe-meta">${d.minutes} 分钟 · ${d.servings} 人份</div><div class="allergen-strip mt">${I('info')}<span>当时标注的过敏原</span><strong>${E(d.allergens||'暂未标注')}</strong></div>${H('食材与用量')}<div class="ingredient-paper">${d.ingredients.map(([name,qty,unit])=>`<div class="compact-row between"><span>${E(name)}</span><span class="sub">${qty} ${E(unit)}</span></div>`).join('')}</div>${H('当时的做法')}${d.steps.map((step,i)=>`<div class="step"><span class="step-no">${i+1}</span><p>${E(step)}</p></div>`).join('')}`;
const detail=V.detail,cooking=V.cooking,wheel=V.wheel;V.detail=()=>s.detailSnapshot?P.snapshotDishHtml(s.detailSnapshot):P.dishes.length?detail():P.empty('这道菜已删除','可以回菜谱看看其他家里的味道。','go:menu','回到菜谱');V.cooking=()=>s.final.some(id=>P.dishes.some(d=>d.id===id))?cooking():P.empty('先挑几道想吃的','菜单准备好，再一起开火。','go:meal','一起选菜');V.wheel=()=>s.wheelPool.some(id=>P.dishes.some(d=>d.id===id))?wheel():P.empty('先放进几道喜欢的菜','有了候选，小转盘就可以转起来。','go:menu','看看菜谱');
V.archive=()=>`${Title('管理家里的菜谱','删除菜谱时，吃过的记录会保留。')}<div class="dish-list">${P.dishes.filter(d=>!d.temporary).map(d=>`<div class="delete-entry-row">${P.thumb(d)}<button class="grow" data-action="detail:${d.id}" style="text-align:left"><h3>${E(d.name)}</h3><p class="tiny mt8">${d.minutes} 分钟 · ${E(d.category)}</p></button>${IB('删除菜品'+d.name,'delete-open:dish:'+d.id,'trash-2')}</div>`).join('')||P.empty('菜谱还没有收录','记一道家里喜欢的菜。','new-dish','记一道新菜')}</div>`;
V['tag-library']=()=>`${Title('给菜谱的小标签','统一管理，选菜时更好找。',IB('新增标签','tag-new','plus','soft'))}<div class="search">${I('search')}<input data-field="tagQuery" value="${E(s.tagQuery)}" aria-label="搜索全部标签" placeholder="找一个标签"></div><div class="mt">${P.allTags().filter(tag=>!s.tagQuery||tag.includes(s.tagQuery)).map(tag=>`<div class="delete-entry-row"><span class="diet-option-icon">${I('tags')}</span><button class="grow" style="text-align:left" data-action="tag-edit:${E(tag)}"><h3>${E(tag)}</h3><p class="tiny mt8">${P.dishes.filter(d=>d.tags.includes(tag)).length} 道菜正在使用</p></button>${IB('删除标签'+tag,'delete-open:tag:'+tag,'trash-2')}</div>`).join('')||'<p class="sub mt">没有找到这个标签，可以新增一个。</p>'}</div>`;
V['diet-library']=()=>{
const kind=s.libraryKind,items=P.dietOptions(kind).filter(o=>!s.libraryQuery||[o.name,...o.terms].join(' ').includes(s.libraryQuery));
return `${Title('家里的饮食选项','在这里维护，各处都可以选择。',IB('新增'+P.dietLabel(kind),'diet-new:'+kind,'plus','soft'))}<div class="diet-kind-tabs">${[['allergen','过敏原'],['avoid','不吃的食材']].map(([k,label])=>`<button class="${kind===k?'active':''}" data-action="diet-kind:${k}" aria-pressed="${kind===k}">${I(k==='allergen'?'leaf':'carrot')}${label}<small>${P.dietOptions(k).length}</small></button>`).join('')}</div><div class="search mt">${I('search')}<input data-field="libraryQuery" value="${E(s.libraryQuery)}" aria-label="搜索选项库" placeholder="找一个名称或别名"></div><div class="diet-library-hint"><span class="tiny-pea"></span><span>${kind==='allergen'?'常见项只是起点，也能添加家里需要的。':'统一名字和别名，选菜时也能认出来。'}</span></div>
${items.map(o=>`<div class="delete-entry-row"><span class="diet-option-icon">${I(o.icon)}</span><button class="grow" style="text-align:left" data-action="diet-edit:${o.id}"><h3>${E(o.name)}</h3><p class="tiny mt8">${E(o.terms.join('、')||'自定义选项')}</p></button>${IB('删除'+P.dietLabel(kind)+o.name,'delete-open:diet:'+o.id,'trash-2')}</div>`).join('')||P.empty('还没有这一项','新增后，就可以在各处选择。','diet-new:'+kind,'新增选项')}`;
};
V.history=()=>`${Title('一起吃过的饭','好好吃饭的日常，都记在这里。',IB('历史菜单操作','modal:history-actions','ellipsis'))}${s.historyRecords.length?s.historyRecords.map(record=>`<article class="history-card-v3"><div class="history-card-top"><span class="eyebrow">${E(record.date)}</span>${IB('删除'+record.date+'的'+record.mealName,'delete-open:history:'+record.id,'trash-2')}</div><button class="history-open" data-action="history-record:${record.id}"><h3>${E(record.mealName)} · ${record.dishes.length} 道家常味</h3><div class="history-preview-photos">${record.dishes.slice(0,4).map(P.thumb).join('')}</div><div class="history-row-caption"><span>${record.servings} 人份 · ${E(record.feedback||'一起好好吃饭')}</span><span>看看这一餐 ${I('chevron-right')}</span></div></button></article>`).join(''):P.empty('用餐回忆，从下一餐开始','记录一顿喜欢的饭，让日常有个小纪念。','modal:meal-new','安排一餐')}`;
V.completed=()=>{
const record=P.currentRecord();
return `<div class="success-art">${P.motionSVG('success')}<h1>${s.historyDetailId?'那一餐，吃得很开心':'这一餐，记下来了'}</h1><p class="sub">${E(record.date)} · ${E(record.mealName)} · ${record.servings} 人份</p></div>
<div class="dish-list">${record.dishes.map((d,index)=>`<div class="dish-row"><button class="dish-copy row" data-action="snapshot-dish:${index}">${P.thumb(d)}<span class="grow"><h3>${E(d.name)}</h3><p>保留这一餐的配方</p></span>${I('chevron-right')}</button></div>`).join('')}</div>
<details class="fold mt"><summary>这次用餐的食材消耗${I('chevron-down')}</summary>${record.consumption.map(x=>`<div class="compact-row between"><span>${E(x.name)}</span><span class="sub">${x.qty} ${E(x.unit)}</span></div>`).join('')}</details>
${record.feedback?`<div class="dinner-note">${I('heart')}<span>${E(record.feedback)}</span></div>`:''}
<div class="row between mt">${L('看看这餐的搭配','modal:meal-review','sparkles')}${s.historyDetailId?L('删除这条记录','delete-open:history:'+record.id,'trash-2','danger'):''}</div>`;
};
V.repeat=()=>{
const record=P.currentRecord();
return `${Title('再吃一次，这份喜欢','选几道保留下来，安排新的一餐。')}${P.field('哪一天吃','forms.repeatDate',s.forms.repeatDate||'2026-11-12','date')}${P.field('这餐叫什么','forms.repeatName',s.forms.repeatName||record.mealName)}
<div class="dish-list">${record.dishes.map((d,index)=>`<div class="dish-row"><div class="dish-copy row">${P.thumb(d)}<span class="grow"><h3>${E(d.name)}</h3><p>${d.minutes} 分钟 · ${E(d.category)}</p></span></div><button class="choose-area ${s.repeatSnapshotIndices.includes(index)?'selected':''}" data-action="history-repeat-toggle:${index}" aria-label="${s.repeatSnapshotIndices.includes(index)?'取消':'保留'}${E(d.name)}" aria-pressed="${s.repeatSnapshotIndices.includes(index)}"><span class="circle">${I(s.repeatSnapshotIndices.includes(index)?'check':'plus')}</span></button></div>`).join('')}</div>${L('调整就餐成员与份数','modal:meal-edit','users')}`;
};
P.deleteInfo=()=>{
const {kind,id}=s.deletion;
if(kind==='dish'){const d=P.dishes.find(d=>d.id===Number(id));return {name:d?.name||'这道菜',title:'删除这道菜？',impact:'从家中菜谱和当前未完成的选择中移除。已有用餐记录继续保留当时的配方。'};}
if(kind==='tag')return {name:id,title:'删除这个标签？',impact:'同时移除菜谱上的这个标签及筛选条件，菜谱本身保留。'};
if(kind==='stock'){const stock=P.stocks.find(x=>x.id===Number(id));return {name:stock?.name||'这项库存',title:'删除这项库存记录？',impact:'从冰箱清单移除这项库存。菜谱、采购记录和历史用餐记录保留。'};}
if(kind==='diet'){const o=P.dietById(id);return {name:o?.name||'这个选项',title:'删除这个饮食选项？',impact:'同时移除个人偏好、本餐条件和菜谱中的关联选择。历史用餐记录保留当时标注的文字。'};}
if(kind==='history-all')return {name:s.historyRecords.length+' 条历史菜单',title:'删除全部历史菜单？',impact:'仅移除这些用餐记录，不修改菜谱、当前餐次或当前库存。'};
const record=s.historyRecords.find(r=>r.id===id);return {name:record?record.date+' · '+record.mealName:'这条用餐记录',title:'删除这条历史菜单？',impact:'仅移除这次用餐记录。当前库存保持原样，不退回或再次扣减食材。'};
};
const getSheet=P.getSheet;
P.getSheet=name=>{
if(name==='stock-edit'&&!P.stocks.length)return {title:'冰箱里还没有记录',body:'<p class="sub">先添加一项食材，再管理它的数量和存放信息。</p>',footer:B('添加食材','go:capture-stock','primary')};
if(name==='ingredients'&&!P.dishes.length)return {title:'先准备一份菜单',body:'<p class="sub">选好菜品后，再查看需要的食材。</p>',footer:B('一起选菜','go:meal','primary')};
if(name==='delete-confirm'||name==='archive-dish'){const info=P.deleteInfo();return {title:info.title,dialog:true,body:`<h3 class="mt8">${E(info.name)}</h3><div class="deletion-impact">${info.impact}</div>`,footer:B('保留','delete-cancel')+B('确认删除','delete-confirm','primary danger-soft','trash-2')};}
if(name==='diet-edit'){
const d=s.optionDraft,o=P.dietById(d.id),kind=o?.kind||s.libraryKind;
return {title:o?'编辑'+P.dietLabel(kind):'新增'+P.dietLabel(kind),body:`${P.field('选项名称','optionDraft.name',d.name,'text','maxlength="24" placeholder="例如：芒果、香菇"')}${P.area(kind==='avoid'?'同一种食材的别名':'显示给家人的食材示例','optionDraft.terms',d.terms,kind==='avoid'?'每行一个，例如：大蒜、蒜末':'每行一个，例如：牛奶、奶酪')}<p class="tiny">${kind==='avoid'?'选菜和推荐会同时匹配这个名字与别名。':'这些示例帮助家人选择；菜谱中的过敏原通过勾选标注。'}</p>${o?`<div class="mt">${L('删除这个选项','delete-open:diet:'+o.id,'trash-2','danger')}</div>`:''}<div class="form-error">${E(s.formError)}</div>`,footer:B('返回选项库','diet-edit-back')+B('保存选项','diet-save','primary','check',s.role==='member'?'disabled':'')};
}
if(name==='tag-edit')return {title:s.tagDraft.oldName?'编辑标签':'新增标签',body:P.field('标签名称','tagDraft.name',s.tagDraft.name,'text','maxlength="16"')+'<div class="form-error">'+E(s.formError)+'</div>',footer:B('保存标签','tag-save','primary')};
if(name==='dish-more')return {title:'这道家里的菜',body:N('编辑菜谱','edit-current','pencil')+N('分享菜谱','modal:share','share-2')+N('删除这道菜','delete-open:dish:'+s.dish,'trash-2')};
if(name==='history-actions')return {title:'用餐记录',body:N('按月份查看','modal:history-filter','calendar-days')+N('删除全部历史菜单','delete-open:history-all:all','trash-2',s.historyRecords.length+' 条记录')};
const result=getSheet(name);
if(name==='recipe-tags')result.body+=`<div class="mt">${L('管理全部标签','tag-manage','settings-2')}</div>`;
if(name==='stock-edit')result.body=result.body.replace(/<button class="link danger"[^>]*>[\s\S]*?这批已用完 \/ 丢弃[\s\S]*?<\/button>/,'')+`<div class="mt">${L('删除库存记录','delete-open:stock:'+s.editingStock,'trash-2','danger')}</div>`;
if(name==='profile-more')result.body=result.body.replace('已归档的菜谱','菜谱管理')+N('标签管理','go:tag-library','tags');
return result;
};
const footer=P.renderFooter;
P.renderFooter=()=>{
if(s.route==='repeat'&&s.scenario==='normal')return P.footer(B('按这 '+s.repeatSnapshotIndices.length+' 道，再安排一餐','repeat-meal','primary','utensils',s.repeatSnapshotIndices.length?'':'disabled'));
if(s.route==='tag-library'&&s.tagReturn)return P.footer(B('返回菜谱标签','tag-library-back','primary','arrow-left'));
return footer();
};
const archive=P.pages.find(p=>p.id==='archive');Object.assign(archive,{title:'菜谱管理',description:'直接删除菜品，删除前说明当前选择和历史配方的影响。',modules:[['回到菜谱','go:menu'],['查看历史菜单','go:history'],['统一管理标签','go:tag-library']]});
P.pages.find(p=>p.id==='menu').modules=P.pages.find(p=>p.id==='menu').modules.map(([name,action])=>[name==='已归档菜谱'?'菜谱管理与删除':name,action]);
P.pages.find(p=>p.id==='history').description='逐条查看和删除历史菜单，也可清空历史。删除记录不改变当前库存。';
P.pages.find(p=>p.id==='diet-library').description='统一新增、改名和删除过敏原与不吃食材；各处选择实时共用。';
P.pages.splice(P.pages.findIndex(p=>p.id==='components'),0,{id:'tag-library',title:'标签管理',group:'家庭与设置',description:'新增、改名和删除菜谱标签。删除标签同时清除菜谱和筛选中的关联。',modules:[['新增标签','tag-new'],['回到菜谱','go:menu'],['编辑菜谱标签','modal:recipe-tags']]});P.pages.forEach((p,i)=>p.number=String(i+1).padStart(2,'0'));
})();
