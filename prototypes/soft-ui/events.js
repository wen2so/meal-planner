(function events(){
const P=window.P,{state:s,icons:I,esc:E,btn:B,link:L}=P;
const baseDishes=JSON.stringify(P.dishes),baseStocks=JSON.stringify(P.stocks);
const parseTags=text=>String(text||'').split(/[、,，\n]/).map(x=>x.trim()).filter(Boolean);
const setPath=(path,value)=>{const keys=path.split('.');let target=s;keys.slice(0,-1).forEach(k=>target=target[k]);target[keys.at(-1)]=value;};
const toastClose=text=>{P.close();P.render();P.toast(text)};
const fail=text=>{s.formError=text;P.render();const box=document.querySelector(s.modal?'.sheet-body .form-error':'.app-scroll .form-error');box?.scrollIntoView({block:'nearest',behavior:'smooth'});};
const simulate=(kind,work,ms=850)=>{s.busy=true;s.loadingKind=kind;const token=++s.requestToken;P.render();setTimeout(()=>{if(token!==s.requestToken)return;s.busy=false;s.loadingKind='';work();P.render();},ms);};
const ensureManager=()=>{if(s.role==='member'){s.scenario='permission';P.render();return false;}return true;};
const copy=async(text,success)=>{try{await navigator.clipboard.writeText(text);P.toast(success)}catch{P.renderReviewDialog('复制内容',`<p>浏览器未允许自动复制，可以选中下面的文字复制。</p><textarea class="review-note" readonly>${E(text)}</textarea>${B('关闭','review-close','primary')}`)}};
P.dispatch=async action=>{
const [type,...parts]=action.split(':'),value=parts.join(':'),id=Number(parts[0]);
switch(type){
case 'action':return P.dispatch(value);
case 'go':P.go(value);break;
case 'back':{const prev=s.navHistory.pop();s.navHistory.pop();P.go(prev||'home');break;}
case 'modal':
 if(['member','transfer','remove-member'].includes(value)&&s.role!=='owner'){s.scenario='permission';P.render();break;}
 if(['invite','compact','prune','rename-space'].includes(value)&&s.role==='member'){s.scenario='permission';P.render();break;}
 if(value==='final-menu')s.final=P.allSelected();
 P.open(value);break;
case 'close':P.close();P.render();break;
case 'detail':s.dish=id;s.detailServings=P.dishes.find(d=>d.id===id)?.servings||2;P.go('detail');break;
case 'history-dish':s.dish=id;s.historyMode=true;P.go('detail',{preserve:true});break;
case 'history-detail':s.historyMode=true;P.go('detail',{preserve:true});break;
case 'candidate-detail':s.candidateMode=true;s.dish=6;P.go('detail',{preserve:true});break;
case 'collect-dish':{const d=P.dishes.find(d=>d.id===s.dish);s.candidateMode=false;d.tags=d.tags.filter(t=>t!=='AI 新菜');P.render();P.toast('已收藏到家中菜谱');break;}
case 'choose':
 if(s.mine.includes(id))s.mine=s.mine.filter(x=>x!==id);else s.mine.push(id);
 P.render();break;
case 'detail-choose':{const d=P.dishes.find(x=>x.id===s.dish);P.dispatch(d.blocked?'blocked:'+d.id:!d.verified?'verify:'+d.id:'choose:'+d.id);break;}
case 'blocked':P.toast('这道菜含甲壳类，与阿予登记的禁忌冲突');break;
case 'verify':s.dish=id;P.loadEditor(id);P.go('edit');P.toast('核对食材与过敏原后，再选入这餐');break;
case 'wish':s.wishes=s.wishes.includes(id)?s.wishes.filter(x=>x!==id):[...s.wishes,id];P.render();break;
case 'filter-wish':s.filters.wish=!s.filters.wish;P.render();break;
case 'category':s.category=value;P.render();break;
case 'clear-search':s.query='';P.render();break;
case 'clear-filters':case 'reset-filter-sheet':s.query='';s.category='全部';Object.keys(s.filters).forEach(k=>s.filters[k]=false);P.render();break;
case 'expiring':s.stockStatus='临期';P.go('inventory');break;
case 'stock-status':s.stockStatus=value;P.render();break;
case 'stock-place':s.stockPlace=value;P.close();P.render();break;
case 'stock-expand':s.expandedStock=s.expandedStock.includes(id)?s.expandedStock.filter(x=>x!==id):[...s.expandedStock,id];P.render();break;
case 'clear-stock-search':s.stockQuery='';P.render();break;
case 'clear-stock-filters':s.stockStatus='全部';s.stockPlace='全部';s.stockQuery='';P.render();break;
case 'stock-edit':s.editingStock=id;['stockName','stockQty','stockPlace','stockDate'].forEach(k=>delete s.forms[k]);P.open('stock-edit');break;
case 'clear-stock-date':s.forms.stockDate='';P.render();break;
case 'save-stock':{
 const r=P.stocks.find(x=>x.id===s.editingStock),q=Number(s.forms.stockQty??r.qty),name=String(s.forms.stockName??r.name).trim();
 if(!name||!Number.isFinite(q)||q<0){fail('请填写食材名称，实际余量须为不小于 0 的数字。');break;}
 const delta=q-r.qty;r.name=name;r.qty=q;r.place=s.forms.stockPlace??r.place;r.date=s.forms.stockDate??r.date;r.status=!r.date?'日期未知':r.date<'2026-11-12'?'过期':r.date<='2026-11-15'?'临期':'新鲜';
 s.stockChanges.unshift([r.name,'盘点 '+(delta>=0?'+':'')+delta+' '+r.unit,'刚刚']);toastClose('这批食材已盘点');break;
}
case 'discard-stock':{const r=P.stocks.find(x=>x.id===s.editingStock);s.stockChanges.unshift([r.name,'清零 −'+r.qty+' '+r.unit,'刚刚']);r.qty=0;toastClose('已记录这批食材用完或丢弃');break;}
case 'target':s.mealDate=value==='today'?'2026-11-12':value==='tomorrow'?'2026-11-13':'2026-11-14';s.mealName=value==='tomorrow'?'午餐':value==='weekend'?'家庭晚餐':'晚餐';s.servings=value==='tomorrow'?2:3;s.mealStatus='collecting';P.go('meal');break;
case 'stepper':{const key=parts[0];s[key]=Math.max(1,Math.min(20,Number(s[key])+Number(parts[1])));P.render();break;}
case 'person':if(s.selectedPeople.includes(value)){if(s.selectedPeople.length===1){P.toast('至少保留一位就餐成员');break;}s.selectedPeople=s.selectedPeople.filter(x=>x!==value);}else s.selectedPeople.push(value);P.render();break;
case 'save-meal':
 if(!ensureManager())break;
 s.mealName=s.forms.mealName||s.mealName;s.mealDate=s.forms.mealDate||s.mealDate;if(!s.mealDate){fail('请选择用餐日期');break;}s.mealStatus='collecting';P.go('meal');P.toast('这一餐安排好了');break;
case 'basket-tab':s.basketTab=value;P.render();break;
case 'clear-mine':s.mine=[];P.render();P.toast('已清空我的选择，家人的选择保留');break;
case 'arrange-menu':s.final=P.allSelected();P.open('final-menu');break;
case 'final-toggle':s.final=s.final.includes(id)?s.final.filter(x=>x!==id):[...s.final,id];P.render();break;
case 'confirm-menu':
 if(!ensureManager()||!s.final.length)break;s.mealStatus='cooking';P.go('confirmed');P.toast('菜单已确认，还没有扣减库存');break;
case 'cancel-meal':if(!ensureManager())break;s.mealStatus='cancelled';s.mine=[];s.family=[];P.go('home');P.open('cancelled-meal');break;
case 'reopen-meal':if(!ensureManager())break;s.mealStatus='collecting';P.go('meal');P.toast('回到一起选菜，原来的选择保留');break;
case 'generate-plan':simulate('plan',()=>{s.planVersion++;const variants=s.forms.stockOnly?[[1,3,4],[3,4,5],[1,4,5]]:[[0,1,2],[4,3,2],[0,5,1]];s.plan=variants[s.planVersion%variants.length];P.toast('换了一组新搭配');});break;
case 'cancel-loading':s.requestToken++;s.busy=false;P.render();P.toast('已取消，原输入保留');break;
case 'replace':{const used=new Set(s.plan);const next=P.dishes.find(d=>d.id!==id&&!used.has(d.id)&&d.verified&&!d.blocked&&!s.archived.includes(d.id)&&(!s.forms.stockOnly||d.stock));if(next)s.plan=s.plan.map(x=>x===id?next.id:x);P.render();P.toast(next?'已替换为 '+next.name:'暂时没有可替换的菜');break;}
case 'adopt-one':s.mine=[...new Set([...s.mine,id])];P.render();P.toast('已加入这餐');break;
case 'adopt-plan':s.mine=[...new Set([...s.mine,...s.plan])];s.mealStatus='collecting';P.go('meal');P.open('basket');break;
case 'rule-mode':s.ruleMode=true;s.scenario='normal';s.busy=false;P.go('recommend');P.toast('正在使用家中已核对菜谱搭配');break;
case 'save-conditions':{
 const minutes=Number(s.forms.minutes||60);if(!Number.isFinite(minutes)||minutes<1||minutes>300){fail('整餐时间请填写 1–300 分钟。');break;}P.close();P.dispatch('generate-plan');break;
}
case 'review-expand':s.reviewExpanded=!s.reviewExpanded;P.render();break;
case 'refresh-review':simulate('review',()=>{s.reviewExpanded=true;P.toast('已按当前选择重新生成点评示例');});break;
case 'shopping-all':{const flag=!s.shopping.every(x=>x.checked);s.shopping.forEach(x=>x.checked=flag);P.render();break;}
case 'shopping-item':s.shoppingItem=id;P.open('shopping-item');break;
case 'save-shopping-item':{const x=s.shopping[s.shoppingItem||0];if(!Number.isFinite(Number(x.qty))||Number(x.qty)<=0){P.toast('实际购买数量须大于 0');break;}toastClose('这项采购信息已保存');break;}
case 'save-shopping':{
 if(s.purchased)break;
 const chosen=s.shopping.filter(x=>x.checked);if(!chosen.length)break;if(chosen.some(x=>!Number.isFinite(Number(x.qty))||Number(x.qty)<=0)){P.toast('请填写大于 0 的实际购买数量');break;}
 chosen.forEach(x=>{P.stocks.push({id:Math.max(-1,...P.stocks.map(x=>x.id))+1,name:x.name,qty:Number(x.qty),unit:x.unit,place:x.place,date:x.date,status:'新鲜',icon:'package',batches:1});s.stockChanges.unshift([x.name,'采购入库 +'+x.qty+' '+x.unit,'刚刚']);});
 const remaining=s.shopping.filter(x=>!x.checked);s.purchased=remaining.length===0;s.shopping=s.purchased?chosen:remaining;if(!s.purchased)P.toast('已购食材已入库，未购项继续保留');else P.toast('已购食材都入库了');P.render();break;
}
case 'apply-stock-settings':{const list=s.modal==='shopping-settings'?s.shopping:s.stockRows;list.forEach(x=>{x.place=s.forms.batchPlace||'冷藏';x.date=s.forms.batchDate||''});toastClose('已应用统一设置，仍可逐项修改');break;}
case 'clear-batch-date':s.forms.batchDate='';P.render();break;
case 'cooking-dish':s.cookingDish=id;P.render();break;
case 'step':{const n=Number(parts[1]),steps=s.steps[id]||[];s.steps[id]=steps.includes(n)?steps.filter(x=>x!==n):[...steps,n];P.render();break;}
case 'next-step':{const d=P.dishes.find(x=>x.id===s.final[s.cookingDish])||P.dishes[0],steps=s.steps[d.id]||[];const n=d.steps.findIndex((_,n)=>!steps.includes(n));if(n>=0)P.dispatch('step:'+d.id+':'+n);else P.toast('这道菜的步骤都完成了');break;}
case 'cooking-next':{
 const d=P.dishes.find(x=>x.id===s.final[s.cookingDish]);if(d)s.steps[d.id]=d.steps.map((_,i)=>i);
 if(s.cookingDish<s.final.length-1){s.cookingDish++;P.render();P.$('#app-scroll').scrollTop=0;P.toast('这道做好了，接着下一道');}else P.go('complete');break;
}
case 'ask-cooking':
 if(!(s.forms.cookingQuestion||'三文鱼怎么煎不粘锅').trim()){P.toast('先写下想问的问题');break;}
 simulate('cooking',()=>{s.forms.cookingAnswer=true});break;
case 'feedback':s.feedback=s.feedback===value?'':value;P.render();break;
case 'consumption-expand':s.consumptionExpanded=!s.consumptionExpanded;P.render();break;
case 'complete-meal':
 if(!ensureManager())break;
 if(s.mealStatus==='completed'&&s.completedOnce){P.go('completed');break;}
 if(s.consumption.some(x=>!Number.isFinite(Number(x.qty))||Number(x.qty)<0)){fail('实际消耗请填写不小于 0 的数字。');break;}
 if(!s.skipStock){const shortage=s.consumption.map(x=>({...x,available:P.stocks.filter(r=>r.name===x.name&&r.status!=='过期').reduce((a,r)=>a+r.qty,0)})).find(x=>x.qty>x.available);if(shortage){s.shortage=shortage;s.scenario='insufficient';P.render();break;}}
 s.mealStatus='completed';s.completedOnce=true;
 if(!s.skipStock){s.consumption.forEach(x=>{let left=Number(x.qty);P.stocks.filter(r=>r.name===x.name&&r.status!=='过期').sort((a,b)=>(a.date||'9999').localeCompare(b.date||'9999')).forEach(r=>{const taken=Math.min(left,r.qty);r.qty-=taken;left-=taken;});s.stockChanges.unshift([x.name,'用餐消耗 −'+x.qty+' '+x.unit,'刚刚']);});}
 P.go('completed');P.toast('这一餐记下来了');break;
case 'fix-consumption':s.scenario='normal';s.consumption[0].qty=200;P.go('complete');P.toast('已切回实际用量，示例改为 200 g');break;
case 'history-record':s.historyRecord=id;P.go('completed');break;
case 'repeat-toggle':s.repeat=s.repeat.includes(id)?s.repeat.filter(x=>x!==id):[...s.repeat,id];P.render();break;
case 'repeat-meal':s.mine=[...s.repeat];s.family=[];s.mealDate=s.forms.repeatDate||'2026-11-12';s.mealName=s.forms.repeatName||'晚餐';s.mealStatus='collecting';s.purchased=false;P.go('meal');P.toast('已新开一餐，接着一起选菜');break;
case 'edit-current':P.loadEditor(s.dish);P.go('edit');break;
case 'review-dish':s.dish=6;P.loadEditor(6);P.go('edit');break;
case 'new-dish':s.editingDish=undefined;s.editor=P.initial().editor;s.editor.name='';s.editor.ingredients=[{name:'',qty:'',unit:'g'}];s.editor.steps=[''];P.go('edit');break;
case 'editor-remove-photo':s.editor.photo=false;P.render();break;
case 'add-ingredient':s.editor.ingredients.push({name:'',qty:'',unit:'g'});s.editor.verified=false;P.render();break;
case 'remove-ingredient':s.editor.ingredients.splice(id,1);s.editor.verified=false;P.render();break;
case 'add-editor-step':s.editor.steps.push('');P.render();break;
case 'remove-editor-step':s.editor.steps.splice(id,1);P.render();break;
case 'validate-editor':s.editor.name='';P.dispatch('save-editor');break;
case 'save-editor':{
 const d=s.editor;
 if(!d.name.trim()){fail('请填写菜品名称。');break;}
 if(!Number.isFinite(Number(d.servings))||d.servings<1||d.servings>20){fail('标准份数请填写 1–20 人。');break;}
 if(!Number.isFinite(Number(d.minutes))||d.minutes<1||d.minutes>300){fail('预计时间请填写 1–300 分钟。');break;}
 if(!d.ingredients.length||d.ingredients.some(r=>!r.name.trim()||!Number.isFinite(Number(r.qty))||Number(r.qty)<=0)){fail('请补齐每项食材的名称和大于 0 的用量。');break;}
 if(!d.steps.length||d.steps.some(t=>!t.trim())){fail('请补齐做法步骤，或删除空白步骤。');break;}
 const existing=P.dishes.find(x=>x.id===s.editingDish),newId=existing?.id??Math.max(-1,...P.dishes.map(d=>d.id))+1;
 const value={id:newId,name:d.name.trim(),servings:Number(d.servings),minutes:Number(d.minutes),category:d.category,tags:parseTags(d.tags),allergens:d.allergens,verified:!!d.verified,ingredients:d.ingredients.map(r=>[r.name,Number(r.qty),r.unit]),steps:[...d.steps],image:d.photo||null,icon:existing?.icon||'utensils',wishes:existing?.wishes||0,stock:existing?.stock||false};
 if(existing)Object.assign(existing,value);else P.dishes.push(value);
 s.dish=newId;if(newId===6&&value.verified)s.reviewed=true;s.formError='';P.go('detail');P.toast('已保存到家中菜谱');break;
}
case 'save-draft':
 try{localStorage.setItem('meiwei-prototype-draft',JSON.stringify(s.editor));P.toast('草稿已保存在本机')}catch{P.toast('浏览器未允许保存，当前输入仍保留')}break;
case 'restore-draft':
 try{const d=JSON.parse(localStorage.getItem('meiwei-prototype-draft')||'null');if(d)s.editor=d;}catch{}
 P.go('edit');P.toast('可以继续填写这份草稿');break;
case 'discard-draft':try{localStorage.removeItem('meiwei-prototype-draft')}catch{}s.editor=P.initial().editor;toastClose('这份本机草稿已放弃');break;
case 'archive-current':s.archived=[...new Set([...s.archived,s.dish])];P.go('menu');P.toast('已归档，历史记录保留');break;
case 'restore':s.archived=s.archived.filter(x=>x!==id);P.render();P.toast('已恢复到家中菜谱');break;
case 'restore-dish':if(s.archived.length)P.dispatch('restore:'+s.archived[0]);else P.toast('没有待恢复的菜谱');break;
case 'sample-photo':
 if(s.route==='capture-stock')s.stockPhoto=true;else if(s.route==='edit')s.editor.photo='bowl';else s.capturePhoto=true;
 toastClose('已选用示例照片');break;
case 'pick-photo':case 'take-photo':{const input=P.$('#photo-input');if(type==='take-photo')input.setAttribute('capture','environment');else input.removeAttribute('capture');input.click();break;}
case 'remove-photo':s.capturePhoto=false;P.render();break;
case 'remove-stock-photo':s.stockPhoto=false;P.render();break;
case 'recognize-recipe':if(!s.captureText.trim()&&!s.capturePhoto)break;simulate('recipe',()=>{s.captureResult=true;P.toast('初稿整理好了，核对后再保存');});break;
case 'recipe-result':s.captureResult=true;s.captureText=s.captureText||'番茄炒蛋';P.go('capture');break;
case 'recipe-edit-result':P.loadEditor(4);s.editingDish=undefined;s.editor.verified=false;P.go('edit');break;
case 'discard-recipe-result':s.captureResult=false;P.render();P.toast('初稿已丢弃，原输入保留');break;
case 'recognize-stock':if(!s.stockText.trim()&&!s.stockPhoto)break;simulate('stock',()=>P.go('stock-draft'));break;
case 'stock-result':P.go('stock-draft');break;
case 'manual-stock':s.stockRows=[{name:'',qty:'',unit:'g',place:'冷藏',date:''}];P.go('stock-draft');break;
case 'add-stock-row':s.stockRows.push({name:'',qty:'',unit:'g',place:'冷藏',date:''});P.render();break;
case 'remove-stock-row':s.stockRows.splice(id,1);P.render();break;
case 'validate-stock':if(s.stockRows.length)s.stockRows[0].qty='';P.dispatch('save-stock-draft');break;
case 'save-stock-draft':
 if(!s.stockRows.length||s.stockRows.some(x=>!x.name.trim()||!Number.isFinite(Number(x.qty))||Number(x.qty)<=0)){fail('请补齐每项食材名称，并填写大于 0 的实际数量。');break;}
 s.stockRows.forEach(x=>{const unit=x.unit==='kg'?'g':x.unit==='l'?'ml':x.unit,qty=Number(x.qty)*(['kg','l'].includes(x.unit)?1000:1);P.stocks.push({id:Math.max(-1,...P.stocks.map(r=>r.id))+1,name:x.name,qty,unit,place:x.place,date:x.date,status:!x.date?'日期未知':x.date<'2026-11-12'?'过期':x.date<='2026-11-15'?'临期':'新鲜',icon:'sprout',batches:1});s.stockChanges.unshift([x.name,'入库 +'+qty+' '+unit,'刚刚']);});
 s.stockQuery='';s.stockStatus='全部';s.stockPlace='全部';P.go('inventory');P.toast('新鲜食材都收好了');break;
case 'preference':case 'avoid':case 'allergy':{
 const key={preference:'preferences',avoid:'avoids',allergy:'allergies'}[type];s[key]=s[key].includes(value)?s[key].filter(x=>x!==value):[...s[key],value];P.render();break;
}
case 'save-preferences':{
 const name=String(s.forms.nickname??s.nickname).trim();if(!name){fail('请填写昵称');break;}const old=s.nickname;s.nickname=name;s.people=s.people.map(n=>n===old?name:n);s.selectedPeople=s.selectedPeople.map(n=>n===old?name:n);
 s.avoids=[...new Set([...s.avoids,...parseTags(s.forms.extraAvoid)])];s.allergies=[...new Set([...s.allergies,...parseTags(s.forms.extraAllergy)])];toastClose('已更新我的饮食偏好');break;
}
case 'save-city':s.city=s.forms.city||s.city;toastClose('已切换到 '+s.city);break;
case 'locate-city':s.forms.city='杭州';P.render();P.toast('已展示杭州定位成功的示例');break;
case 'copy-invite':await copy('MWYN1126','邀请码已复制');break;
case 'copy-share':await copy('来「'+s.table+'」一起选菜吧。美味予你，示例邀请码：MWYN1126','邀请文字已复制');break;
case 'revoke-invite':s.inviteActive=false;P.render();break;
case 'regenerate-invite':s.inviteActive=true;P.render();P.toast('新的示例邀请码已生成');break;
case 'switch-space':s.table=value;P.go('home');P.toast('已切换餐桌示例：'+value);break;
case 'create-space':{
 const name=String(s.forms.newTable||'').trim(),nickname=String(s.forms.newNickname??s.nickname).trim();if(!name||!nickname){fail('请填写餐桌名称和昵称');break;}s.tables=[...new Set([...s.tables,name])];s.table=name;s.nickname=nickname;P.go('settings');P.toast('新餐桌创建好了');break;
}
case 'join-space':
 if(String(s.forms.inviteCode||'').replace(/\s/g,'').toUpperCase()!=='MWYN1126'){fail('邀请码无效或已过期，请核对后重试。原型示例码为 MWYN1126。');break;}
 if(!String(s.forms.joinNickname??s.nickname).trim()){fail('请填写加入后的昵称');break;}
 s.table='家人的小餐桌';s.tables=[...new Set([...s.tables,s.table])];s.role='member';P.go('settings');P.toast('已加入餐桌示例');break;
case 'rename-space':{const name=String(s.forms.tableName??s.table).trim();if(!name){fail('请填写餐桌名称');break;}s.tables=s.tables.map(n=>n===s.table?name:n);s.table=name;toastClose('餐桌名称已更新');break;}
case 'member':s.currentMember=value;P.open('member');break;
case 'toggle-admin':s.admin=s.admin===s.currentMember?'':s.currentMember||'阿予';toastClose(s.admin?'已设为管理员':'已取消管理员');break;
case 'remove-member':{const n=s.currentMember||'阿予';s.people=s.people.filter(x=>x!==n);s.selectedPeople=s.selectedPeople.filter(x=>x!==n);s.family=[];toastClose('已移除成员示例，未确认的选择已清理');break;}
case 'transfer':s.role='admin';toastClose('已转让创建者，你现在是管理员');break;
case 'leave-space':if(s.role==='owner'){P.open('transfer');break;}s.tables=s.tables.filter(n=>n!==s.table);s.table=s.tables[0]||'我的家';s.role='owner';P.go('profile');P.toast('已退出餐桌示例');break;
case 'compact':s.stockChanges=s.stockChanges.slice(0,3);s.draws=s.draws.slice(0,3);toastClose('较旧的记录已整理');break;
case 'prune':s.pruned=true;toastClose('已清理示例中的较早记录');break;
case 'role':s.role=value;toastClose('已切换为'+({owner:'创建者',admin:'管理员',member:'普通成员'}[value])+'视角');break;
case 'filter-history':P.close();P.render();if(s.forms.historyMonth==='2026 年 10 月')s.scenario='empty';P.render();break;
case 'delete-cancelled':s.cancelledRemoved=true;P.open('cancelled-history');break;
case 'wheel-source':{
 s.wheelSource=value;const source=value==='我的想吃'?P.dishes.filter(d=>s.wishes.includes(d.id)&&d.verified&&!d.blocked):value==='推荐菜'?s.plan.map(id=>P.dishes.find(d=>d.id===id)):P.dishes.filter(d=>d.verified&&!d.blocked&&!s.archived.includes(d.id));
 if(!source.length){P.close();s.scenario='empty';P.render();break;}s.wheelPool=Array.from({length:6},(_,i)=>source[i%source.length].id);s.wheelResult=null;s.wheelRotation=0;P.render();break;
}
case 'wheel-refresh':s.wheelPool=[...s.wheelPool.slice(1),s.wheelPool[0]];s.wheelResult=null;P.render();P.toast('换了一组候选顺序');break;
case 'reduce-motion':s.reduceMotion=!s.reduceMotion;P.render();P.toast(s.reduceMotion?'已减少转动动画':'已开启转动动画');break;
case 'spin':{
 if(s.busy)break;const weights=s.wheelPool.map(id=>s.weighted?Math.max(1,P.dishes.find(d=>d.id===id).wishes):1),total=weights.reduce((a,b)=>a+b,0);let random=Math.random()*total,index=0;while(random>=weights[index]&&index<weights.length-1)random-=weights[index++];
 s.busy=true;s.wheelResult=null;P.render();const rotation=Math.ceil(s.wheelRotation/360)*360+1800+(360-(index*60+30));const disc=P.$('.wheel-disc');if(s.reduceMotion)disc.style.transition='none';
 requestAnimationFrame(()=>requestAnimationFrame(()=>{disc.style.transform=`rotate(${rotation}deg)`}));s.wheelRotation=rotation;
 const token=++s.requestToken;setTimeout(()=>{if(token!==s.requestToken)return;s.busy=false;s.wheelResult=s.wheelPool[index];s.draws.unshift(s.wheelResult);P.render();},s.reduceMotion?100:2450);break;
}
case 'wheel-adopt':if(s.wheelResult!==null){s.mine=[...new Set([...s.mine,s.wheelResult])];P.go('meal');P.toast('抽中的菜已加入这餐');}break;
case 'state':s.scenario=value;s.modal=null;P.render();P.$('#app-scroll').scrollTop=0;break;
case 'retry':s.scenario='normal';s.formError='';P.render();P.toast('已恢复正常状态示例');break;
case 'resolve-conflict':s.scenario='normal';P.render();P.toast('已展示最新内容，你的输入保留');break;
case 'quota-manual':s.route==='capture-stock'?P.dispatch('manual-stock'):P.dispatch('new-dish');break;
case 'component-loading':s.componentLoading=true;P.render();setTimeout(()=>{s.componentLoading=false;P.render();P.toast('示例保存成功')},950);break;
case 'component-toast':P.toast('这个小操作，已经收到');break;
case 'component-save':toastClose('示例操作已完成');break;
case 'component-success':s.scenario='normal';P.toast('已保存，一切都收好了');P.render();break;
case 'demo-chip':s.forms.demoChip=value;P.render();break;
case 'directory':document.body.classList.toggle('directory-open');break;
case 'inspector':{const page=P.pages.find(p=>p.id===s.route);P.renderReviewDialog('页面说明与设计意见',P.renderInspector(page));break;}
case 'focus':document.body.classList.toggle('focus');P.$('#focus-button').textContent=document.body.classList.contains('focus')?'退出专注':'专注预览';break;
case 'width':P.width=id;document.documentElement.style.setProperty('--phone-width',id+'px');P.$('#phone-dimension').textContent=id+' × 适应高度';P.render();break;
case 'overview':P.showOverview();break;
case 'overview-go':P.showOverview();P.go(value);break;
case 'prev-page':case 'next-page':{const at=P.pages.findIndex(p=>p.id===s.route),index=(at+(type==='next-page'?1:-1)+P.pages.length)%P.pages.length;P.go(P.pages[index].id);break;}
case 'reset':P.renderReviewDialog('重置原型体验',`<p>恢复示例菜单、库存、表单和权限视角。你填写的设计意见会保留。</p><div class="row">${B('取消','review-close')}${B('恢复初始示例','reset-confirm','primary')}</div>`);break;
case 'reset-confirm':Object.assign(s,P.initial());P.dishes.splice(0,P.dishes.length,...JSON.parse(baseDishes));P.stocks.splice(0,P.stocks.length,...JSON.parse(baseStocks));P.$('#review-overlay').innerHTML='';P.go('home');P.toast('已恢复初始示例');break;
case 'review-close':P.$('#review-overlay').innerHTML='';break;
case 'export-notes':{
 const notes=P.pages.filter(p=>P.reviewNotes[p.id]?.trim()).map(p=>'## '+p.number+' · '+p.title+'\n\n'+P.reviewNotes[p.id]).join('\n\n');
 if(!notes){P.toast('先在右侧写下至少一条意见');break;}const blob=new Blob(['# 美味予你 · 杏桃日常 · 设计意见\n\n'+notes],{type:'text/markdown;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='美味予你-设计意见.md';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);P.toast('设计意见已导出');break;
}
case 'none':break;
default:console.warn('Unhandled prototype action:',action);P.toast('这个示例入口尚未连接');
}
};
document.addEventListener('click',event=>{
const button=event.target.closest('[data-action]');if(!button||button.disabled)return;
if(button.classList.contains('sheet-mask')&&event.target.closest('[data-stop]'))return;
if(button.classList.contains('review-dialog-mask')&&event.target.closest('[data-stop]'))return;
event.preventDefault();P.dispatch(button.dataset.action);
});
document.addEventListener('input',event=>{
const el=event.target;if(el.matches('[data-review-note]')){P.reviewNotes[s.route]=el.value;let status='已保存到本机';try{localStorage.setItem('meiwei-design-notes-v1',JSON.stringify(P.reviewNotes))}catch{status='本机保存受限，请导出意见'}document.querySelectorAll('[data-note-status]').forEach(n=>n.textContent=status);return;}
const key=el.dataset.field;if(!key||el.type==='file')return;
if(key==='autoReview'&&s.role==='member'){el.checked=s.autoReview;P.toast('这项设置由管理员调整');return;}
if(['weighted','reduceMotion'].includes(key)&&s.busy){el.checked=s[key];return;}
setPath(key,el.type==='checkbox'?el.checked:el.type==='number'?(el.value===''?'':Number(el.value)):el.value);
if(key.startsWith('editor.ingredients.'))s.editor.verified=false;
if(!event.isComposing)P.render();
});
document.addEventListener('compositionend',event=>{if(event.target.dataset.field)P.render()});
document.addEventListener('change',event=>{
if(event.target.id!=='photo-input'||!event.target.files?.length)return;
const file=event.target.files[0];if(!file.type.startsWith('image/')){P.toast('请选择图片文件');return;}
const reader=new FileReader();reader.onload=()=>{P.photos.uploaded=reader.result;if(s.route==='capture-stock'){s.stockPhoto=true;P.photos.salad=reader.result;}else if(s.route==='edit')s.editor.photo='uploaded';else{s.capturePhoto=true;P.photos.bowl=reader.result;}toastClose('照片已在本地选好');};reader.readAsDataURL(file);
});
document.addEventListener('keydown',event=>{if(event.key==='Escape'){P.close();P.$('#review-overlay').innerHTML='';document.body.classList.remove('directory-open');}});
window.addEventListener('hashchange',()=>{const route=location.hash.slice(1);if(P.pages.some(p=>p.id===route))P.go(route)});
if(new URLSearchParams(location.search).has('embed'))document.body.classList.add('embed');
const route=location.hash.slice(1);if(P.pages.some(p=>p.id===route))s.route=route;
P.render();
})();
