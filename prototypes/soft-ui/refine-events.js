(function refineEvents(){
const P=window.P,{state:s,icons:I,esc:E,btn:B}=P;
const parse=value=>String(value||'').split(/[、,，\n]/).map(x=>x.trim()).filter(Boolean);
const toggle=(items,value)=>items.includes(value)?items.filter(x=>x!==value):[...items,value];
const cleanCopy=html=>html.replace(/家中已核对菜谱/g,'家中菜谱').replace(/已核对的菜谱/g,'家里的菜谱').replace(/先添加一些已核对的菜谱/g,'先添加几道喜欢的菜').replace(/当前没有会阻止选菜的待核对项。/g,'口味和过敏原都可以通过选择登记。').replace(/需要确认的事，都处理好了/g,'把你的口味告诉小桃').replace(/食材替换还需核对家人的过敏原与禁忌。/g,'替换后的过敏原也会在菜谱中标注。').replace(/我已经核对这份配方/g,'把这道菜记为想吃').replace(/需要核对/g,'过敏原提醒');
const originalState=P.stateView;P.stateView=()=>cleanCopy(originalState());
const originalSheet=P.getSheet;P.getSheet=name=>{const sheet=originalSheet(name);return {...sheet,body:cleanCopy(sheet.body||'')};};
const originalInspector=P.renderInspector;P.renderInspector=page=>cleanCopy(originalInspector(page)).replace('小图 61px','小图 54px').replace('辅助信息 10–11px','柔和层次 · 轻动效');
const originalToast=P.toast;P.toast=text=>originalToast(cleanCopy(text).replace('初稿整理好了，核对后再保存','初稿整理好了，可以接着编辑'));
const folds=new Map();let previousRoute=s.route,previousModal=s.modal;
const captureFolds=(root,key)=>{const node=document.querySelector(root);if(node&&key)folds.set(key,[...node.querySelectorAll('details.fold')].map(d=>d.open));};
const restoreFolds=(root,key)=>{const states=folds.get(key);if(states)document.querySelectorAll(root+' details.fold').forEach((d,i)=>{if(i<states.length)d.open=states[i]});};
const originalModal=P.renderModal;
P.renderModal=()=>{captureFolds('.sheet-body','modal:'+previousModal);originalModal();restoreFolds('.sheet-body','modal:'+s.modal);previousModal=s.modal;};
const originalRender=P.render;
P.render=()=>{
captureFolds('#app','page:'+previousRoute);const entering=previousRoute!==s.route;
originalRender();restoreFolds('#app','page:'+s.route);
document.querySelector('#app').classList.toggle('route-enter',entering);
previousRoute=s.route;
};
P.cheer=message=>{
document.querySelector('.pick-celebration')?.remove();
const cheer=document.createElement('div');cheer.className='pick-celebration';cheer.setAttribute('role','status');cheer.innerHTML='<span class="tiny-pea"></span><span>'+E(message)+'</span>';document.querySelector('#phone').append(cheer);setTimeout(()=>cheer.remove(),1300);
};
const originalDispatch=P.dispatch;
P.dispatch=async action=>{
const [type,...parts]=action.split(':'),value=parts.join(':'),id=Number(parts[0]);
switch(type){
case 'catalog-view':s.catalogView=value;P.render();return;
case 'filter-category':s.categoryFilters=toggle(s.categoryFilters,value);P.render();return;
case 'filter-tag':s.tagFilters=toggle(s.tagFilters,value);P.render();return;
case 'filter-allergen':s.excludeAllergens=toggle(s.excludeAllergens,value);P.render();return;
case 'remove-filter':s.categoryFilters=s.categoryFilters.filter(x=>x!==value);s.tagFilters=s.tagFilters.filter(x=>x!==value);s.excludeAllergens=s.excludeAllergens.filter(x=>'不含'+x!==value);P.render();return;
case 'clear-filters':case 'reset-filter-sheet':
s.categoryFilters=[];s.tagFilters=[];s.excludeAllergens=[];s.query='';s.tagSearch='';s.filters.stock=false;s.filters.fast=false;P.render();return;
case 'filter-wish':s.catalogView=s.catalogView==='wish'?'all':'wish';P.render();return;
case 'recipe-category':s.editor.category=value;P.render();return;
case 'recipe-tag':s.editor.tags=toggle(parse(s.editor.tags),value).join('、');P.render();return;
case 'add-custom-tag':{
const tag=s.newTag.trim();if(!tag){P.toast('给这个小标签起个名字吧');return;}
if(/[、,，\n]/.test(tag)){P.toast('一次添加一个标签就好');return;}
if(tag.length>16){P.toast('标签写短一点，最多 16 个字');return;}
s.editor.tags=[...new Set([...parse(s.editor.tags),tag])].join('、');s.newTag='';P.render();P.toast('新标签已选中，保存菜谱后就能用来找菜');return;
}
case 'recipe-allergen':s.editor.allergens=toggle(P.dishAllergens(s.editor),value).join('、');P.render();return;
case 'tag-jump':s.query='';s.categoryFilters=[];s.tagFilters=[value];s.excludeAllergens=[];s.catalogView='all';s.filters.fast=false;s.filters.stock=false;P.go('menu');return;
case 'pet-peach':{
const peach=document.querySelector('.peach-friend'),message=document.querySelector('#scene-message');
peach?.classList.remove('waving');requestAnimationFrame(()=>peach?.classList.add('waving'));
if(message)message.textContent='嘿，今天也要好好吃饭呀';
setTimeout(()=>{peach?.classList.remove('waving');if(message)message.textContent='小桃和小豌豆，等你开饭'},2300);return;
}
case 'blocked':{
const d=P.dishes.find(d=>d.id===id),conflicts=P.dishAllergens(d).filter(a=>s.allergies.includes(a)||a==='甲壳类');P.toast('含'+conflicts.join('、')+'，与这餐的过敏原设置有重合');return;
}
case 'verify':return P.dispatch('choose:'+id);
case 'detail-choose':return P.dispatch('choose:'+s.dish);
case 'choose':{
const d=P.dishes.find(d=>d.id===id),adding=!s.mine.includes(id);if(adding&&P.isBlocked(d))return P.dispatch('blocked:'+id);
await originalDispatch(action);if(adding)P.cheer('好呀，今晚加上它');return;
}
case 'save-editor':s.editor.verified=true;await originalDispatch(action);return;
case 'adopt-one':if(P.isBlocked(P.dishes.find(d=>d.id===id)))return P.dispatch('blocked:'+id);break;
case 'adopt-plan':{
const safe=s.plan.filter(id=>!P.isBlocked(P.dishes.find(d=>d.id===id)));s.mine=[...new Set([...s.mine,...safe])];s.mealStatus='collecting';P.go('meal');P.open('basket');if(safe.length<s.plan.length)P.toast('已跳过含所选过敏原的菜');return;
}
case 'confirm-menu':{
const conflict=s.final.map(id=>P.dishes.find(d=>d.id===id)).find(d=>P.isBlocked(d));if(conflict)return P.dispatch('blocked:'+conflict.id);break;
}
case 'wheel-adopt':if(s.wheelResult!==null&&P.isBlocked(P.dishes.find(d=>d.id===s.wheelResult)))return P.dispatch('blocked:'+s.wheelResult);break;
case 'save-preferences':delete s.forms.extraAllergy;await originalDispatch(action);return;
case 'rule-mode':s.ruleMode=true;s.scenario='normal';s.busy=false;P.go('recommend');P.toast('从家里的菜谱里，找一组好搭配');return;
case 'reset-confirm':await originalDispatch(action);P.configureV2();folds.clear();P.render();return;
case 'shopping-item':if(s.purchased){P.toast('这项已经记入冰箱了');return;}break;
}
return originalDispatch(action);
};
P.showOverview=()=>{
const overview=P.$('#overview'),stage=P.$('.review-stage');
if(!overview.hidden){overview.hidden=true;stage.hidden=false;stage.style.display='';return;}
stage.hidden=true;stage.style.display='none';overview.hidden=false;document.body.classList.remove('directory-open');
const route=s.route,scenario=s.scenario,styles=[...document.querySelectorAll('style')].map(n=>n.textContent).join('\n'),symbols=document.querySelector('.icons-source').outerHTML;
s.scenario='normal';
const snapshots=P.pages.map(page=>{
s.route=page.id;const main=['home','menu','inventory','profile'].includes(page.id);
return '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>'+styles+'</style></head><body class="embed">'+symbols+'<div class="phone" style="width:390px;height:750px;border-radius:0;box-shadow:none"><div class="status-bar"><span>9:41</span></div><header class="app-header">'+(main?'美味予你':E(page.title))+'</header><div class="app-scroll"><div id="app">'+P.views[page.id]()+'</div></div><div>'+P.renderFooter()+'</div><nav class="tabbar" '+(main?'':'hidden')+'>'+[['house','今天'],['book-open','菜谱'],['refrigerator','食材'],['users','我的']].map(([icon,title])=>'<span class="tab-item">'+I(icon)+'<span>'+title+'</span></span>').join('')+'</nav></div></body></html>';
});
s.route=route;s.scenario=scenario;
overview.innerHTML='<div class="overview-head"><div><div class="eyebrow">ALL SCREENS</div><h1>每一页，都在这里</h1><p class="sub mt8">'+P.pages.length+' 个页面与场景 · 点击进入可交互预览</p></div>'+B('返回预览','overview','soft')+'</div><div class="overview-grid">'+P.pages.map(p=>'<button class="overview-tile" data-action="overview-go:'+p.id+'"><div class="overview-window"><iframe tabindex="-1" title="'+E(p.title)+'缩略图" sandbox loading="lazy"></iframe></div><h3>'+p.number+' / '+p.title+'</h3><p>'+p.group+'</p></button>').join('')+'</div>';
overview.querySelectorAll('iframe').forEach((frame,index)=>frame.srcdoc=snapshots[index]);
};
P.pages.find(p=>p.id==='capture').description='写下做法或选用照片，整理成可编辑的菜谱。过敏原通过固定选项记录。';
P.pages.find(p=>p.id==='repeat').modules=[['选择就餐成员','modal:meal-edit'],['查看饮食偏好','go:review'],['去菜谱补充','go:menu']];
document.body.classList.add('focus');
document.querySelectorAll('.version-pill').forEach(n=>n.textContent='V 02');
document.querySelector('.studio-brand small').textContent='杏桃日常 / V02';
P.render();
})();
