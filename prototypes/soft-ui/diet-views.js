(function dietViewsV3(){
const P=window.P,{state:s,icons:I,esc:E,btn:B,link:L,ib:IB,nav:N,title:Title,section:H}=P,V=P.views;
P.dietLabel=kind=>kind==='allergen'?'过敏原':'不吃的食材';
P.dietSummary=ids=>{const names=P.dietNames(ids);return names.length?names.slice(0,2).join('、')+(names.length>2?' 等 '+names.length+' 项':''):'选择';};
P.dietChips=ids=>ids.length?ids.map(id=>{const o=P.dietById(id);return o?`<span class="diet-inherited-chip">${I(o.icon)}${E(o.name)}</span>`:''}).join(''):'<span class="tiny">没有额外限制</span>';
P.dietSelector=(scope,kind,title)=>N(title,'diet-open:'+scope+':'+kind,kind==='allergen'?'leaf':'carrot','',E(P.dietSummary(P.selectedDiet(scope,kind))));
P.renderDietPicker=(picker=s.dietPicker)=>{
const {scope,kind}=picker,selected=P.selectedDiet(scope,kind),items=P.dietOptions(kind).filter(o=>!s.pickerQuery||[o.name,...o.terms].join(' ').includes(s.pickerQuery));
return {title:scope==='recipe'?'这道菜含有哪些过敏原':kind==='allergen'?'选择要避开的过敏原':'选择不吃的食材',body:`<div class="search">${I('search')}<input data-field="pickerQuery" value="${E(s.pickerQuery)}" aria-label="搜索饮食选项" placeholder="搜索名称${kind==='avoid'?'或别名':''}">${s.pickerQuery?IB('清除选项搜索','diet-clear-query','x'):''}</div>
<div class="row between mt"><p class="tiny">已选 ${selected.length} 项 · 可多选</p>${L('管理选项','diet-manage','settings-2')}</div>
<div class="diet-choice-grid">${items.map(o=>`<button class="diet-choice ${selected.includes(o.id)?'selected':''}" data-action="diet-toggle:${o.id}" aria-pressed="${selected.includes(o.id)}">${I(o.icon)}<span class="grow"><strong>${E(o.name)}</strong><small>${E(o.terms.join('、')||'自定义选项')}</small></span><span class="option-check">${selected.includes(o.id)?I('check'):''}</span></button>`).join('')||'<p class="empty-diet">没有找到，可以到选项库里新增。</p>'}</div>
<div class="picker-add">${L('没有想选的？新增一项','diet-add-from-picker','plus')}</div>`,footer:B('选好了','diet-picker-done','primary')};
};
const oldSheet=P.getSheet;
P.getSheet=name=>{
if(name==='diet-picker')return P.renderDietPicker();
if(name==='recipe-allergens')return P.renderDietPicker({scope:'recipe',kind:'allergen'});
if(name==='preferences')return {title:'记住你的口味',body:`${P.field('怎么称呼你','forms.nickname',s.forms.nickname??s.nickname,'text','maxlength="16"')}
<div class="filter-section"><h3>平时喜欢</h3><div class="selection-wrap">${['清淡','少油','微辣','家常','高蛋白'].map(n=>`<button class="choice-chip ${s.preferences.includes(n)?'active':''}" data-action="preference:${n}" aria-pressed="${s.preferences.includes(n)}">${n}</button>`).join('')}</div></div>
<div class="diet-select-rows">${P.dietSelector('personal','allergen','要避开的过敏原')}${P.dietSelector('personal','avoid','不吃的食材')}</div><p class="tiny mt">一起吃饭时，会自动带入这些选择。</p>${L('统一管理饮食选项','diet-manage','settings-2')}<div class="form-error">${E(s.formError)}</div>`,footer:B('记住啦','save-preferences','primary')};
if(name==='conditions'){
const inherited=P.inheritedDiet();
return {title:'今晚想怎么吃',body:`<details class="fold"><summary>人数与时间<span class="tiny">${s.servings} 人 · ${E(s.forms.minutes||60)} 分钟</span>${I('chevron-down')}</summary><span class="field-label">一起吃饭的人</span><div class="selection-wrap">${s.people.map(n=>`<button class="choice-chip ${s.selectedPeople.includes(n)?'active':''}" data-action="person:${E(n)}" aria-pressed="${s.selectedPeople.includes(n)}">${E(n)}</button>`).join('')}</div><div class="row between mt"><span class="sub">准备几人份</span>${P.stepper('servings',s.servings)}</div>${P.field('整餐制作时间 / 分钟','forms.minutes',s.forms.minutes||60,'number','min="1" max="300"')}</details>
<div class="inherited-diet"><div class="row between"><h3>已带入家人的选择</h3><span class="mini-dot-label">自动带入</span></div><div class="inherited-line"><span>过敏原</span><div>${P.dietChips(inherited.allergen)}</div></div><div class="inherited-line"><span>不吃的食材</span><div>${P.dietChips(inherited.avoid)}</div></div></div>
<div class="filter-section"><h3>这一餐，再加一点</h3><p class="tiny mt8">只用于这一餐，个人偏好不变。</p><div class="diet-select-rows">${P.dietSelector('meal','allergen','追加过敏原')}${P.dietSelector('meal','avoid','追加不吃的食材')}</div></div>
<details class="fold"><summary>食材与选项设置${I('chevron-down')}</summary>${P.toggle('只用家里登记的可用食材','forms.stockOnly',s.forms.stockOnly)}${N('统一管理饮食选项','diet-manage','settings-2')}</details><div class="form-error">${E(s.formError)}</div>`,footer:B(s.busy?'正在搭配…':'按这些条件搭配','save-conditions','primary','sparkles',s.busy?'disabled':'')};
}
const result=oldSheet(name);if(name==='profile-more')result.body+=N('饮食选项管理','go:diet-library','list-filter');
if(name==='about')result.body=result.body.replace('第 2 版','第 3 版');
return result;
};
const profile=V.profile;V.profile=()=>profile().replace(N('更多','modal:profile-more','ellipsis'),N('饮食选项管理','go:diet-library','list-filter','添加、改名、删除，共用一套选择')+N('更多','modal:profile-more','ellipsis'));
const settings=V.settings;V.settings=()=>settings().replace('<details class="fold settings-fold">',N('饮食选项管理','go:diet-library','list-filter','过敏原与不吃的食材')+'<details class="fold settings-fold">');
V.recommend=()=>{
const effective=P.effectiveDiet(),names=P.dietNames([...effective.allergen,...effective.avoid]),valid=P.planIsValid();
return `${Title('小桃，给点灵感','想吃什么，随便说一点。',IB('搭配条件','modal:conditions','sliders-horizontal'))}<div class="inspire-scene">${P.mascot()}<span class="speech-note">好好搭配，也记住你的口味。</span></div>
<div class="prompt-box"><textarea data-field="planText" aria-label="用餐需求" placeholder="比如：想吃热乎的，半小时左右…">${E(s.planText)}</textarea><div class="row between"><button class="quiet-condition" data-action="modal:conditions">${s.servings} 人 · ${E(s.forms.minutes||60)} 分钟内${I('chevron-down')}</button>${IB(s.busy?'正在搭配':'开始搭配','generate-plan',s.busy?'loader-circle':'arrow-up','soft')}</div></div>
<button class="diet-constraint-summary" data-action="modal:conditions">${I('leaf')}<span class="grow">${names.length?'已避开 '+E(names.slice(0,3).join('、'))+(names.length>3?' 等 '+names.length+' 项':''):'选择过敏原和不吃的食材'}</span>${I('chevron-right')}</button>
${s.busy?P.loadingVisual('pot','正在搭配今晚的小菜单','把家人的选择和冰箱里的新鲜，都考虑进去。','cancel-loading'):!valid?`<div class="diet-refresh-note">${P.motionSVG('table')}<h3>饮食条件更新了</h3><p class="sub mt8">按新的选择，再找一组喜欢的菜。</p>${B('重新搭配','generate-plan','primary','sparkles')}</div>`:`${H('给今晚的小提案',L('换一组','generate-plan','refresh-cw'))}<div class="dish-list reveal-list">${s.plan.map((id,index)=>`<div style="--item:${index}">${P.dishRow(P.dishes.find(d=>d.id===id),'replace')}</div>`).join('')||P.empty('暂时没有合适的搭配','试试增加时间或换一组食材条件。','modal:conditions','调整条件')}</div>`}`;
};
const footer=P.renderFooter;
P.renderFooter=()=>{
if(s.scenario!=='normal')return '';
if(s.route==='diet-library')return s.libraryReturn?P.footer(B('返回选择','diet-library-back','primary','arrow-left')):'';
if(s.route==='recommend')return P.footer(B('今晚，就这样吃','adopt-plan','primary','utensils',s.busy||!s.plan.length||!P.planIsValid()?'disabled':''));
return footer();
};
})();
