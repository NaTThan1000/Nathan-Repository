const {test}=require('node:test'),assert=require('node:assert/strict'),S=require('../src/simulation.js');
const {establishedGame}=require('./fixtures.cjs');
function risky(change){const s=establishedGame({seed:12345}).getState();s.day=10;change?.(s);return s;}
function sample(predicate,change){for(let seed=1;seed<10000;seed++){const state=risky(s=>{s.seed=seed*104729;change?.(s);}),g=S.createGame({state}),report=g.act('salvage',{difficulty:'deep'});if(predicate(report,g.getState(),state))return {state,report,after:g.getState()};}throw Error('找不到样例');}
test('3级开放透镜发电与傍晚，4级开放电视和设施3级，船只总数不绑定荣誉',()=>{
 for(let level=1;level<=6;level++){const s=S.createGame().getState();s.day=20;s.honorLevel=level;s.owned.board=true;assert.equal(S.featureUnlocked(s,'lens'),level>=3);assert.equal(S.featureUnlocked(s,'generator'),level>=3);assert.equal(S.featureUnlocked(s,'tv'),level>=4);assert.equal(S.facilityLevelCap(s),[1,2,2,3,3,4][level-1]);const ships=S.scheduleFor(20,level,'clear',12345);assert.equal(ships.length,S.scheduleFor(20,1,'clear',12345).length);assert.equal(ships.some(v=>v.slot===4),level>=3);assert.ok(ships.every(v=>v.slot<(level<3?4:level<5?5:8)));}
});
test('当天船期在荣誉晋级、工作、查询和重新载入后保持不变，结算只使用预定船',()=>{
 let g=S.createGame({seed:12345});const initial=g.getState();initial.honor=29;initial.honorLevel=2;initial.facilities.wall.condition=100;g=S.createGame({state:initial});const schedule=g.getState().schedule;const one=g.act('wait');assert.equal(g.getState().honorLevel,3);assert.deepEqual(g.getState().schedule,schedule);g.preview();g.forecast(2);g.act('fish');assert.deepEqual(g.getState().schedule,schedule);g=S.createGame({state:g.getState()});assert.deepEqual(g.getState().schedule,schedule);for(const v of one.voyages)assert.deepEqual([v.id,v.slot,v.base],[schedule.find(s=>s.id===v.id).id,schedule.find(s=>s.id===v.id).slot,schedule.find(s=>s.id===v.id).base]);
});
test('危险打捞健康风险独立为50%，含空手；完成结果与种子随存档保留',()=>{
 let triggered=0;for(let i=1;i<=2000;i++){const s=risky(s=>s.seed=Math.imul(i,2654435761)>>>0),g=S.createGame({state:s}),r=g.act('salvage',{difficulty:'deep'});assert.equal(r.workFailed,false);assert.ok(r.deepHealthRisk);if(r.deepHealthRisk.triggered)triggered++;assert.equal(g.getState().health,r.deepHealthRisk.triggered?2:1);assert.equal(g.getState().stamina,3);assert.deepEqual(S.createGame({state:g.getState()}).getState(),g.getState());}assert.ok(triggered>900&&triggered<1100,String(triggered));
 const empty=sample(r=>Object.keys(r.loot).length===0&&r.deepHealthRisk.triggered,s=>s.weather='typhoon');assert.equal(empty.after.health,2);assert.deepEqual(empty.after.inventory,empty.state.inventory);
});
test('疲惫未完成和无效请求不判定危险风险，只有其他工作原有的健康规则',()=>{
 const failed=sample(r=>r.workFailed,s=>s.health=2);assert.equal(failed.report.deepHealthRisk,undefined);assert.deepEqual(failed.after.inventory,failed.state.inventory);assert.equal(failed.after.health,2);const g=S.createGame({state:failed.state}),safe=g.act('salvage',{difficulty:'safe'});assert.equal(safe.workFailed,true);assert.equal(g.getState().seed,failed.after.seed);
 const stopped=S.createGame({state:risky(s=>s.health=3)}),before=stopped.getState();assert.equal(stopped.act('salvage',{difficulty:'deep'}).ok,false);assert.deepEqual(stopped.getState(),before);
});
test('危险风险与连续工作或体力耗尽可再降一档，最低状态封底',()=>{
 for(const change of [s=>s.workStreak=1,s=>s.stamina=1]){const hit=sample(r=>r.deepHealthRisk?.triggered,change);assert.equal(hit.report.deepHealthRisk.before,2);assert.equal(hit.after.health,3);assert.equal(hit.after.journal.filter(e=>e.type==='health').length,2);}
 const capped=sample(r=>!r.workFailed&&r.deepHealthRisk?.triggered,s=>{s.health=2;s.stamina=1;});assert.equal(capped.after.health,3);
});
test('精力充沛仍免体力，先使用一次性状态后再独立结算危险风险',()=>{
 const hit=sample(r=>r.deepHealthRisk?.triggered,s=>{s.health=0;s.stamina=0;});assert.equal(hit.after.stamina,0);assert.equal(hit.report.deepHealthRisk.before,1);assert.equal(hit.after.health,2);assert.equal(hit.after.workStreak,0);
});
