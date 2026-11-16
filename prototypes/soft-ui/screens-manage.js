(function management(){
const P=window.P,{state:s,icons:I,esc:E,btn:B,link:L,ib:IB,tag:T,section:H,nav:N,notice:NT,title:Title}=P,V=P.views;
V.detail=()=>{
const d=P.dishes.find(d=>d.id===s.dish)||P.dishes[0],ratio=s.detailServings/d.servings;
return `${d.image?`<img class="recipe-hero" src="${P.photos[d.image]}" alt="${E(d.name)}">`:`<div class="card peach center mb" style="padding:26px">${I(d.icon)}</div>`}
<div class="row between"><h1 class="recipe-title">${E(d.name)}</h1>${s.historyMode?'':IB('菜谱更多操作','modal:dish-more','ellipsis')}</div><div class="recipe-meta"><span>${I('clock')}${d.minutes} 分钟</span><span>${I('users')}标准 ${d.servings} 人份</span><span>${I('utensils')}${E(d.category)}</span></div>
<div class="row between mb"><button class="wish-line ${s.wishes.includes(d.id)?'on':''}" data-action="wish:${d.id}">${I('heart')}${s.wishes.includes(d.id)?'已想吃':'想吃'} · ${d.wishes+(s.wishes.includes(d.id)?1:0)} 人</button>${L('分享','modal:share','share-2')}</div>
${s.historyMode?NT('这是本餐保存的历史配方，保留当时的食材与做法。','mint'):s.candidateMode?NT('这道新菜暂存在本餐，收藏后才加入家中菜谱。','peach','collect-dish','收藏到家中菜谱'):NT(`${d.verified?'已人工核对':'配方待核对'} · 过敏原：${E(d.allergens)}`,d.verified?'mint':'warm',d.verified?'':'edit-current',d.verified?'':'核对配方')}
${H('食材与用量',P.stepper('detailServings',s.detailServings))}<p class="tiny">已按 ${s.detailServings} 人份换算</p>
${d.ingredients.map(([name,qty,unit])=>`<div class="compact-row between"><span style="font-size:12px">${E(name)}</span><span class="sub">${Math.round(qty*ratio*100)/100} ${unit}</span></div>`).join('')}
${H('跟着做，一步一步')}${d.steps.map((text,n)=>`<div class="step"><span class="step-no">${String(n+1).padStart(2,'0')}</span><p>${E(text)}</p></div>`).join('')}
<div class="row wrap mt">${d.tags.map(t=>T(E(t),'peach')).join('')}</div>`;
};
V.capture=()=>`${Title('记下一道喜欢的菜','写下菜名、粘贴做法，或者选一张照片。')}
<div class="card peach"><div class="row">${I('notebook-pen')}<h3>灵感，随手收好</h3></div>${P.area('菜名或做法','captureText',s.captureText,'例如：番茄炒蛋，想做成家里喜欢的口味…')}</div>
${s.capturePhoto?`<div class="preview-photo"><img src="${P.photos.bowl}" alt="已选择的菜谱示例照片">${IB('移除照片','remove-photo','x')}</div><div class="row between">${L('换张照片','modal:photo','image')}<span class="tiny">1 张照片</span></div>`:`<button class="upload-area mt" data-action="modal:photo">${I('camera')}<span>拍照或选择图片</span><span class="tiny">成品照片、菜谱截图都可以</span></button>`}
<p class="tiny mt8">今天还可以整理 8 次</p><div class="mt8">${B(s.busy?'正在整理初稿…':s.captureResult?'按最新内容重新整理':'让 AI 整理初稿','recognize-recipe','primary block','sparkles',s.busy||(!s.captureText.trim()&&!s.capturePhoto)?'disabled':'')}</div>
${s.busy?L('取消这次整理','cancel-loading'):''}${s.captureResult?`<div class="card mint mt"><div class="row between"><h3>初稿整理好了</h3>${T('待核对','warm')}</div><h2 class="mt8">番茄炒蛋</h2><p class="sub mt8">番茄 300 g · 鸡蛋 3 个 · 约 12 分钟</p><p class="tiny mt8">请核对用量、做法、调味与过敏原。</p>${B('核对并编辑菜谱','recipe-edit-result','soft block mt8','pencil')}${L('丢弃这份初稿','discard-recipe-result','trash-2')}</div>`:''}
<div class="center mt">${L('手动写菜谱','new-dish','pencil')}</div>`;
V['capture-stock']=()=>`${Title('整理家里的食材','拍食材或包装，写下刚刚买了什么。')}
${P.area('买了什么','stockText',s.stockText,'例如：鸡蛋 6 个，番茄 500 克，放冷藏…')}
${s.stockPhoto?`<div class="preview-photo"><img src="${P.photos.salad}" alt="食材示例照片">${IB('移除食材照片','remove-stock-photo','x')}</div>`:`<button class="upload-area" data-action="modal:photo">${I('scan-line')}<span>拍食材、包装或购物清单</span><span class="tiny">识别完成后，再确认数量和存放位置</span></button>`}
<div class="mt">${B(s.busy?'正在整理…':'帮我整理食材','recognize-stock','primary block','sparkles',s.busy||(!s.stockText.trim()&&!s.stockPhoto)?'disabled':'')}</div>${s.busy?L('取消这次整理','cancel-loading'):''}
<p class="tiny mt8">今天还可以整理 8 次</p><div class="center mt">${L('手动添加食材','manual-stock','pencil')}</div>
${H('先核对，再入库')}<div class="card"><div class="row">${I('list-checks')}<div class="grow"><h3>名称、数量和日期，由你确认</h3><p class="sub mt8">照片无法确定的用量会留空，补齐后一起保存。</p></div></div></div>`;
V['stock-draft']=()=>`${Title('新鲜的，收进冰箱','逐项确认实际买到的数量。',IB('统一填写','modal:stock-settings','sliders-horizontal','soft'))}
<div class="row between mb">${T(s.stockRows.length+' 项食材','mint')}${L('统一位置与日期','modal:stock-settings')}</div>
${s.stockRows.map((r,n)=>`<div class="card mb"><div class="row"><span class="stock-icon">${I('sprout')}</span><input class="input grow" data-field="stockRows.${n}.name" value="${E(r.name)}" placeholder="食材名称" aria-label="第${n+1}项食材名称">${IB('移除第'+(n+1)+'项食材','remove-stock-row:'+n,'x')}</div><div class="form-grid">${P.field('实际数量','stockRows.'+n+'.qty',r.qty,'number','min="0.01"')}${P.select('单位','stockRows.'+n+'.unit',r.unit,['g','kg','ml','l','个','份'])}${P.select('存放位置','stockRows.'+n+'.place',r.place,['冷藏','冷冻','常温'])}${P.field('保质日期 <small>可留空</small>','stockRows.'+n+'.date',r.date,'date')}</div></div>`).join('')}
${B('再添一项','add-stock-row','block','plus')}<div class="form-error" role="alert">${E(s.formError)}</div><div class="mt">${NT('日期不确定时可以先留空，之后从食材列表补充。','mint')}</div>`;
V.edit=()=>`${Title(s.editingDish!==undefined?'编辑家里的配方':'写下一道拿手菜','让家里的味道，有一份自己的记录。')}
${P.field('菜品名称','editor.name',s.editor.name,'text','maxlength="40" placeholder="例如：番茄炒蛋"')}
<div class="form-grid">${P.field('标准份数 / 人','editor.servings',s.editor.servings,'number','min="1" max="20"')}${P.field('预计时间 / 分钟','editor.minutes',s.editor.minutes,'number','min="1" max="300"')}</div>
<div class="field"><span class="field-label">菜品照片 <small>选填</small></span>${s.editor.photo?`<img class="editor-photo" src="${P.photos[s.editor.photo]||P.photos.bowl}" alt="菜品照片">${L('更换照片','modal:photo','camera')}${L('移除照片','editor-remove-photo','x')}`:B('添加一张照片','modal:photo','block','camera')}</div>
${H('食材与用量',L('添加','add-ingredient','plus'))}
${s.editor.ingredients.map((r,n)=>`<div class="ingredient-input"><input class="input" data-field="editor.ingredients.${n}.name" value="${E(r.name)}" placeholder="食材" aria-label="第${n+1}项食材名称"><input class="input" type="number" min="0.01" data-field="editor.ingredients.${n}.qty" value="${E(r.qty)}" aria-label="第${n+1}项数量"><select class="input" data-field="editor.ingredients.${n}.unit" aria-label="第${n+1}项单位">${['g','ml','个','份'].map(u=>`<option ${r.unit===u?'selected':''}>${u}</option>`).join('')}</select>${IB('删除第'+(n+1)+'项食材','remove-ingredient:'+n,'trash-2')}</div>`).join('')}
${H('做法',L('添加一步','add-editor-step','plus'))}
${s.editor.steps.map((x,n)=>`<div class="row start mt8"><span class="step-no">${n+1}</span><textarea class="input grow" data-field="editor.steps.${n}" aria-label="第${n+1}步做法" style="min-height:64px">${E(x)}</textarea>${IB('删除第'+(n+1)+'步','remove-editor-step:'+n,'x')}</div>`).join('')}
<div class="form-grid">${P.select('分类','editor.category',s.editor.category,['荤菜','素菜','汤羹','主食'])}${P.field('标签','editor.tags',s.editor.tags)}</div>
${P.field('明确含有的过敏原','editor.allergens',s.editor.allergens)}<p class="tiny">请同时核对复合调味料中的成分。</p>${P.check('我已核对食材、调味与过敏原','editor.verified',s.editor.verified)}
<div class="form-error" role="alert">${E(s.formError)}</div>`;
V.archive=()=>`${Title('已归档菜谱','先收起来，喜欢时随时恢复。')}
${s.archived.length?s.archived.map(id=>P.dishes.find(d=>d.id===id)).filter(Boolean).map(d=>P.dishRow(d,'archive')).join(''):P.empty('暂时没有归档的菜谱','家里的拿手菜，都好好收在菜谱里。','go:menu','回到家中菜谱')}
<div class="mt">${NT('归档保留配方和用餐记录，恢复后可以重新选择。','mint')}</div>`;
V.settings=()=>`${Title('我们的餐桌','把一家人的口味，都放在心上。',IB('编辑餐桌名称','modal:rename-space','pencil'))}
<div class="card peach"><div class="row between"><div><h2>${E(s.table)}</h2><p class="sub mt8">${s.people.length} 位家人 · ${s.role==='owner'?'我是创建者':s.role==='admin'?'我是管理员':'我是普通成员'}</p></div><span class="quick-icon">${I('users')}</span></div></div>
${H('一起吃饭的人',s.role!=='member'?L('邀请家人','modal:invite','user-plus'):'')}
<div class="card">${s.people.map((n,i)=>`<div class="member-row"><span class="avatar">${E(n.slice(0,1))}</span><span class="grow"><h3>${E(n)}${i===0?'（我）':''}</h3><span class="tiny">${i===0?(s.role==='owner'?'创建者':s.role==='admin'?'管理员':'成员'):s.admin===n?'管理员':'成员'} · ${['清淡、少油','不吃甲壳类','喜欢家常菜'][i]||'口味待填写'}</span></span>${i===0?L('偏好','modal:preferences'):s.role==='owner'?L('管理','member:'+n):''}</div>`).join('')}</div>
${H('这一餐的点评')}<div class="card">${P.toggle('确认菜单后自动点评','autoReview',s.autoReview,'结合本餐菜品、口味、库存与近期记录。')}<p class="tiny">${s.role==='member'?'由管理员调整这项设置。':'也可以在搭配页主动查看。'}</p></div>
${H('我的餐桌')}<div class="card flush">${s.tables.map(n=>N(E(n),'switch-space:'+n,'house','',n===s.table?T('当前','mint'):'')).join('')}${N('创建另一张餐桌','modal:create-space','plus')}${N('使用邀请码加入','modal:join-space','user-plus')}</div>
${H('管理与记录')}<div class="card flush">${s.role!=='member'?N('整理较旧的记录','modal:compact','archive','保留菜谱与用餐历史')+N('清理一年前的用餐记录','modal:prune','history','示例：3 条较早的记录'):''}${N('关于美味予你','modal:about','info')}${s.role!=='owner'?N('退出这张餐桌','modal:leave-space','log-out'):N('转让餐桌创建者','modal:transfer','arrow-right-left')}</div>`;
V.review=()=>s.reviewed?P.empty('需要核对的事，都处理好了','后续添加新配方或饮食限制时，会继续帮你留意。','go:home','回到今天'):`${Title('需要确认的小事','把信息核对好，选菜时就更安心。')}
${H('我的饮食资料',T('1 项','warm'))}<div class="card"><div class="row between"><h3>${E(s.nickname)}（我）</h3>${L('去补充','modal:preferences','arrow-right')}</div><p class="sub mt8">“海鲜类”范围不够明确</p><p class="tiny mt8">请在“不吃的食材”和“过敏原”中分别填写明确名称。</p></div>
${H('菜品配方',T('1 道','warm'))}<div class="card">${P.dishRow(P.dishes.find(d=>d.id===6),'view')}<p class="sub">复合调味料中的过敏原还需要核对。</p>${B('编辑配方并核对','review-dish','soft block mt8','pencil')}</div>
<div class="mt">${NT('待核对配方暂时不能选入这餐。其他家人的资料，需要由本人补充。','peach')}</div>`;
V.components=()=>`${Title('小组件，也认真对待','点一点，看看每一种状态。')}
<div class="component-section"><h3>01 / 按钮层级</h3><div class="component-grid">${B('主要操作','component-toast','primary','check')}${B('次要操作','component-toast','soft','plus')}${B('普通操作','component-toast','','pencil')}${B('危险操作','modal:component-confirm','danger','trash-2')}</div><div class="row wrap mt8">${B('紧凑按钮','component-toast','small soft')}${L('文字操作','component-toast','arrow-right')}${IB('图标按钮','component-toast','heart','soft')}${IB('已选图标','component-toast','check','circle-btn selected')}</div></div>
<div class="component-section"><h3>02 / 按钮状态</h3><div class="component-grid">${B('正常','component-toast','primary')}${B('悬停示意','component-toast','soft', '', 'style="background:#f1cfb9"')}${B('聚焦示意','component-toast','', '', 'style="outline:2px solid #c68365;outline-offset:2px"')}${B('不可用','none','', '', 'disabled')}${B(s.componentLoading?'<span class="spinner"></span> 保存中':'点击看加载','component-loading','primary', '',s.componentLoading?'disabled':'')}${B('点击看成功反馈','component-success','mint','circle-check')}</div></div>
<div class="component-section"><h3>03 / 分类与状态标签</h3><div class="row wrap">${T('一起选菜','peach')}${T('新鲜','mint')}${T('临期','warm')}${T('需要核对','red')}${T('20 分钟')}</div><div class="chips">${['全部','荤菜','素菜'].map(t=>`<button class="chip outlined ${s.forms.demoChip===t?'active':''}" data-action="demo-chip:${t}">${t}</button>`).join('')}</div></div>
<div class="component-section"><h3>04 / 输入与选择</h3>${P.field('菜品名称','forms.demoName',s.forms.demoName||'','text','placeholder="输入后会保留"')}${P.select('分类','forms.demoCategory',s.forms.demoCategory||'素菜',['荤菜','素菜','汤羹'])}${P.toggle('开启自动点评','componentToggle',s.componentToggle)}${P.check('我已经核对这份配方','componentCheck',s.componentCheck)}<div class="row between"><span class="sub">准备几人份</span>${P.stepper('servings',s.servings)}</div></div>
<div class="component-section"><h3>05 / 提醒与容器</h3><div class="stack">${NT('这批生菜临期，今天可以优先安排。')}${NT('已保存到家中菜谱。','mint')}${NT('保存失败，输入已保留。','red','component-success','重试')}</div></div>
<div class="component-section"><h3>06 / 弹层与反馈</h3><div class="component-grid">${B('底部弹层','modal:component-sheet','','panel-bottom')}${B('二次确认','modal:component-confirm','','circle-help')}${B('轻提示','component-toast','','message-circle')}${B('空页面','state:empty','','sprout')}</div></div>
<div class="component-section"><h3>07 / 趣味与动效</h3><div class="row between"><div>${P.mascot()}</div><div class="stack">${B('完成时的小庆祝','go:completed','soft')}${B('去转盘体验','go:wheel','mint')}${B('查看设计规格','modal:tokens')}</div></div></div>`;
V.states=()=>`${Title('把每种情况，都照顾到','不确定时给解释，失败时给下一步。')}
<div class="state-grid">${[['sprout','空页面','empty'],['loader-circle','加载中','loading'],['wifi-off','网络失败','error'],['refresh-cw','版本变化','conflict'],['shield-alert','权限不足','permission'],['sparkles','AI 不可用','ai-error'],['hourglass','额度用完','quota'],['package-minus','库存不足','insufficient']].map(([i,t,a])=>B(t,'state:'+a,'',i)).join('')}</div>
${H('状态文案示例')}<div class="stack">${NT('家人刚更新了菜单，请核对最新选择。','warm','resolve-conflict','查看最新菜单')}${NT('暂时没有连上，刚才的输入已保留。','red','retry','重试')}${NT('已买到的食材都收好了。','mint')}</div>
${H('草稿与恢复')}<div class="card flush">${N('恢复上次未填完的菜谱','modal:restore-draft','rotate-ccw','继续填写或明确放弃')}${N('查看邀请失效的状态','modal:expired-invite','user-x')}${N('查看餐次取消的状态','modal:cancelled-meal','calendar-x')}${N('首次进入，没有餐次','state:empty','house')}</div>`;
})();
