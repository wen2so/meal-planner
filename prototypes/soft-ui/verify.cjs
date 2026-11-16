(function verify(){
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),assert=require('node:assert/strict');
const files=['data.js','screens-daily.js','screens-flow.js','screens-manage.js','overlays.js','shell.js','refine-catalog.js','refine-views.js','diet-data.js','diet-views.js','motion-views.js','deletion-views.js'],ctx={window:{},localStorage:{getItem:()=>null}};
vm.createContext(ctx);files.forEach(file=>vm.runInContext(fs.readFileSync(path.join(__dirname,file),'utf8'),ctx,{filename:file}));
const P=ctx.window.P,eventSource=['events.js','refine-events.js','v3-events.js'].map(file=>fs.readFileSync(path.join(__dirname,file),'utf8')).join('\n'),overlaySource=fs.readFileSync(path.join(__dirname,'overlays.js'),'utf8');
const handlers=new Set([...eventSource.matchAll(/case '([^']+)'/g)].map(m=>m[1])),overlays=new Set([...overlaySource.matchAll(/case '([^']+)'/g)].map(m=>m[1]));
['recipe-category','recipe-tags','recipe-allergens','editor-more','profile-more'].forEach(name=>overlays.add(name));
['diet-picker','diet-edit','tag-edit','delete-confirm','history-actions'].forEach(name=>overlays.add(name));
const html=fs.readFileSync(path.join(__dirname,'index.html'),'utf8'),icons=new Set([...html.matchAll(/<symbol id="([^"]+)"/g)].map(m=>m[1]));
let buttons=0;const failures=[],targets=new Set(),routes=new Set(P.pages.map(p=>p.id));
function inspect(markup,origin){
 assert.ok(markup.length>0,origin+' empty render');
 for(const m of markup.matchAll(/data-action="([^"]+)"/g)){buttons++;const action=m[1],type=action.split(':')[0],rest=action.slice(type.length+1);targets.add(action);if(!handlers.has(type))failures.push(origin+': unhandled '+action);if(type==='modal'&&!overlays.has(rest))failures.push(origin+': missing overlay '+rest);if(type==='go'&&!routes.has(rest))failures.push(origin+': missing route '+rest);}
 for(const m of markup.matchAll(/<use href="#([^"]+)"/g))if(!icons.has(m[1]))failures.push(origin+': missing icon '+m[1]);
 if(/\b(?:undefined|NaN)\b/.test(markup))failures.push(origin+': undefined/NaN in HTML');
}
for(const page of P.pages){P.state.route=page.id;assert.equal(typeof P.views[page.id],'function');inspect(P.views[page.id](),'page '+page.id);inspect(P.renderInspector(page),'inspector '+page.id);const footer=P.renderFooter();if(footer)inspect(footer,'footer '+page.id);}
for(const modal of overlays){P.state.modal=modal;const c=P.getSheet(modal);inspect((c.body||'')+(c.footer||''),'overlay '+modal);}
for(const scenario of ['empty','loading','error','conflict','permission','ai-error','quota','insufficient']){P.state.scenario=scenario;inspect(P.stateView(),'state '+scenario);}
assert.deepEqual(failures,[]);
console.log(JSON.stringify({passed:true,pages:P.pages.length,overlays:overlays.size,stateExamples:8,renderedActionInstances:buttons,uniqueActions:targets.size,missingTargets:0,missingIcons:0},null,2));
})();
