(function data(){
'use strict';
const icons=(name,cls='')=>`<svg class="icon ${cls}" aria-hidden="true"><use href="#i-${name}"></use></svg>`;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const photos={greens:'assets/greens.jpg',bowl:'assets/bowl.jpg',soup:'assets/soup.jpg',salad:'assets/salad.jpg'};
const dishes=[
{id:0,name:'三文鱼时蔬拼盘',image:'greens',icon:'fish',minutes:25,category:'荤菜',tags:['少油','高蛋白'],wishes:3,verified:true,stock:false,servings:2,allergens:'鱼类',ingredients:[['三文鱼',200,'g'],['牛油果',1,'个'],['生菜',100,'g'],['橄榄油',10,'ml']],steps:['三文鱼擦干，加少量盐和黑胡椒腌制 5 分钟。','生菜洗净沥干，牛油果切片，摆入盘中。','平底锅倒入橄榄油，煎熟三文鱼，两面呈金黄。','将三文鱼与时蔬一起装盘，按口味加少量调味。']},
{id:1,name:'牛油果藜麦碗',image:'bowl',icon:'salad',minutes:15,category:'主食',tags:['清淡','家人想吃'],wishes:2,verified:true,stock:true,servings:2,allergens:'无已登记过敏原',ingredients:[['藜麦',100,'g'],['牛油果',1,'个'],['小番茄',100,'g'],['生菜',100,'g']],steps:['藜麦淘洗，按包装说明加水煮熟。','牛油果切片，小番茄对半切，生菜洗净。','所有食材装碗，加入适量喜欢的调味汁。']},
{id:2,name:'南瓜浓汤',image:'soup',icon:'soup',minutes:20,category:'汤羹',tags:['暖胃','快手'],wishes:2,verified:true,stock:false,servings:2,allergens:'乳制品',ingredients:[['南瓜',300,'g'],['牛奶',150,'ml'],['洋葱',50,'g']],steps:['南瓜去皮切块，洋葱切小粒。','少量油炒香洋葱，放入南瓜，加水煮软。','加入牛奶，搅打细腻后小火加热，按口味调味。']},
{id:3,name:'彩蔬沙拉',image:'salad',icon:'salad',minutes:10,category:'素菜',tags:['清爽','快手'],wishes:1,verified:true,stock:true,servings:2,allergens:'无已登记过敏原',ingredients:[['生菜',150,'g'],['小番茄',100,'g'],['玉米粒',80,'g']],steps:['生菜、小番茄洗净，沥干水分。','玉米粒煮熟，所有食材装盘。','加入少量橄榄油与柠檬汁，拌匀即可。']},
{id:4,name:'番茄炒蛋',image:null,icon:'egg',minutes:12,category:'荤菜',tags:['家常','快手'],wishes:3,verified:true,stock:true,servings:2,allergens:'蛋类',ingredients:[['番茄',300,'g'],['鸡蛋',3,'个']],steps:['番茄切块，鸡蛋打散。','锅中热油，先将鸡蛋炒熟盛出。','番茄炒软，倒入鸡蛋，加少量盐炒匀。']},
{id:5,name:'蒜蓉西兰花',image:null,icon:'broccoli',minutes:10,category:'素菜',tags:['清淡','快手'],wishes:1,verified:true,stock:true,servings:2,allergens:'无已登记过敏原',ingredients:[['西兰花',250,'g'],['大蒜',10,'g']],steps:['西兰花切小朵，洗净后焯熟。','炒香蒜末，加入西兰花翻炒调味。']},
{id:6,name:'香菇豆腐煲',image:null,icon:'cooking-pot',minutes:18,category:'素菜',tags:['家常','待核对'],wishes:0,verified:false,stock:true,servings:2,allergens:'大豆；复合调味料待核对',ingredients:[['豆腐',300,'g'],['香菇',100,'g']],steps:['豆腐切块，香菇洗净切片。','锅中炒香香菇，加入豆腐和调味料炖熟。']},
{id:7,name:'番茄牛肉面',image:null,icon:'utensils',minutes:30,category:'主食',tags:['家常','一碗满足'],wishes:2,verified:true,stock:false,servings:2,allergens:'小麦',ingredients:[['牛肉',150,'g'],['面条',200,'g'],['番茄',200,'g']],steps:['牛肉切片，番茄切块。','煮熟面条，炒软番茄，加水煮汤。','加入牛肉煮熟，盛入面条。']},
{id:8,name:'清炒虾仁',image:null,icon:'shrimp',minutes:12,category:'荤菜',tags:['含甲壳类'],wishes:1,verified:true,stock:false,blocked:true,servings:2,allergens:'甲壳类',ingredients:[['虾仁',200,'g']],steps:['虾仁洗净，充分炒熟。']}
];
const stocks=[
{id:0,name:'生菜',icon:'leaf',qty:300,unit:'g',place:'冷藏',status:'临期',date:'2026-11-13',batches:2},
{id:1,name:'番茄',icon:'apple',qty:600,unit:'g',place:'冷藏',status:'新鲜',date:'2026-11-17',batches:1},
{id:2,name:'鸡蛋',icon:'egg',qty:6,unit:'个',place:'冷藏',status:'新鲜',date:'2026-11-25',batches:1},
{id:3,name:'藜麦',icon:'wheat',qty:500,unit:'g',place:'常温',status:'新鲜',date:'2027-02-12',batches:1},
{id:4,name:'牛油果',icon:'salad',qty:2,unit:'个',place:'常温',status:'临期',date:'2026-11-14',batches:1},
{id:5,name:'酸奶',icon:'milk',qty:0,unit:'ml',place:'冷藏',status:'过期',date:'2026-11-10',batches:1},
{id:6,name:'香菇',icon:'sprout',qty:200,unit:'g',place:'冷藏',status:'日期未知',date:'',batches:1},
{id:7,name:'鸡胸肉',icon:'drumstick',qty:400,unit:'g',place:'冷冻',status:'新鲜',date:'2026-12-10',batches:1}
];
const pages=[
['home','今天','日常','从今天这餐开始，紧凑呈现选菜进度、家人动态和临期提醒。',[['城市与天气','modal:city'],['切换与新建餐次','modal:target'],['没有安排时','state:empty'],['小程序菜单','modal:app-menu']]],
['menu','家中菜谱','日常','61px 小图与紧凑菜品行；想吃与选入本餐分别表达。',[['组合筛选','modal:filters'],['本餐菜单篮','modal:basket'],['菜谱归档','go:archive'],['菜谱为空','state:empty']]],
['inventory','家里的食材','日常','按食材汇总，展开查看每个批次。临期、过期和日期未知都有明确标识。',[['新增与识别入库','go:capture-stock'],['盘点批次','modal:stock-edit'],['库存变动','modal:ledger'],['库存冲突','state:conflict']]],
['profile','我的','日常','口味、餐桌与历史集中在轻量列表里，保持日常使用的亲近感。',[['饮食偏好','modal:preferences'],['邀请家人','modal:invite'],['成员权限示例','modal:role'],['关于应用','modal:about']]],
['meal','一起选菜','安排一餐','家人独立选择，菜单篮显示去重后的菜数；主操作始终靠近底部。',[['餐次安排','modal:meal-edit'],['家人的选择','modal:basket'],['整理最终菜单','modal:final-menu'],['取消餐次','modal:cancel-meal']]],
['recommend','帮我搭配','安排一餐','文字输入与规则推荐共用结果区。支持换一批、单道替换和整餐采用。',[['人数与时间条件','modal:conditions'],['搭配点评','modal:meal-review'],['AI 不可用时','state:ai-error'],['额度用完时','state:quota']]],
['wheel','吃什么转盘','安排一餐','将更鲜明的趣味和转动动画集中在转盘；抽选结果需要主动加入。',[['候选菜来源','modal:wheel-options'],['减少动态效果','action:reduce-motion'],['抽选记录','modal:draw-history'],['候选为空','state:empty']]],
['confirmed','菜单已定','安排一餐','确认后展示最终配方，进入采购、做饭或收尾。库存留到完成时核对。',[['查看搭配点评','modal:meal-review'],['重新调整菜单','modal:reopen'],['制作中的餐次','go:cooking'],['取消餐次','modal:cancel-meal']]],
['shopping','采购清单','做饭与记录','逐项勾选实际已购、填写实购数量和存放位置，再统一入库。',[['统一存放设置','modal:shopping-settings'],['查看已有食材','modal:have-stock'],['单项采购详情','modal:shopping-item'],['入库失败重试','state:error']]],
['cooking','做饭模式','做饭与记录','紧凑菜品切换与清晰步骤，逐步勾选，并按就餐人数换算食材。',[['做饭小助手','modal:cooking-help'],['食材用量','modal:ingredients'],['步骤进度','action:next-step'],['返回本餐菜单','go:confirmed']]],
['complete','核对消耗','做饭与记录','实际消耗可以修改；反馈默认不选，也支持只记录用餐。',[['库存不足示例','state:insufficient'],['菜单变更示例','state:conflict'],['普通成员视角','modal:role'],['用餐完成状态','go:completed']]],
['completed','完成这一餐','做饭与记录','完成时出现食材小伙伴和柔和动效，记录本餐菜单、消耗与主动反馈。',[['再吃这一餐','go:repeat'],['本餐点评','modal:meal-review'],['查看历史','go:history'],['回到今天','go:home']]],
['history','用餐回忆','做饭与记录','按日期组织历史，保留当时的配方与用量，支持再安排。',[['历史配方快照','action:history-detail'],['再安排一餐','go:repeat'],['取消餐次记录','modal:cancelled-history'],['没有用餐记录','state:empty']]],
['repeat','再吃这一餐','做饭与记录','选择今天的就餐人、份数与保留菜品，作为新的餐次重新安排。',[['选择就餐成员','modal:meal-edit'],['核对今日禁忌','go:review'],['去菜谱补充','go:menu']]],
['detail','菜品详情','菜谱与录入','食物照片作为内容焦点，收藏、份数、配料、步骤与加入本餐分层呈现。',[['编辑与归档','modal:dish-more'],['分享菜谱','modal:share'],['历史快照模式','action:history-detail'],['临时配方收藏','action:candidate-detail']]],
['capture','添加菜谱','菜谱与录入','支持菜名、做法文字、照片或截图，先整理初稿，再人工核对。',[['照片选择示例','modal:photo'],['识别完成示例','action:recipe-result'],['手动录入菜谱','go:edit'],['识别失败','state:ai-error']]],
['edit','编辑菜谱','菜谱与录入','名称、份数、照片、食材、做法、分类与过敏原按填写顺序排布。',[['表单校验','action:validate-editor'],['添加食材行','action:add-ingredient'],['草稿恢复','modal:restore-draft'],['并发修改冲突','state:conflict']]],
['capture-stock','整理食材','菜谱与录入','照片和购物文字生成多行草稿；实际数量、单位、位置逐项确认。',[['照片与文字识别','action:stock-result'],['手动入库','go:stock-draft'],['识别次数用完','state:quota'],['草稿保留','modal:restore-draft']]],
['stock-draft','核对入库草稿','菜谱与录入','数量和日期可以逐项补齐，统一设置只作为便捷填写，不代替实际确认。',[['统一位置与日期','modal:stock-settings'],['添加一项食材','action:add-stock-row'],['数量校验示例','action:validate-stock'],['入库冲突','state:conflict']]],
['archive','已归档菜谱','菜谱与录入','归档菜品可恢复；历史记录继续保留原配方。',[['恢复菜谱示例','action:restore-dish'],['返回家中菜谱','go:menu'],['归档为空','state:empty']]],
['settings','餐桌与家人','家庭与设置','共享餐桌、成员、邀请、点评设置和记录整理集中管理。',[['邀请码与分享','modal:invite'],['创建另一张餐桌','modal:create-space'],['使用邀请码加入','modal:join-space'],['成员权限管理','modal:member'],['转让创建者','modal:transfer'],['退出餐桌','modal:leave-space']]],
['review','需要核对的事','家庭与设置','区分饮食资料和配方问题，逐项提供可执行的处理入口。',[['补充自己的偏好','modal:preferences'],['核对菜品','action:review-dish'],['全部核对完成','state:empty'],['普通成员权限','modal:role']]],
['components','按钮与组件','设计系统','主次按钮、图标、标签、表单与弹层的完整示例，可直接体验状态。',[['按钮默认与加载','action:component-loading'],['底部弹层','modal:component-sheet'],['二次确认弹窗','modal:component-confirm'],['轻提示','action:component-toast'],['设计规格','modal:tokens']]],
['states','空态与反馈','设计系统','空、加载、失败、权限、冲突和完成反馈使用同一套组件与语言。',[['空页面','state:empty'],['骨架加载','state:loading'],['失败与重试','state:error'],['版本冲突','state:conflict'],['权限不足','state:permission'],['识别额度用完','state:quota']]]
].map((p,i)=>({id:p[0],title:p[1],group:p[2],description:p[3],modules:p[4],number:String(i+1).padStart(2,'0')}));
const initial=()=>({
route:'home',modal:null,scenario:'normal',dish:0,historyMode:false,candidateMode:false,navHistory:[],
mine:[0,1],family:[1,2],final:[0,1,2],wishes:[0,4],archived:[7],mealStatus:'collecting',mealName:'晚餐',mealDate:'2026-11-12',servings:3,detailServings:2,
people:['小满','阿予','妈妈'],selectedPeople:['小满','阿予','妈妈'],role:'owner',admin:'阿予',table:'小满的家',tables:['小满的家','周末小厨房'],city:'杭州',
category:'全部',query:'',filters:{wish:false,stock:false,fast:false,verified:false},stockStatus:'全部',stockPlace:'全部',stockQuery:'',expandedStock:[0],editingStock:0,
plan:[0,1,2],planVersion:0,ruleMode:false,planText:'想吃清淡一点，尽量用上家里的生菜',busy:false,loadingKind:'',requestToken:0,
captureText:'',capturePhoto:false,captureResult:false,stockText:'生菜 300g、番茄 500g、鸡蛋 6 个，放冷藏。',stockPhoto:false,
stockRows:[{name:'生菜',qty:300,unit:'g',place:'冷藏',date:'2026-11-15'},{name:'番茄',qty:500,unit:'g',place:'冷藏',date:'2026-11-17'},{name:'鸡蛋',qty:6,unit:'个',place:'冷藏',date:'2026-11-25'}],
shopping:[{name:'三文鱼',qty:300,unit:'g',checked:false,place:'冷藏',date:'2026-11-14'},{name:'南瓜',qty:450,unit:'g',checked:false,place:'冷藏',date:'2026-11-18'},{name:'牛奶',qty:225,unit:'ml',checked:false,place:'冷藏',date:'2026-11-19'}],
purchased:false,cookingDish:0,steps:{},feedback:'',skipStock:false,consumptionExpanded:true,consumption:[{name:'三文鱼',qty:300,unit:'g'},{name:'藜麦',qty:150,unit:'g'},{name:'南瓜',qty:450,unit:'g'},{name:'牛奶',qty:225,unit:'ml'},{name:'生菜',qty:300,unit:'g'}],
repeat:[0,1,2],wheelSource:'全部菜品',weighted:false,reduceMotion:false,wheelRotation:0,wheelResult:null,wheelPool:[0,1,2,3,4,5],draws:[],
preferences:['清淡','少油'],avoids:['香菜'],allergies:['甲壳类'],nickname:'小满',reviewed:false,autoReview:true,
editor:{name:'番茄炒蛋',servings:2,minutes:12,category:'荤菜',tags:'家常、快手',allergens:'蛋类',verified:false,photo:false,ingredients:[{name:'番茄',qty:300,unit:'g'},{name:'鸡蛋',qty:3,unit:'个'}],steps:['番茄切块，鸡蛋打散。','锅中热油，先将鸡蛋炒熟盛出。','番茄炒软，倒入鸡蛋，加盐炒匀。']},
forms:{},formError:'',basketTab:'all',inviteActive:true,reviewExpanded:false,componentToggle:true,componentCheck:false,
stockChanges:[['生菜','入库 +300 g','今天 10:32'],['鸡蛋','入库 +6 个','昨天 16:08'],['番茄','用餐消耗 −200 g','昨天 19:20']],
cancelledRemoved:false,archivedRemoved:false
});
const state=initial();
const P=window.P={icons,esc,photos,dishes,stocks,pages,state,initial,views:{},sheets:{},callbacks:{},reviewNotes:{},timer:null};
try{P.reviewNotes=JSON.parse(localStorage.getItem('meiwei-design-notes-v1')||'{}')}catch{}
P.$=sel=>document.querySelector(sel);
P.icon=icons;
P.btn=(label,action,style='',icon='',attrs='')=>`<button class="btn ${style}" data-action="${esc(action)}" ${attrs}>${icon?icons(icon):''}${label}</button>`;
P.link=(label,action,icon='',cls='')=>`<button class="link ${cls}" data-action="${esc(action)}">${icon?icons(icon):''}${label}</button>`;
P.ib=(label,action,icon,cls='')=>`<button class="icon-btn ${cls}" data-action="${esc(action)}" aria-label="${esc(label)}">${icons(icon)}</button>`;
P.tag=(label,cls='',icon='')=>`<span class="tag ${cls}">${icon?icons(icon):''}${label}</span>`;
P.nav=(label,action,icon,desc='',right='')=>`<button class="list-nav" data-action="${esc(action)}">${icons(icon)}<span class="label">${label}${desc?`<small class="sub">${desc}</small>`:''}</span><span class="trailing">${right}${icons('chevron-right')}</span></button>`;
P.title=(title,desc='',right='')=>`<div class="row between mb"><div><h1>${title}</h1>${desc?`<p class="sub mt8">${desc}</p>`:''}</div>${right}</div>`;
P.section=(title,right='')=>`<div class="section-head"><h2>${title}</h2>${right}</div>`;
P.field=(label,key,value='',type='text',attrs='')=>`<label class="field"><span class="field-label">${label}</span><input class="input" type="${type}" data-field="${esc(key)}" value="${esc(value)}" ${attrs}></label>`;
P.area=(label,key,value='',placeholder='')=>`<label class="field"><span class="field-label">${label}</span><textarea class="input" data-field="${esc(key)}" placeholder="${esc(placeholder)}">${esc(value)}</textarea></label>`;
P.select=(label,key,value,options)=>`<label class="field"><span class="field-label">${label}</span><select class="input" data-field="${esc(key)}">${options.map(o=>`<option value="${esc(o)}" ${o===value?'selected':''}>${esc(o)}</option>`).join('')}</select></label>`;
P.toggle=(label,key,checked,help='')=>`<label class="switch-line"><span>${label}${help?`<small>${help}</small>`:''}</span><input type="checkbox" class="switch" data-field="${key}" ${checked?'checked':''} aria-label="${label}"></label>`;
P.check=(label,key,checked)=>`<label class="checkline"><input type="checkbox" data-field="${key}" ${checked?'checked':''}><span>${label}</span></label>`;
P.notice=(text,kind='warm',action='',label='')=>`<div class="notice ${kind}">${icons(kind==='mint'?'circle-check':'info')}<div class="grow">${text}${action?`<div>${P.link(label,action)}</div>`:''}</div></div>`;
P.avatars=()=>`<div class="avatar-group">${state.selectedPeople.map(n=>`<span class="avatar">${esc(n.slice(0,1))}</span>`).join('')}</div>`;
P.mascot=(kind='')=>`<div class="mascot ${kind}" role="img" aria-label="微笑的食材小伙伴"><span class="mascot-body"></span><span class="mascot-leaf"></span><span class="mascot-foot"></span></div>`;
P.thumb=(d,cls='')=>d.image?`<img class="dish-thumb ${cls}" src="${photos[d.image]}" alt="${esc(d.name)}" loading="lazy">`:`<span class="dish-thumb dish-placeholder ${cls}">${icons(d.icon)}</span>`;
P.target=()=>`<button class="target mb" data-action="modal:target">${icons('calendar-days')}<span class="grow"><h3>${state.mealDate==='2026-11-12'?'今天':esc(state.mealDate)} · ${esc(state.mealName)}</h3><span class="sub">${state.servings} 人份 · ${esc(state.selectedPeople.join('、'))}</span></span>${icons('chevron-down')}</button>`;
P.allSelected=()=>[...new Set([...state.mine,...state.family])];
P.stepper=(key,value,min=1,max=20)=>`<div class="stepper"><button data-action="stepper:${key}:-1" aria-label="减少" ${value<=min?'disabled':''}>${icons('minus')}</button><span>${value}</span><button data-action="stepper:${key}:1" aria-label="增加" ${value>=max?'disabled':''}>${icons('plus')}</button></div>`;
P.dishRow=(d,mode='choose')=>{
const selected=state.mine.includes(d.id);
const control=mode==='choose'?`<button class="choose-area ${selected?'selected':''}" data-action="${d.blocked?'blocked:'+d.id:!d.verified?'verify:'+d.id:'choose:'+d.id}" aria-label="${selected?'取消选择':'选择'}${esc(d.name)}" aria-pressed="${selected}"><span class="circle">${icons(d.blocked?'shield-alert':!d.verified?'circle-help':selected?'check':'plus')}</span></button>`:mode==='replace'?P.ib('替换'+d.name,'replace:'+d.id,'refresh-cw','soft'):mode==='repeat'?`<button class="choose-area ${state.repeat.includes(d.id)?'selected':''}" data-action="repeat-toggle:${d.id}" aria-label="选择${d.name}"><span class="circle">${icons(state.repeat.includes(d.id)?'check':'plus')}</span></button>`:mode==='archive'?P.btn('恢复','restore:'+d.id,'small soft'):P.ib('查看'+d.name,'detail:'+d.id,'chevron-right');
return `<div class="dish-row"><button class="dish-copy row" data-action="detail:${d.id}">${P.thumb(d)}<span class="grow"><h3>${esc(d.name)}</h3><p>${d.minutes} 分钟 · ${d.servings} 人份</p><span class="dish-tags">${d.blocked?P.tag('与阿予的禁忌冲突','red'):!d.verified?P.tag('配方待核对','warm'):d.tags.slice(0,2).map(t=>P.tag(t,t==='家人想吃'?'peach':'')).join('')}</span></span></button>${control}</div>`;
};
P.empty=(title='这里还没有内容',desc='从一份小小的计划开始。',action='go:home',label='回到今天')=>`<div class="empty">${P.mascot('mint')}<h2>${title}</h2><p>${desc}</p>${P.btn(label,action,'soft')}</div>`;
P.toast=message=>{const t=P.$('#toast');t.textContent=message;t.classList.add('visible');clearTimeout(P.toastTimer);P.toastTimer=setTimeout(()=>t.classList.remove('visible'),2300)};
P.loadEditor=id=>{const d=dishes.find(d=>d.id===id);if(!d)return;state.editor={name:d.name,servings:d.servings,minutes:d.minutes,category:d.category,tags:d.tags.join('、'),allergens:d.allergens,verified:d.verified,photo:d.image,ingredients:d.ingredients.map(([name,qty,unit])=>({name,qty,unit})),steps:[...d.steps]};state.editingDish=id;};
P.go=(route,{preserve=false}={})=>{if(!pages.some(p=>p.id===route))return;state.navHistory.push(state.route);state.route=route;state.modal=null;state.scenario='normal';state.formError='';state.busy=false;state.requestToken++;if(!preserve){state.historyMode=false;state.candidateMode=false;}if(location.hash.slice(1)!==route)history.replaceState(null,'','#'+route);document.body.classList.remove('directory-open');P.render();P.$('#app-scroll').scrollTop=0;};
P.open=modal=>{state.modal=modal;state.formError='';P.renderModal();};
P.close=()=>{state.modal=null;state.formError='';P.renderModal();};
P.footer=(content,cls='')=>`<div class="sticky-actions ${cls}">${content}</div>`;
P.basketFooter=()=>`<div class="basket-dock"><button class="basket-count" data-action="modal:basket" aria-label="打开本餐菜单">${icons('shopping-basket')}<i>${P.allSelected().length}</i></button><button class="grow" style="text-align:left" data-action="modal:basket"><h3>${esc(state.mealName)} · 已选 ${P.allSelected().length} 道菜</h3><p>我选了 ${state.mine.length} 道 · 家人的选择一起收好</p></button>${P.btn('看菜单','modal:basket')}</div>`;
})();
