(function shell(){
const P=window.P,{state:s,icons:I,esc:E,btn:B,link:L,ib:IB,tag:T}=P;
P.stateView=()=>{
const titles={menu:['还没有自己的菜谱','记下一道拿手菜，让美味慢慢攒起来。','go:capture','添加第一道菜'],inventory:['给家里添点新鲜','拍照或写下买了什么，核对后一起入库。','go:capture-stock','添加食材'],history:['第一份用餐回忆，等你记录','从今天这一餐开始。','modal:meal-new','安排一餐'],wheel:['还没有符合条件的候选菜','调整候选范围，或先添加一些已核对的菜谱。','go:menu','去家中菜谱'],archive:['没有归档的菜谱','喜欢的菜，都好好收在家中菜谱里。','go:menu','回到菜谱'],review:['需要确认的事，都处理好了','当前没有会阻止选菜的待核对项。','go:home','回到今天']};
if(s.scenario==='empty'){const a=titles[s.route]||['今天吃什么，慢慢想','先让搭配助手给一点灵感，或者自己选几道喜欢的。','go:recommend','帮我搭配'];return P.empty(...a);}
if(s.scenario==='loading')return `${P.title('正在准备你的餐桌','稍等一会儿，内容马上就来。')}<div class="skeleton" style="height:118px;margin:20px 0"></div>${Array.from({length:4},()=>`<div class="dish-row"><div class="skeleton skeleton-thumb"></div><div class="grow"><div class="skeleton skeleton-line"></div><div class="skeleton skeleton-line short"></div></div></div>`).join('')}<div class="center mt">${L('返回正常状态','retry')}</div>`;
const configs={
error:['wifi-off','刚才没有连上','输入已保留，稍后可以接着试。','retry','重新尝试'],
conflict:['refresh-cw','家人刚更新了内容','请对照最新内容核对。刚才填的数量和文字都还在。','resolve-conflict','查看最新内容'],
permission:['shield-alert','这一步，请家人来确认','当前是普通成员视角。发起人或管理员可以确认菜单、核对消耗。','modal:share','提醒家人'],
'ai-error':['sparkles','搭配助手暂时没回应','可以重试，也可以先用家中已核对菜谱搭配。','rule-mode','先用规则推荐'],
quota:['hourglass','今天的整理次数用完了','已整理的内容还在，可以手动补充菜谱或食材。','quota-manual','手动继续'],
insufficient:['package-minus','有一项库存还不够',s.shortage?`${E(s.shortage.name)}实际消耗 ${s.shortage.qty} ${s.shortage.unit}，当前登记可用 ${s.shortage.available} ${s.shortage.unit}。请补充采购或修改实际消耗。`:'三文鱼实际消耗 300 g，当前登记可用 200 g。请补充采购或修改实际消耗。','go:shopping','补充采购记录']
};
const a=configs[s.scenario]||configs.error;
return `${P.title(s.route==='states'?'状态预览':P.pages.find(p=>p.id===s.route).title)}<div class="empty"><span class="quick-icon" style="margin:auto;width:51px;height:51px">${I(a[0])}</span><h2>${a[1]}</h2><p>${a[2]}</p>${B(a[4],a[3],'primary')}${s.scenario==='ai-error'?B('重试','retry'):''}${s.scenario==='insufficient'?B('修改实际消耗','fix-consumption','soft'):''}<div>${L('返回正常页面','retry')}</div></div>${s.scenario==='conflict'?`<div class="card"><h3>保留的输入</h3><p class="sub mt8">${E(s.editor.name||'番茄炒蛋')} · 食材与做法未丢失</p></div>`:''}`;
};
P.renderFooter=()=>{
if(s.scenario!=='normal')return '';
switch(s.route){
case 'meal':case 'menu':return P.basketFooter();
case 'detail':return s.historyMode?P.footer(B('返回本餐记录','go:completed','soft block')):P.footer(`<span class="summary">${s.mine.includes(s.dish)?'已选入这餐':'加入今天的'+E(s.mealName)}<small>${s.servings} 人份 · ${s.mine.includes(s.dish)?'可以取消自己的选择':'家人一起看得见'}</small></span>${B(s.mine.includes(s.dish)?'取消我的选择':'选入这餐','detail-choose','primary','plus')}`);
case 'recommend':return P.footer(`<span class="summary">${s.plan.length} 道菜<small>加入今天的${E(s.mealName)}</small></span>${B('就这样吃','adopt-plan','primary','check',s.busy?'disabled':'')}`);
case 'shopping':return P.footer(s.purchased?B('食材齐了，去做饭','go:cooking','primary','chef-hat'):`<span class="summary">已购 ${s.shopping.filter(x=>x.checked).length} 项<small>按实际数量登记</small></span>${B('确认已购并入库','save-shopping','primary','package-check',s.shopping.some(x=>x.checked)?'':'disabled')}`);
case 'cooking':return P.footer(B('这道做好了','cooking-next','primary','check')+B('去收尾','go:complete','soft'));
case 'complete':return P.footer(s.role==='member'?B('提醒家人收尾','modal:share','primary'):B(s.skipStock?'确认只记录用餐':'确认消耗，完成这一餐','complete-meal','primary','check'));
case 'completed':return P.footer(B('回到今天','go:home','soft')+B('再安排这一餐','go:repeat','primary','rotate-ccw'));
case 'repeat':return P.footer(B('按这 '+s.repeat.length+' 道菜，新开一餐','repeat-meal','primary','plus',s.repeat.length?'':'disabled'));
case 'edit':return P.footer(B('保存草稿','save-draft','soft')+B('保存到家中菜谱','save-editor','primary','check'));
case 'stock-draft':return P.footer(B('确认 '+s.stockRows.length+' 项，入库','save-stock-draft','primary','package-check',s.stockRows.length?'':'disabled'));
default:return '';
}
};
P.renderInspector=page=>`<div class="eyebrow">SCREEN ${page.number} / ${P.pages.length}</div><h2>${page.title}</h2><p>${page.description}</p>
<h3>本页可体验</h3>${page.modules.map(([label,action])=>`<button class="module-link" data-action="${action}"><span>${label}</span>${I('arrow-up-right')}</button>`).join('')}
<h3>杏桃日常</h3><div class="swatches"><span class="swatch" style="background:#fcf9f4" title="奶油白"></span><span class="swatch" style="background:#f9e3d6" title="浅杏桃"></span><span class="swatch" style="background:#a94f35" title="杏桃深色"></span><span class="swatch" style="background:#e7f0e8" title="薄荷绿"></span></div>
<div class="design-spec"><span>紧凑列表</span><span>小图 61px</span></div><div class="design-spec"><span>轻圆角 · 小控件</span><span>辅助信息 10–11px</span></div>
<div class="review-widths">${[360,390,430].map(w=>`<button class="review-button ${P.width===w?'active':''}" data-action="width:${w}">${w}px</button>`).join('')}</div>
<h3>这页的意见</h3><textarea class="review-note" data-review-note aria-label="这页的设计意见" placeholder="例如：按钮再浅一点，菜品行更紧凑…">${E(P.reviewNotes[page.id]||'')}</textarea><div class="feedback-actions"><span data-note-status>${P.reviewNotes[page.id]?'已保存到本机':'填写后自动保存在本机'}</span><button class="review-button" data-action="export-notes">导出意见</button></div>
<div class="screen-pager"><button class="review-button" data-action="prev-page">上一页</button><button class="review-button" data-action="next-page">下一页</button></div>
<p class="tiny-note">此处是设计评审说明。手机内全部为示例数据，操作不会连接正式服务。食物照片沿用项目内的示例素材。</p>`;
P.width=390;
P.render=()=>{
const scroll=P.$('#app-scroll'),top=scroll.scrollTop,modalScroll=P.$('.sheet-body')?.scrollTop||0,active=document.activeElement,field=active?.dataset?.field,start=active?.selectionStart,end=active?.selectionEnd;
const page=P.pages.find(p=>p.id===s.route)||P.pages[0],main=['home','menu','inventory','profile'].includes(s.route);
document.title=page.title+' · 美味予你设计原型';
P.$('#review-breadcrumb').textContent=page.group+' / '+page.title;
let group='';
P.$('#page-nav').innerHTML=P.pages.map(p=>{const heading=group!==p.group?`<div class="nav-group">${p.group}</div>`:'';group=p.group;return heading+`<a href="#${p.id}" data-action="go:${p.id}" class="page-link ${p.id===s.route?'active':''}" ${p.id===s.route?'aria-current="page"':''}><span class="num">${p.number}</span><span>${p.title}</span></a>`}).join('');
P.$('#app-header').innerHTML=`<div class="header-start">${main?`<span class="header-logo">${I('sprout')}美味予你</span>`:IB('返回上一页','back','chevron-left')+`<span class="nav-title">${page.title}</span>`}</div><button class="wechat-capsule" data-action="modal:app-menu" aria-label="小程序菜单">${I('ellipsis')}<span class="capsule-line"></span>${I('circle-dot')}</button>`;
P.$('#app').innerHTML=s.scenario==='normal'?(P.views[s.route]?.()||P.empty()):P.stateView();
P.$('#app-footer').innerHTML=P.renderFooter();
const tab=P.$('#tabbar');tab.hidden=!main;tab.innerHTML=[['home','今天','house'],['menu','菜谱','book-open'],['inventory','食材','refrigerator'],['profile','我的','users']].map(([id,t,i])=>`<button class="tab-item ${s.route===id?'active':''}" data-action="go:${id}" ${s.route===id?'aria-current="page"':''}>${I(i)}<span>${t}</span></button>`).join('');
P.$('#inspector').innerHTML=P.renderInspector(page);
P.renderModal();scroll.scrollTop=top;
if(P.$('.sheet-body'))P.$('.sheet-body').scrollTop=modalScroll;
if(field){const next=document.querySelector(`[data-field="${CSS.escape(field)}"]`);if(next){next.focus({preventScroll:true});if(typeof start==='number'&&['text','search','textarea'].includes(next.type))try{next.setSelectionRange(start,end)}catch{}}}
};
P.showOverview=()=>{
const o=P.$('#overview'),stage=P.$('.review-stage');
if(!o.hidden){o.hidden=true;stage.hidden=false;stage.style.display='';return;}
stage.hidden=true;stage.style.display='none';o.hidden=false;
const base=location.href.split('?')[0].split('#')[0];
o.innerHTML=`<div class="overview-head"><div><div class="eyebrow">ALL SCREENS</div><h1>每一页，都在这里</h1><p class="sub mt8">${P.pages.length} 个页面与场景 · 点击进入可交互预览</p></div>${B('返回预览','overview','soft')}</div><div class="overview-grid">${P.pages.map(p=>`<button class="overview-tile" data-action="overview-go:${p.id}"><div class="overview-window"><iframe tabindex="-1" title="${p.title}缩略图" src="${base}?embed=1#${p.id}" loading="lazy"></iframe></div><h3>${p.number} / ${p.title}</h3><p>${p.group}</p></button>`).join('')}</div>`;
};
P.renderReviewDialog=(title,body)=>{
P.$('#review-overlay').innerHTML=`<div class="review-dialog-mask" data-action="review-close"><section class="review-dialog" role="dialog" aria-modal="true" aria-label="${E(title)}" data-stop><div class="row between"><h2>${title}</h2>${IB('关闭','review-close','x')}</div>${body}</section></div>`;
};
})();
