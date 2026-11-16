(function refineCatalog(){
const P=window.P,{state:s,icons:I,esc:E,btn:B,link:L,ib:IB,tag:T,section:H,notice:NT}=P;
P.allergenOptions=[
['乳制品','milk','牛奶、奶酪、黄油'],['蛋类','egg','鸡蛋、鸭蛋'],['鱼类','fish','三文鱼、鳕鱼'],['甲壳类','shrimp','虾、蟹、龙虾'],['花生','nut','花生、花生酱'],['坚果','nut','核桃、杏仁、腰果'],['大豆','bean','豆腐、豆浆、酱油'],['小麦','wheat','面条、面包、面粉'],['芝麻','sprout','芝麻酱、香油']
];
P.categories=['荤菜','素菜','汤羹','主食','凉菜','早餐','小食','甜点','饮品'];
P.categorySamples=[
{id:9,name:'凉拌黄瓜',category:'凉菜',icon:'carrot',minutes:8,tags:['快手','清爽'],allergens:'芝麻',ingredients:[['黄瓜',250,'g'],['芝麻酱',15,'g']],steps:['黄瓜洗净拍碎，切成小段。','拌入芝麻酱与适量调味，现做现吃。']},
{id:10,name:'鸡蛋三明治',category:'早餐',icon:'sandwich',minutes:10,tags:['快手','孩子爱吃'],allergens:'蛋类、小麦、乳制品',ingredients:[['面包',100,'g'],['鸡蛋',2,'个'],['奶酪',20,'g']],steps:['鸡蛋充分煎熟，面包稍微烤热。','夹入鸡蛋和奶酪，切半装盘。']},
{id:11,name:'香烤土豆角',category:'小食',icon:'cooking-pot',minutes:25,tags:['空气炸锅','周末大餐'],allergens:'',ingredients:[['土豆',300,'g'],['橄榄油',10,'ml']],steps:['土豆切成小块，拌入油和少量调味。','烤至内部熟软，中途翻面。']},
{id:12,name:'酸奶水果杯',category:'甜点',icon:'cup-soda',minutes:5,tags:['快手','清爽','孩子爱吃'],allergens:'乳制品',ingredients:[['酸奶',200,'ml'],['苹果',100,'g']],steps:['苹果洗净切成小块。','与酸奶分层装杯，做好后及时享用。']},
{id:13,name:'暖暖豆浆',category:'饮品',icon:'milk',minutes:30,tags:['高蛋白','家常'],allergens:'大豆',ingredients:[['黄豆',60,'g'],['水',600,'ml']],steps:['黄豆洗净，按豆浆机说明加入水。','使用熟豆浆程序，完成后按口味调味。']}
];
P.tagDefaults=['家常','快手','清淡','下饭','一锅出','空气炸锅','孩子爱吃','周末大餐','少油','高蛋白'];
P.dishAllergens=d=>P.allergenOptions.map(([n])=>n).filter(n=>String(d.allergens||'').includes(n));
P.allTags=()=>[...new Set([...P.tagDefaults,...P.dishes.flatMap(d=>d.tags),...String(s.editor.tags||'').split('、')])].filter(t=>t&&!['待核对','家人想吃'].includes(t));
P.isBlocked=d=>P.dishAllergens(d).some(a=>s.allergies.includes(a)||a==='甲壳类');
const initial=P.initial;
P.initial=()=>({...initial(),catalogView:'all',categoryFilters:[],tagFilters:[],excludeAllergens:[],filterMore:false,tagSearch:'',newTag:'',expandedStock:[],consumptionExpanded:false,v2:true});
P.configureV2=()=>{
s.catalogView??='all';s.categoryFilters??=[];s.tagFilters??=[];s.excludeAllergens??=[];s.tagSearch??='';s.newTag??='';
P.categorySamples.filter(d=>!P.dishes.some(x=>x.id===d.id)).forEach(d=>P.dishes.push({image:null,servings:2,wishes:0,stock:false,verified:true,...JSON.parse(JSON.stringify(d))}));
P.dishes.forEach(d=>{d.verified=true;d.tags=d.tags.filter(t=>t!=='待核对');d.allergens=P.dishAllergens(d).join('、');});
s.editor.verified=true;
s.expandedStock=[];s.consumptionExpanded=false;
const review=P.pages.find(p=>p.id==='review');Object.assign(review,{title:'饮食偏好',description:'通过选择记录口味和要避开的过敏原。无需输入过敏原名称，也没有人工审核步骤。',modules:[['选择过敏原','modal:preferences'],['查看菜品标注','go:detail'],['按过敏原过滤','modal:filters']]});
const menu=P.pages.find(p=>p.id==='menu');menu.description='顶部只保留全部与想吃。分类、自定义标签和过敏原统一收进筛选面板，菜品列表保持清爽。';menu.modules=[['分类与自定义标签筛选','modal:filters'],['给菜谱添加标签','modal:recipe-tags'],['查看过敏原标注','go:detail'],['已归档菜谱','go:archive']];
const edit=P.pages.find(p=>p.id==='edit');edit.description='基础信息优先填写，材料和做法分组展开。分类、标签和过敏原均通过选择添加。';edit.modules=[['选择菜品分类','modal:recipe-category'],['选择或新增标签','modal:recipe-tags'],['勾选过敏原','modal:recipe-allergens'],['表单校验','action:validate-editor']];
const detail=P.pages.find(p=>p.id==='detail');detail.description='用食物照片、做法和少量标签表达这道菜。过敏原直接展示，不设置人工核对门槛。';
const home=P.pages.find(p=>p.id==='home');home.description='首页只围绕今晚吃什么。小桃和小豌豆轻轻晃动，点击小桃会得到回应；更多入口留在底部导航。';home.modules=[['和小桃打个招呼','action:pet-peach'],['今晚的菜单','modal:basket'],['没有安排时','state:empty'],['城市与天气','modal:city']];
const meal=P.pages.find(p=>p.id==='meal');meal.description='把注意力留给食物。人数、邀请和安排收进餐次菜单，选菜时用轻快反馈回应每一次加入。';
const recommend=P.pages.find(p=>p.id==='recommend');recommend.description='先表达想吃什么，再看三道推荐。次要条件与说明收进菜单，不占据第一屏。';
P.pages.find(p=>p.id==='profile').modules=[['口味与过敏原','modal:preferences'],['邀请家人','modal:invite'],['成员权限示例','modal:role'],['关于应用','modal:about']];
};
P.configureV2();
P.filteredDishes=()=>P.dishes.filter(d=>!s.archived.includes(d.id))
.filter(d=>s.catalogView!=='wish'||s.wishes.includes(d.id))
.filter(d=>!s.categoryFilters.length||s.categoryFilters.includes(d.category))
.filter(d=>s.tagFilters.every(t=>d.tags.includes(t)))
.filter(d=>!s.query||[d.name,...d.tags,...d.ingredients.map(i=>i[0])].join(' ').includes(s.query))
.filter(d=>(!s.filters.stock||d.stock)&&(!s.filters.fast||d.minutes<=15))
.filter(d=>!P.dishAllergens(d).some(a=>s.excludeAllergens.includes(a)));
P.activeFilterCount=()=>s.categoryFilters.length+s.tagFilters.length+s.excludeAllergens.length+Number(s.filters.stock)+Number(s.filters.fast);
P.allergenGrid=(selected,action)=>`<div class="allergen-grid">${P.allergenOptions.map(([name,icon,examples])=>`<button class="allergen-option ${selected.includes(name)?'selected':''}" data-action="${action}:${name}" aria-pressed="${selected.includes(name)}">${I(icon)}<span class="grow"><strong>${name}</strong><small>${examples}</small></span><span class="option-check">${selected.includes(name)?I('check'):''}</span></button>`).join('')}</div>`;
P.dishRow=(d,mode='choose')=>{
const selected=s.mine.includes(d.id),blocked=P.isBlocked(d);
let control='';
if(mode==='library')control=`<button class="love-button ${s.wishes.includes(d.id)?'on':''}" data-action="wish:${d.id}" aria-label="${s.wishes.includes(d.id)?'取消想吃':'想吃'}${E(d.name)}" aria-pressed="${s.wishes.includes(d.id)}">${I('heart')}</button>`;
else if(mode==='choose')control=`<button class="choose-area ${selected?'selected':''}" data-action="${blocked?'blocked:':'choose:'}${d.id}" aria-label="${selected?'取消选择':'选择'}${E(d.name)}" aria-pressed="${selected}"><span class="circle">${I(blocked?'minus':selected?'check':'plus')}</span></button>`;
else if(mode==='replace')control=IB('替换'+d.name,'replace:'+d.id,'refresh-cw');
else if(mode==='archive')control=B('恢复','restore:'+d.id,'small soft');
else if(mode==='repeat')control=`<button class="choose-area ${s.repeat.includes(d.id)?'selected':''}" data-action="repeat-toggle:${d.id}" aria-label="选择${d.name}"><span class="circle">${I(s.repeat.includes(d.id)?'check':'plus')}</span></button>`;
else control=IB('查看'+d.name,'detail:'+d.id,'chevron-right');
const labels=d.tags.filter(x=>x!=='家人想吃').slice(0,2);
return `<div class="dish-row ${selected&&mode==='choose'?'picked':''}"><button class="dish-copy row" data-action="detail:${d.id}">${P.thumb(d)}<span class="grow"><h3>${E(d.name)}</h3><p>${d.minutes} 分钟${labels.length?' · '+labels.map(E).join(' / '):''}</p>${blocked?`<span class="allergen-caption">${I('info')}含 ${P.dishAllergens(d).map(E).join('、')}</span>`:d.wishes>1?`<span class="wish-caption">${d.wishes} 位家人想吃</span>`:''}</span></button>${control}</div>`;
};
P.catalog=()=>`<div class="catalog-search"><div class="search grow">${I('search')}<input data-field="query" value="${E(s.query)}" placeholder="搜一道想吃的菜" aria-label="搜索菜谱">${s.query?IB('清除搜索','clear-search','x'):''}</div>${IB('筛选分类、标签和过敏原','modal:filters','sliders-horizontal','filter-trigger')}</div>
<div class="catalog-toolbar"><div class="quiet-tabs"><button class="${s.catalogView==='all'?'active':''}" data-action="catalog-view:all">全部</button><button class="${s.catalogView==='wish'?'active':''}" data-action="catalog-view:wish">${I('heart')}想吃</button></div><button class="filter-summary" data-action="modal:filters">${P.activeFilterCount()?P.activeFilterCount()+' 个筛选条件':P.filteredDishes().length+' 道家里的味道'}${I('chevron-down')}</button></div>
${P.activeFilterCount()?`<div class="applied-filters">${[...s.categoryFilters,...s.tagFilters,...s.excludeAllergens.map(x=>'不含'+x)].slice(0,3).map(t=>`<button class="applied-chip" data-action="remove-filter:${E(t)}">${E(t)}${I('x')}</button>`).join('')}${L('清空','clear-filters')}</div>`:''}
<div class="dish-list">${P.filteredDishes().map(d=>P.dishRow(d,s.route==='menu'?'library':'choose')).join('')||P.empty('没有找到合适的菜','换个标签，也许会有新发现。','clear-filters','清除筛选')}</div>`;
const oldSheet=P.getSheet;
P.getSheet=name=>{
if(name==='filters')return {title:'挑一点合口味的',body:`<div class="filter-section"><h3>菜品分类</h3><div class="selection-wrap">${P.categories.map(n=>`<button class="choice-chip ${s.categoryFilters.includes(n)?'active':''}" data-action="filter-category:${n}" aria-pressed="${s.categoryFilters.includes(n)}">${n}</button>`).join('')}</div></div>
<div class="filter-section"><div class="row between"><h3>按标签找菜</h3><span class="tiny">来自家人添加的标签</span></div><div class="search mt8">${I('search')}<input aria-label="搜索菜谱标签" data-field="tagSearch" value="${E(s.tagSearch)}" placeholder="搜标签，比如快手、空气炸锅"></div><div class="selection-wrap">${P.allTags().filter(t=>!s.tagSearch||t.includes(s.tagSearch)).map(t=>`<button class="choice-chip ${s.tagFilters.includes(t)?'active':''}" data-action="filter-tag:${E(t)}" aria-pressed="${s.tagFilters.includes(t)}">${E(t)}</button>`).join('')}</div></div>
<details class="fold"><summary>想避开的过敏原<span class="tiny">${s.excludeAllergens.length?s.excludeAllergens.length+' 项已选':'可多选'}</span>${I('chevron-down')}</summary>${P.allergenGrid(s.excludeAllergens,'filter-allergen')}</details>
<details class="fold"><summary>再挑细一点${I('chevron-down')}</summary>${P.toggle('15 分钟以内','filters.fast',s.filters.fast)}${P.toggle('家里食材就够了','filters.stock',s.filters.stock)}</details>`,footer:B('重置','clear-filters')+B('看看这 '+P.filteredDishes().length+' 道','close','primary')};
if(name==='recipe-category')return {title:'这道菜属于哪一类',body:`<div class="selection-wrap">${P.categories.map(n=>`<button class="choice-chip ${s.editor.category===n?'active':''}" data-action="recipe-category:${n}">${n}</button>`).join('')}</div>`,footer:B('选好了','close','primary')};
if(name==='recipe-tags'){
const selected=String(s.editor.tags||'').split('、');
return {title:'给这道菜几个小标签',body:`<p class="sub">标签可以自己添加，选菜时也能用它来筛选。</p><div class="selection-wrap">${P.allTags().map(t=>`<button class="choice-chip ${selected.includes(t)?'active':''}" data-action="recipe-tag:${E(t)}">${E(t)}</button>`).join('')}</div><label class="field"><span class="field-label">新建一个标签</span><div class="row"><input class="input grow" data-field="newTag" value="${E(s.newTag)}" placeholder="例如：小满最爱、周五夜宵" maxlength="16" aria-label="新标签名称">${B('添加','add-custom-tag','soft','plus')}</div></label><p class="tiny">添加后会自动选中，保存菜谱后可用于筛选。</p>`,footer:B('就用这些','close','primary')};
}
if(name==='recipe-allergens')return {title:'这道菜含有哪些过敏原',body:`<p class="sub mb">按实际食材或包装勾选，可多选。</p>${P.allergenGrid(P.dishAllergens(s.editor),'recipe-allergen')}<p class="tiny mt">选择结果会直接显示在菜谱上。</p>`,footer:B('保存选择','close','primary')};
if(name==='preferences')return {title:'记住你的口味',body:`${P.field('怎么称呼你','forms.nickname',s.forms.nickname??s.nickname,'text','maxlength="16"')}<div class="filter-section"><h3>平时喜欢</h3><div class="selection-wrap">${['清淡','少油','微辣','家常','高蛋白'].map(n=>`<button class="choice-chip ${s.preferences.includes(n)?'active':''}" data-action="preference:${n}">${n}</button>`).join('')}</div></div><details class="fold"><summary>不喜欢吃的<span class="tiny">${s.avoids.join('、')||'还没选'}</span>${I('chevron-down')}</summary><div class="selection-wrap">${['香菜','葱','姜','蒜','辣椒','茄子','苦瓜','芹菜'].map(n=>`<button class="choice-chip ${s.avoids.includes(n)?'active':''}" data-action="avoid:${n}">${n}</button>`).join('')}</div></details><div class="filter-section"><h3>需要避开的过敏原</h3><p class="tiny mt8">从下面选择，选菜时会提醒你。</p>${P.allergenGrid(s.allergies,'allergy')}</div><div class="form-error">${E(s.formError)}</div>`,footer:B('记住啦','save-preferences','primary')};
if(name==='meal-more')return {title:'今晚的小安排',body:`${P.nav('调整人数与日期','modal:meal-edit','calendar-days')}${P.nav('叫家人一起选','modal:invite','user-plus')}${P.nav('转盘帮我选','go:wheel','dices')}${P.nav('看看这餐搭配','modal:meal-review','sparkles')}${P.nav('取消这餐','modal:cancel-meal','calendar-x')}`};
if(name==='editor-more')return {title:'这份配方',body:`${P.nav('保存为草稿','save-draft','notebook-pen')}${P.nav('恢复上次草稿','modal:restore-draft','rotate-ccw')}${P.nav('从照片整理','go:capture','camera')}`};
const c=oldSheet(name);
if(name==='basket'||name==='final-menu')c.body=c.body.replace(/确认菜单时会再次核对饮食禁忌，确认菜单不扣库存。/g,'就按大家选的，准备今晚这一餐。');
if(name==='conditions')c.title='今晚想怎么吃';
if(name==='tokens')c.body=`<p class="sub">奶油白底色 · 浅杏桃 · 薄荷点缀</p><div class="token-row"><span class="token-swatch" style="background:#fff9f3"></span><span>轻盈的页面底色</span></div><div class="token-row"><span class="token-swatch" style="background:#f9ddc9"></span><span>软软的杏桃色</span></div><div class="token-row"><span class="token-swatch" style="background:#dfeccd"></span><span>小豌豆的薄荷绿</span></div><p class="sub mt">单页一项主要任务；分类与标签收进筛选。<br>角色呼吸 / 眨眼 / 页面过渡 / 选菜回应 / 完成小庆祝。<br>支持系统“减少动态效果”偏好。</p>`;
if(name==='about')c.body=`<div class="center">${P.mascot()}<h2>一日三餐，有人惦记</h2></div><p class="sub mt">小桃陪你挑菜，小豌豆帮你照顾冰箱。<br>把想吃的，变成一起吃的。</p><p class="tiny mt">杏桃日常 · 第 2 版设计原型<br>全部操作使用本地示例数据。</p>`;
return c;
};
})();
