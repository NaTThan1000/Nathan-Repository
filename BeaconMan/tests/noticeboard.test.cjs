const {test}=require('node:test'),assert=require('node:assert/strict');
const S=require('../src/simulation.js');
function raw(change){const s=S.createGame({seed:12345}).getState();change?.(s);return S.createGame({state:s});}
function ok(g,type,payload){const r=g.act(type,payload);assert.equal(r.ok,true,r.error);return r;}

test('新开局看板未拥有，第三天才开放购买，价格30金币且不依赖荣誉',()=>{
 const initial=S.createGame().getState();assert.equal(initial.owned.board,false);assert.equal(S.CONFIG.noticeboardUnlockDay,3);assert.equal(S.CONFIG.purchases.board.price,30);
 for(const day of [1,2,3,4])for(const level of [1,3,6]){
  const g=raw(s=>{s.day=day;s.honorLevel=level;s.money=1000;}),before=g.getState();assert.equal(S.featureUnlocked(before,'board'),day>=3);
  const result=g.act('purchase',{id:'board'});assert.equal(result.ok,day>=3);if(day<3)assert.deepEqual(g.getState(),before);else {assert.equal(g.getState().owned.board,true);assert.equal(g.getState().money,970);}
 }
});
test('看板购买只扣30金币，不耗材料体力时间，不改设施、健康、荣誉或随机进度',()=>{
 const g=raw(s=>{s.day=3;s.money=30;s.health=3;s.stamina=0;s.workStreak=1;s.foodUsed=true;}),before=g.getState(),report=ok(g,'purchase',{id:'board'}),after=g.getState();
 assert.equal(after.money,0);assert.equal(after.owned.board,true);assert.equal(after.owned.tv,false);for(const key of ['day','slot','stamina','health','workStreak','foodUsed','inventory','facilities','honor','honorLevel','seed','actionCount','schedule','powerDays'])assert.deepEqual(after[key],before[key],key);assert.deepEqual(report.passedSlots,[]);assert.deepEqual(report.voyages,[]);assert.equal(report.workFailed,false);assert.deepEqual(g.forecast(2),[]);
});
test('电视同时要求看板已购买、已到第三天、荣誉4级，不能只靠其中一个条件',()=>{
 for(const [day,level,board,allowed]of [[1,3,true,false],[2,6,true,false],[3,1,true,false],[3,2,true,false],[3,3,false,false],[10,6,false,false],[3,3,true,false],[3,4,true,true],[4,6,true,true]]){
  const g=raw(s=>{s.day=day;s.honorLevel=level;s.owned.board=board;s.money=80;}),before=g.getState();assert.equal(S.featureUnlocked(before,'tv'),allowed);const result=g.act('purchase',{id:'tv'});assert.equal(result.ok,allowed);if(!allowed)assert.deepEqual(g.getState(),before);else {assert.equal(g.getState().money,0);assert.equal(g.forecast(2).length,2);}
 }
 const g=raw(s=>{s.day=3;s.honorLevel=4;s.money=110;});ok(g,'purchase',{id:'board'});ok(g,'purchase',{id:'tv'});assert.equal(g.getState().money,0);assert.equal(g.forecast(2).length,2);
});
test('缺钱、重复购买和对看板维护升级的无效请求均不改变资源',()=>{
 const poor=raw(s=>{s.day=3;s.money=29;}),before=poor.getState();assert.equal(poor.act('purchase',{id:'board'}).ok,false);assert.deepEqual(poor.getState(),before);
 const g=raw(s=>{s.day=3;s.money=100;});ok(g,'purchase',{id:'board'});const saved=g.getState();for(const [type,payload]of [['purchase',{id:'board'}],['upgrade',{id:'board'}],['maintain',{id:'board'}]]){assert.equal(g.act(type,payload).ok,false);assert.deepEqual(g.getState(),saved);}assert.deepEqual(S.maintenanceOptions(saved,'board'),[]);
});
test('第三天日初只通知一次开放购买，不自动赠送或扣钱，查询不改变状态',()=>{
 const g=raw(s=>{s.day=2;s.slot=4;s.money=123;}),report=ok(g,'overnight');assert.equal(g.getState().day,3);assert.equal(S.featureUnlocked(g.getState(),'board'),true);assert.equal(g.getState().owned.board,false);assert.equal(report.notices.filter(t=>t.includes('信息看板已开放购买')).length,1);const saved=g.getState();g.forecast();g.preview();assert.deepEqual(g.getState(),saved);const loaded=S.createGame({state:saved});ok(loaded,'wait');assert.equal(loaded.getState().journal.filter(row=>row.type==='feature'&&row.text.includes('信息看板已开放购买')).length,1);
});
test('旧v8保留电视购买记录，补看板未购买，先补购看板后恢复预告且不再收电视费',()=>{
 const old=raw(s=>{s.day=3;s.honorLevel=4;s.owned.tv=true;s.money=30;}).getState();delete old.owned.board;const original=structuredClone(old),g=S.createGame({state:old});assert.equal(g.getState().owned.tv,true);assert.equal(g.getState().owned.board,false);assert.deepEqual(g.forecast(2),[]);ok(g,'purchase',{id:'board'});assert.equal(g.getState().money,0);assert.equal(g.getState().owned.tv,true);assert.equal(g.forecast(2).length,2);assert.deepEqual(old,original);
});
test('GM解锁及升满包含看板，旧GM档补齐看板，关闭GM后恢复第三天限制',()=>{
 for(const type of ['gm-unlock-all','gm-max-all']){const g=raw();ok(g,type);assert.equal(g.getState().owned.board,true);assert.equal(S.featureUnlocked(g.getState(),'board'),true);assert.equal(g.getState().money,0);ok(g,'gm-disable');assert.equal(g.getState().owned.board,true);assert.equal(S.featureUnlocked(g.getState(),'board'),false);assert.equal(S.featureUnlocked(g.getState(),'tv'),false);}
 const old=raw(s=>{s.gmUnlocked=true;s.owned.tv=true;}).getState();delete old.owned.board;const loaded=S.createGame({state:old}).getState();assert.equal(loaded.owned.board,true);assert.equal(loaded.gmUnlocked,true);
});
test('看板购买状态刷新保留，非法类型不能作为有效购买记录',()=>{
 const g=raw(s=>{s.day=3;s.money=30;});ok(g,'purchase',{id:'board'});assert.deepEqual(S.createGame({state:g.getState()}).getState(),g.getState());for(const value of ['yes',0,null]){const s=g.getState();s.owned.board=value;assert.throws(()=>S.createGame({state:s}),/购买状态/);}
});
test('三条实际零金币经营路径均先买看板再买电视，仍能购齐设施和到达6级',()=>{
 const {purchasePlaythrough}=require('./purchase-playthrough.cjs');for(const seed of [12112026,12345,1000]){const {actions,state}=purchasePlaythrough(seed,{targetHonor:220}),board=actions.findIndex(a=>a.type==='purchase'&&a.payload.id==='board'),tv=actions.findIndex(a=>a.type==='purchase'&&a.payload.id==='tv');assert.ok(board>=0&&tv>board);assert.equal(state.honorLevel,6);assert.equal(state.gmUnlocked,false);assert.ok(Object.values(state.owned).every(Boolean));}
});
