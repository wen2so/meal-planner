(function refineViews(){
const P=window.P,{state:s,icons:I,esc:E,btn:B,link:L,ib:IB,tag:T,section:H,nav:N,notice:NT,title:Title}=P,V=P.views;
P.friends=()=>`<div class="food-friends"><button class="peach-friend" data-action="pet-peach" aria-label="和小桃打招呼">${P.mascot()}<span class="friend-shadow"></span></button><span class="pea-friend" role="img" aria-label="眨眼的小豌豆"><i class="pea-face"></i><i class="pea-leaf"></i></span><i class="friend-spark one"></i><i class="friend-spark two"></i><i class="friend-spark three"></i></div>`;
V.home=()=>`<div class="home-top"><button class="table-name" data-action="modal:spaces">${E(s.table)}${I('chevron-down')}</button><button class="weather" data-action="modal:city">${I('cloud-sun')}${E(s.city)} · 18°</button></div>
<div class="home-title"><p>11 月 12 日 · 星期四</p><h1>日子慢慢过，<br>饭要好好吃。</h1></div>
<section class="dinner-scene"><div class="scene-message" id="scene-message">小桃和小豌豆，等你开饭</div>${P.friends()}<span class="scene-leaf l1"></span><span class="scene-leaf l2"></span><span class="scene-leaf l3"></span><div class="scene-bottom"><span class="scene-caption">TONIGHT, TOGETHER</span><h2>今晚，吃点喜欢的</h2><div class="row center scene-people">${P.avatars()}<span>${s.selectedPeople.length} 位家人 · ${s.servings} 人份</span></div>${B(s.mealStatus==='cooking'?'今晚的菜单':s.mealStatus==='completed'?'安排新的一餐':'一起选菜',s.mealStatus==='cooking'?'go:confirmed':s.mealStatus==='completed'?'modal:meal-new':'go:meal','primary block','arrow-right')}</div></section>
<div class="inspiration-line"><span>还没有灵感？</span>${L('帮我搭配','go:recommend','sparkles')}<span class="small-dot"></span>${L('转盘决定','go:wheel','dices')}</div>
${P.allSelected().length?`<button class="tonight-preview" data-action="modal:basket"><span class="preview-thumbs">${P.allSelected().slice(0,3).map(id=>{const d=P.dishes.find(d=>d.id===id);return d.image?`<img src="${P.photos[d.image]}" alt="${E(d.name)}">`:`<span class="mini-food">${I(d.icon)}</span>`}).join('')}</span><span class="grow"><strong>已经有 ${P.allSelected().length} 道小期待</strong><small>看看家人都选了什么</small></span>${I('chevron-right')}</button>`:''}
<button class="fresh-whisper" data-action="expiring"><span class="tiny-pea"></span><span>冰箱里的生菜，今天也很新鲜</span>${I('chevron-right')}</button>`;
V.menu=()=>`<div class="library-heading"><div><span class="eyebrow">OUR LITTLE COOKBOOK</span><h1>家里的味道</h1></div>${IB('记一道新菜','go:capture','plus','soft')}</div>${P.catalog()}`;
V.meal=()=>`<div class="meal-v2-heading"><button class="meal-context" data-action="modal:meal-more"><span>今天 · ${E(s.mealName)}</span>${I('chevron-down')}</button><div class="row">${P.avatars()}${IB('今晚的安排','modal:meal-more','ellipsis')}</div></div><h1 class="meal-heading">挑几道，大家都喜欢的</h1><p class="sub mb">想吃哪道，就把它收进今晚。</p>${P.catalog()}`;
V.recommend=()=>`${Title('小桃，给点灵感','想吃什么，随便说一点。',IB('搭配条件','modal:conditions','sliders-horizontal'))}<div class="inspire-scene">${P.mascot()}<span class="speech-note">清淡一点？还是来点下饭的？</span></div>
<div class="prompt-box"><textarea data-field="planText" aria-label="用餐需求" placeholder="比如：今天想吃点热乎的…">${E(s.planText)}</textarea><div class="row between"><button class="quiet-condition" data-action="modal:conditions">${s.servings} 人 · ${E(s.forms.minutes||60)} 分钟内${I('chevron-down')}</button>${IB(s.busy?'正在搭配':'开始搭配','generate-plan',s.busy?'loader-circle':'arrow-up','soft')}</div></div>
${H(s.ruleMode?'从家里的菜谱挑了这些':'给今晚的三道小提案',L('换一组','generate-plan','refresh-cw'))}
${s.busy?`<div class="card mint center"><span class="spinner"></span><p class="sub mt8">小桃正在翻家里的菜谱…</p>${L('先不搭配了','cancel-loading')}</div>`:s.plan.map(id=>P.dishRow(P.dishes.find(d=>d.id===id),'replace')).join('')}
<div class="recommend-footnote"><span class="tiny-pea"></span><span>生菜可以趁新鲜用上</span>${L('看看搭配','modal:meal-review','chevron-right')}</div>`;
V.profile=()=>`<div class="profile-v2-heading"><span class="avatar large">${E(s.nickname.slice(0,1))}</span><div class="grow"><h1>${E(s.nickname)}</h1><p class="sub mt8">有人一起吃饭，就很开心。</p></div><span class="profile-peach">${P.mascot()}</span></div>
<div class="profile-preference" role="group" aria-label="我的口味"><span class="eyebrow">MY TASTE</span><div class="row between mt8"><h2>记住你喜欢的</h2>${L('去设置','modal:preferences','arrow-right')}</div><p class="sub mt8">${s.preferences.map(E).join(' · ')||'告诉小桃你的口味'}</p></div>
<div class="simple-menu">${N('我们的餐桌','go:settings','users',s.people.length+' 位家人，一起选菜')}${N('一起吃过的饭','go:history','history','那些好好吃饭的日常')}${N('口味与过敏原','modal:preferences','leaf','喜欢什么，避开什么')}${N('更多','modal:profile-more','ellipsis')}</div><p class="profile-signature">一日三餐，有人惦记。</p>`;
const originalGetSheet=P.getSheet;
P.getSheet=name=>name==='profile-more'?{title:'还有这些小事',body:`${N('已归档的菜谱','go:archive','archive')}${N('邀请家人','modal:invite','user-plus')}${N('关于美味予你','modal:about','sprout')}`}:originalGetSheet(name);
V.review=()=>`${Title('记住你的口味','选一选，家人也能更了解你。')}<div class="preference-illustration">${P.mascot('mint')}<p>喜欢的多一点，<br>不合适的绕开一点。</p></div><div class="card flush">${N('口味与过敏原','modal:preferences','leaf',s.preferences.join(' · '))}</div>${H('需要避开的过敏原')}<div class="selection-wrap">${s.allergies.map(a=>`<span class="choice-chip active">${E(a)}</span>`).join('')||'<p class="sub">暂未选择</p>'}</div>${L('重新选择','modal:preferences','pencil')}`;
V.detail=()=>{
const d=P.dishes.find(d=>d.id===s.dish)||P.dishes[0],a=P.dishAllergens(d),ratio=s.detailServings/d.servings;
return `${d.image?`<div class="recipe-photo-wrap"><img class="recipe-hero" src="${P.photos[d.image]}" alt="${E(d.name)}"><span class="recipe-photo-label">家里的味道</span></div>`:`<div class="dish-illustration">${I(d.icon)}</div>`}
<div class="row between"><h1>${E(d.name)}</h1>${IB('菜谱更多操作','modal:dish-more','ellipsis')}</div><div class="recipe-meta"><span>${I('clock')}${d.minutes} 分钟</span><span>${I('users')}${d.servings} 人份</span><button class="wish-line ${s.wishes.includes(d.id)?'on':''}" data-action="wish:${d.id}">${I('heart')}${s.wishes.includes(d.id)?'已想吃':'想吃'}</button></div>
<div class="recipe-labels">${d.tags.map(t=>`<button data-action="tag-jump:${E(t)}">${E(t)}</button>`).join('')}</div>
${s.historyMode?'<p class="tiny mt8">这是这一餐保存的配方。</p>':''}
${s.candidateMode?L('收进家中菜谱','collect-dish','book-heart'):''}
<div class="allergen-strip">${I('info')}<span>过敏原</span><strong>${a.length?a.map(E).join('、'):'暂未标注'}</strong></div>
${H('准备这些食材',P.stepper('detailServings',s.detailServings))}<div class="ingredient-paper">${d.ingredients.map(([n,q,u])=>`<div class="compact-row between"><span>${E(n)}</span><span class="sub">${Math.round(q*ratio*100)/100} ${u}</span></div>`).join('')}</div>
${H('跟着做，一步一步')}${d.steps.map((t,n)=>`<div class="step"><span class="step-no">${String(n+1).padStart(2,'0')}</span><p>${E(t)}</p></div>`).join('')}`;
};
V.edit=()=>`${Title(s.editingDish!==undefined?'记住这道家常味':'记一道自己的拿手菜','慢慢写，留住家里的味道。',IB('草稿与更多操作','modal:editor-more','ellipsis'))}
${P.field('菜名','editor.name',s.editor.name,'text','maxlength="40" placeholder="比如：妈妈的番茄炒蛋"')}
<div class="recipe-basics"><label><span>几人份</span><input type="number" min="1" max="20" data-field="editor.servings" value="${s.editor.servings}" aria-label="标准份数"></label><span class="basics-divider"></span><label><span>多少分钟</span><input type="number" min="1" max="300" data-field="editor.minutes" value="${s.editor.minutes}" aria-label="预计制作时间"></label></div>
<button class="photo-inline" data-action="modal:photo">${I('camera')}<span>${s.editor.photo?'换一张菜品照片':'留一张照片'}</span><small>选填</small>${I('plus')}</button>
<details class="fold editor-fold" open><summary>食材与用量<span class="tiny">${s.editor.ingredients.length} 项</span>${I('chevron-down')}</summary>${s.editor.ingredients.map((r,n)=>`<div class="ingredient-input"><input class="input" data-field="editor.ingredients.${n}.name" value="${E(r.name)}" placeholder="食材" aria-label="第${n+1}项食材名称"><input class="input" type="number" min="0.01" data-field="editor.ingredients.${n}.qty" value="${E(r.qty)}" aria-label="第${n+1}项数量"><select class="input" data-field="editor.ingredients.${n}.unit" aria-label="第${n+1}项单位">${['g','ml','个','份'].map(u=>`<option ${r.unit===u?'selected':''}>${u}</option>`).join('')}</select>${IB('删除第'+(n+1)+'项食材','remove-ingredient:'+n,'x')}</div>`).join('')}${L('加一种食材','add-ingredient','plus')}</details>
<details class="fold editor-fold"><summary>怎么做<span class="tiny">${s.editor.steps.length} 步</span>${I('chevron-down')}</summary>${s.editor.steps.map((t,n)=>`<div class="row start mt8"><span class="step-no">${n+1}</span><textarea class="input grow" data-field="editor.steps.${n}" aria-label="第${n+1}步做法">${E(t)}</textarea>${IB('删除第'+(n+1)+'步','remove-editor-step:'+n,'x')}</div>`).join('')}${L('再写一步','add-editor-step','plus')}</details>
<div class="editor-classification">${N('分类','modal:recipe-category','utensils','',E(s.editor.category))}${N('小标签','modal:recipe-tags','tags','',E(s.editor.tags||'添加标签'))}${N('过敏原','modal:recipe-allergens','leaf','',E(P.dishAllergens(s.editor).join('、')||'选择'))}</div><div class="form-error">${E(s.formError)}</div>`;
const complete=V.completed;
V.completed=()=>`<div class="confetti" aria-hidden="true">${Array.from({length:9},(_,i)=>`<i style="--i:${i};--x:${(i-4)*27}px;--y:${40+(i%3)*32}px"></i>`).join('')}</div>`+complete();
const inventory=V.inventory;
V.inventory=()=>inventory().replace(/<div class="summary-stats">[\s\S]*?<\/div><\/div>/,'<div class="fridge-whisper"><span class="tiny-pea"></span><span>今天，先吃新鲜的。</span></div>').replace(/<div class="mt8"><div class="notice[\s\S]*?过期批次不计入可用量[\s\S]*?<\/div><\/div><\/div>/,'');
for(const [key,view] of Object.entries(V)){
V[key]=()=>view().replace(/已人工核对/g,'已登记').replace(/家中已核对菜谱/g,'家中菜谱').replace(/已核对的菜谱/g,'家里的菜谱').replace(/已核对菜谱/g,'家中菜谱').replace(/配方待核对/g,'新配方').replace(/待核对/g,'初稿').replace(/请核对用量、做法、调味与过敏原。/g,'食材、做法和过敏原都可以在下一步调整。').replace(/核对并编辑菜谱/g,'编辑这份菜谱').replace(/AI 新菜需核对食材、调味和过敏原后再选。/g,'新菜可以先编辑，再加入菜单。');
}
const footer=P.renderFooter;
P.renderFooter=()=>{
if(s.scenario!=='normal')return '';
if(s.route==='menu')return '';
if(s.route==='meal')return `<div class="basket-v2"><button class="basket-character" data-action="modal:basket" aria-label="看看今晚的菜单"><span class="basket-count">${P.allSelected().length}</span>${I('shopping-basket')}</button><button class="grow" data-action="modal:basket" style="text-align:left"><strong>今晚有 ${P.allSelected().length} 道小期待</strong><small>我选了 ${s.mine.length} 道</small></button>${B('选好了','modal:basket','primary small')}</div>`;
if(s.route==='edit')return P.footer(B('收进家里的菜谱','save-editor','primary','book-heart'));
if(s.route==='recommend')return P.footer(B('今晚，就这样吃','adopt-plan','primary','utensils',s.busy?'disabled':''));
return footer();
};
})();
(function refineSecondaryViews(){
const P=window.P,{state:s,icons:I,esc:E,btn:B,link:L,ib:IB,title:Title,nav:N,section:H}=P,V=P.views;
V.confirmed=()=>`${Title('今晚菜单，定好了','都是大家想吃的，好好做一顿。',IB('今晚的安排','modal:meal-more','ellipsis'))}
<div class="meal-caption">${P.avatars()}<span>${s.selectedPeople.length} 位家人 · ${s.servings} 人份 · ${s.final.length} 道菜</span></div>
<div class="dish-list">${s.final.map(id=>P.dishes.find(d=>d.id===id)).filter(Boolean).map(d=>P.dishRow(d,'view')).join('')}</div>
<div class="dinner-note"><span class="tiny-pea"></span><span>${s.purchased?'食材都收好了，小豌豆等你开火。':'冰箱里已有的，这次也一起用上。'}</span></div>
<div class="row between mt">${L('看看这餐搭配','modal:meal-review','sparkles')}${L('调整菜单','modal:reopen','pencil')}</div>
<div class="row between mt">${L('先看看做法','go:cooking','chef-hat')}${L('已经做好了','go:complete','arrow-right')}</div>`;
V.shopping=()=>`${Title('买齐这一餐','买到了就勾上，数量按实际填写。',IB('采购统一设置','modal:shopping-settings','sliders-horizontal'))}
<div class="row between mt"><h2>${s.purchased?'食材齐了，可以开火啦':`还需补 ${s.shopping.length} 样食材`}</h2>${s.purchased?I('circle-check'):L(s.shopping.every(x=>x.checked)?'取消全选':'全选','shopping-all')}</div>
<div class="progress-track"><span style="width:${s.purchased?100:s.shopping.length?s.shopping.filter(x=>x.checked).length/s.shopping.length*100:0}%"></span></div>
${s.shopping.map((x,n)=>`<div class="shopping-v2-row"><div class="row"><input class="shopping-check" type="checkbox" data-field="shopping.${n}.checked" ${x.checked?'checked':''} ${s.purchased?'disabled':''} aria-label="勾选已购${E(x.name)}"><div class="grow"><h3>${E(x.name)}</h3><p class="tiny mt8">${s.purchased?'已收进冰箱':x.place+' · '+(x.date||'日期可补填')}</p></div><input class="qty-input" type="number" min="0.01" data-field="shopping.${n}.qty" value="${x.qty}" aria-label="${E(x.name)}实际购买数量" ${s.purchased?'disabled':''}><span class="tiny">${x.unit}</span>${s.purchased?'':IB('修改'+x.name+'采购信息','shopping-item:'+n,'chevron-right')}</div></div>`).join('')}
<div class="simple-menu mt">${N('看看家里已有的','modal:have-stock','refrigerator')}${N('顺手还买了别的','go:capture-stock','plus')}</div><div class="center mt">${L('食材都有了，先看做法','go:cooking','arrow-right')}</div>`;
V.settings=()=>`${Title('我们的餐桌','一家人的口味，慢慢记住。',IB('编辑餐桌名称','modal:rename-space','pencil'))}
<div class="dinner-note"><span class="tiny-pea"></span><span>${E(s.table)} · ${s.people.length} 位家人</span>${L('换一张','modal:spaces','chevron-down')}</div>
${H('一起吃饭的人',s.role!=='member'?L('叫家人来','modal:invite','user-plus'):'')}
<div class="settings-family">${s.people.map((name,i)=>`<div class="member-row"><span class="avatar">${E(name.slice(0,1))}</span><span class="grow"><h3>${E(name)}${i===0?'（我）':''}</h3><span class="tiny">${i===0?(s.role==='owner'?'创建者':s.role==='admin'?'管理员':'成员'):s.admin===name?'管理员':'成员'} · ${['清淡、少油','不吃甲壳类','喜欢家常菜'][i]||'口味待填写'}</span></span>${i===0?L('口味','modal:preferences'):s.role==='owner'?L('管理','member:'+name):''}</div>`).join('')}</div>
<details class="fold settings-fold"><summary>餐桌的小设置${I('chevron-down')}</summary>${P.toggle('菜单确定后，帮我看看搭配','autoReview',s.autoReview)}${N('创建另一张餐桌','modal:create-space','plus')}${N('用邀请码加入餐桌','modal:join-space','user-plus')}</details>
<details class="fold"><summary>管理与记录${I('chevron-down')}</summary>${s.role!=='member'?N('整理较旧的记录','modal:compact','archive')+N('清理一年前的用餐记录','modal:prune','history'):''}${N('关于美味予你','modal:about','info')}${s.role!=='owner'?N('退出这张餐桌','modal:leave-space','log-out'):N('转让餐桌创建者','modal:transfer','arrow-right-left')}</details>`;
const components=V.components;
V.components=()=>components().replace('我已经核对这份配方','把这道菜记为想吃').replace('需要核对','过敏原提醒')+`<div class="component-section"><h3>08 / 分类、标签与过敏原</h3><div class="stack">${B('选分类','modal:recipe-category','soft','utensils')}${B('选标签或自己添加','modal:recipe-tags','soft','tags')}${B('选择菜品过敏原','modal:recipe-allergens','mint','leaf')}</div></div>`;
const footer=P.renderFooter;
P.renderFooter=()=>s.route==='confirmed'&&s.scenario==='normal'?P.footer(B(s.purchased?'食材齐了，开火吧':'去买还缺的 '+s.shopping.length+' 样',s.purchased?'go:cooking':'go:shopping','primary',s.purchased?'chef-hat':'shopping-basket')):footer();
})();
