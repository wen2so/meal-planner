(function flows(){
const P=window.P,{state:s,icons:I,esc:E,btn:B,link:L,ib:IB,tag:T,section:H,nav:N,notice:NT,title:Title}=P,V=P.views;
V.confirmed=()=>`${Title('今晚菜单，定好了','先备好食材，再慢慢开火。',IB('本餐更多操作','modal:meal-more','ellipsis'))}${P.target()}<div class="notice mint">${I('circle-check')}<div class="grow">已确认 ${s.final.length} 道菜，按 ${s.servings} 人份准备。<div class="tiny">菜单和配方已保留这餐的版本</div></div></div>
<div class="dish-list">${s.final.map(id=>P.dishes.find(d=>d.id===id)).filter(Boolean).map(d=>P.dishRow(d,'view')).join('')}</div>
${H('下一步，备齐食材')}${s.purchased?NT('登记的食材已备齐，可以开始做饭了。','mint'):NT(`还需补 ${s.shopping.length} 样食材，采购后按实际数量入库。`)}
<div class="row mt8">${B(s.purchased?'开始做饭':'查看采购清单',s.purchased?'go:cooking':'go:shopping','primary grow',s.purchased?'chef-hat':'shopping-basket')}${B('看看做法','go:cooking','soft')}</div>
${H('这一餐的搭配',L('展开','modal:meal-review','chevron-right'))}<div class="card"><div class="row">${I('sparkles')}<h3>有荤有素，口味也合拍</h3></div><p class="sub mt8">家人想吃的菜有了，生菜也能趁新鲜用上。</p></div>
<div class="row between mt">${L('重新调整菜单','modal:reopen','pencil')}${L('已经做完，去收尾','go:complete','arrow-right')}</div>`;
V.shopping=()=>`${Title('买齐这一餐','只登记实际买到的，数量可以改。',IB('采购设置','modal:shopping-settings','sliders-horizontal','soft'))}${P.target()}
<div class="row between"><h2>${s.purchased?'这一餐，食材齐了':`还需补 ${s.shopping.length} 样食材`}</h2>${s.purchased?T('已完成','mint'):L(s.shopping.every(x=>x.checked)?'取消全选':'全选已购','shopping-all')}</div>
<div class="progress-track"><span style="width:${s.purchased?100:s.shopping.filter(x=>x.checked).length/s.shopping.length*100}%"></span></div><div class="row between mb"><span class="tiny">${s.purchased?'已登记入库':`${s.shopping.filter(x=>x.checked).length} / ${s.shopping.length} 项已勾选`}</span>${L('统一设置','modal:shopping-settings')}</div>
${s.purchased?NT('已购食材已登记到库存，可以继续做饭。','mint'):''}
${s.shopping.map((x,n)=>`<div class="card mb"><div class="row"><input class="shopping-check" type="checkbox" data-field="shopping.${n}.checked" ${x.checked?'checked':''} ${s.purchased?'disabled':''} aria-label="勾选已购${E(x.name)}"><div class="grow"><h3>${E(x.name)}</h3><span class="tiny">${s.purchased?'已购':'还缺'} ${s.purchased?x.qty:([300,450,225][n]||x.qty)} ${x.unit}</span></div><input class="qty-input" type="number" min="0.01" data-field="shopping.${n}.qty" value="${x.qty}" aria-label="${E(x.name)}实际购买数量" ${s.purchased?'disabled':''}><span class="tiny">${x.unit}</span></div><div class="row between mt8"><span class="tiny">${x.place} · ${x.date||'未填写保质日期'}</span>${L('详情','shopping-item:'+n,'chevron-right')}</div></div>`).join('')}
${N('家里已经有的食材','modal:have-stock','refrigerator','生菜、藜麦、牛油果等')}${N('还买了其他食材','go:capture-stock','plus','拍照或文字整理，一起入库')}
<div class="mt">${NT('采购数量以实际为准；暂时没买到的，之后还可以继续补。','peach')}</div>${L('食材已有，先看做法','go:cooking','arrow-right')}`;
V.cooking=()=>{
const ids=s.final.length?s.final:[0,1,2],d=P.dishes.find(d=>d.id===ids[Math.min(s.cookingDish,ids.length-1)]),done=s.steps[d.id]||[];
return `${Title('开火吧，慢慢来','一小步一小步，把今晚做好。',IB('做饭小助手','modal:cooking-help','sparkles','soft'))}
<div class="chips">${ids.map((id,n)=>`<button class="chip outlined ${s.cookingDish===n?'active':''}" data-action="cooking-dish:${n}">${P.dishes.find(d=>d.id===id).name}</button>`).join('')}</div>
<div class="card peach mt8"><div class="row">${P.thumb(d)}<div class="grow"><h2>${E(d.name)}</h2><p class="sub mt8">${d.minutes} 分钟 · 按 ${s.servings} 人份准备</p>${L('查看食材用量','modal:ingredients','clipboard-list')}</div></div></div>
<div class="row between mt"><h2>开始制作</h2><span class="tiny">${done.length} / ${d.steps.length} 步已完成</span></div><div class="progress-track"><span style="width:${done.length/d.steps.length*100}%"></span></div>
${d.steps.map((text,n)=>`<button class="step ${done.includes(n)?'checked':''}" data-action="step:${d.id}:${n}" style="width:100%;text-align:left" aria-pressed="${done.includes(n)}"><span class="step-no">${done.includes(n)?I('check'):String(n+1).padStart(2,'0')}</span><span class="grow"><p>${E(text)}</p>${n===0?'<span class="tiny">准备充分，做起来更从容</span>':''}</span></button>`).join('')}
<div class="card mint mt"><div class="row">${I('chef-hat')}<h3>做饭时的小帮手</h3></div><p class="sub mt8">想换一种食材，或有步骤不确定？</p>${L('问问做饭助手','modal:cooking-help','arrow-right')}</div>${L('返回这一餐的菜单','go:confirmed','chevron-left')}`;
};
V.complete=()=>`${Title('好好吃过，记下来','今天 · '+E(s.mealName)+' · '+s.servings+' 人份')}
<div class="row wrap mb">${s.final.map(id=>T(E(P.dishes.find(d=>d.id===id)?.name),'peach')).join('')}</div>
<div class="card"><div class="row between"><div><h2>${s.skipStock?'只记录这次用餐':'核对实际消耗'}</h2><p class="tiny mt8">${s.skipStock?'本次不扣库存，之后可逐批盘点。':'已按本餐份数预填，按实际使用量修改。'}</p></div>${IB('展开或收起用量','consumption-expand',s.consumptionExpanded?'chevron-up':'chevron-down')}</div>
${!s.skipStock&&s.consumptionExpanded?s.consumption.map((x,n)=>`<div class="compact-row"><div class="grow"><h3>${E(x.name)}</h3><span class="tiny">配方参考 ${[300,150,450,225,300][n]} ${x.unit}</span></div><input class="qty-input" type="number" min="0" data-field="consumption.${n}.qty" value="${x.qty}" aria-label="${E(x.name)}实际消耗"><span class="tiny">${x.unit}</span></div>`).join(''):''}</div>
${H('这餐合不合心意？',T('可跳过'))}<div class="row">${[['smile','很喜欢'],['thumbs-up','还不错'],['refresh-cw','想换口味']].map(([icon,t])=>B(t,'feedback:'+t,'small '+(s.feedback===t?'soft':''),icon,`aria-pressed="${s.feedback===t}"`)).join('')}</div>
<p class="tiny mt8">只有主动选择，才会记下你的感受。</p>
<div class="mt">${P.toggle('这次只记录用餐','skipStock',s.skipStock,'食材余量保持原样，之后可以盘点。')}</div>
${s.role==='member'?NT('请餐次发起人或管理员核对消耗并收尾。','warm','modal:share','提醒家人来看看'):NT('确认后，将从登记批次中扣减实际消耗，临期批次优先。','mint')}
<div class="form-error" role="alert">${E(s.formError)}</div>`;
V.completed=()=>`<div class="success-art">${P.mascot()}<h1>这一餐，记下来了</h1><p class="sub">一起好好吃饭，就是很好的日常。</p><span class="success-badge">${I('circle-check')}今天 · ${E(s.mealName)} · ${s.servings} 人份</span></div>
<div class="card flush">${s.final.map(id=>N(E(P.dishes.find(d=>d.id===id)?.name),'history-dish:'+id,'utensils','保留这一餐的配方')).join('')}</div>
${H(s.skipStock?'本次未扣库存':'已登记的食材消耗')}${s.skipStock?NT('这一餐只记录用餐，库存余量保持原样。','mint'):`<div class="card">${s.consumption.map(x=>`<div class="row between" style="padding:5px 0"><span style="font-size:11px">${E(x.name)}</span><span class="tiny">${x.qty} ${x.unit}</span></div>`).join('')}</div>`}
${H('这餐的感受')}<div class="card peach"><div class="row">${I(s.feedback?'smile':'message-circle')}<span>${s.feedback||'这次没有留下评价'}</span></div></div>
${L('看看这一餐的搭配','modal:meal-review','sparkles')}`;
V.history=()=>`${Title('一起吃过的饭','把日常里的一点美好，慢慢记住。',IB('历史记录筛选','modal:history-filter','sliders-horizontal'))}
<div class="timeline-label">2026 年 11 月</div>
${[['12','今天 · 晚餐','有荤有素的一餐',s.feedback||'很喜欢'],['11','昨天 · 晚餐','清淡一点，也很满足','还不错'],['09','周一 · 午餐','周一也要认真吃饭','很喜欢']].map(([date,title,desc,rating],n)=>`<div class="history-card"><div class="row between"><button data-action="history-record:${n}" style="text-align:left;padding:0"><h3>${title}</h3><span class="tiny">3 人份 · ${n===1?2:3} 道菜</span></button>${T(rating,'mint')}</div><button class="history-photos" data-action="history-record:${n}" aria-label="查看${title}记录" style="border:0;padding:0;width:100%">${['greens','bowl','soup'].slice(0,n===1?2:3).map(k=>`<img src="${P.photos[k]}" alt="${desc}中的菜品示例">`).join('')}</button><div class="row between"><span class="tiny">${desc}</span>${L('再吃这一餐','go:repeat','rotate-ccw')}</div></div>`).join('')}
${L('查看已取消的餐次','modal:cancelled-history','archive')}`;
V.repeat=()=>`${Title('喜欢的，再吃一次','从 11 月 12 日的晚餐，安排一份新的期待。')}
<div class="card peach"><div class="row between"><h3>今天谁一起吃</h3>${T(s.selectedPeople.length+' 人','peach')}</div><div class="chips">${s.people.map(n=>`<button class="chip outlined ${s.selectedPeople.includes(n)?'active':''}" data-action="person:${n}">${s.selectedPeople.includes(n)?I('check'):I('plus')}${E(n)}</button>`).join('')}</div><div class="row between mt8"><span class="sub">准备几人份</span>${P.stepper('servings',s.servings)}</div></div>
${H('保留这些菜',L('再补几道','go:menu','plus'))}${[0,1,2,4].map(id=>P.dishRow(P.dishes.find(d=>d.id===id),'repeat')).join('')}
<div class="mt">${NT('新的一餐会重新检查当前成员的禁忌和库存，历史记录继续保留。','mint')}</div>
${P.field('日期','forms.repeatDate',s.forms.repeatDate||'2026-11-12','date')}${P.select('餐次','forms.repeatName',s.forms.repeatName||'晚餐',['早餐','午餐','晚餐','加餐'])}`;
})();
