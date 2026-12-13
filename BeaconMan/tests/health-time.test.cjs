const {test}=require('node:test');
const assert=require('node:assert/strict');
const S=require('../src/simulation.js');
const {establishedGame}=require('./fixtures.cjs');
function fixture(change){const s=establishedGame({seed:12345}).getState();change?.(s);return establishedGame({state:s});}
function ok(g,type,payload){const r=g.act(type,payload);assert.equal(r.ok,true,r.error);return r;}

test('同一时段跨设施连续工作仍降档；查询、贸易和重载不打断',()=>{
 let g=fixture(s=>{s.slot=2;s.money=200;});ok(g,'maintain',{id:'wall'});g.forecast();g.preview();g.merchant();
 ok(g,'trade',{order:{wood:1}});g=establishedGame({state:g.getState()});ok(g,'fish');
 const s=g.getState();assert.equal(s.health,2);assert.equal(s.stamina,2);assert.equal(s.slot,2);assert.equal(s.history.length,0);
 g.forecast();g.preview();g.merchant();ok(g,'trade',{order:{wood:1}});const before=g.getState();assert.equal(g.act('eat',{food:'missing'}).ok,false);assert.deepEqual(g.getState(),before);g=establishedGame({state:g.getState()});ok(g,'fish');assert.equal(g.getState().health,3);assert.equal(g.getState().workStreak,3);
});
test('成功进食、饮水和推进时段都打断连续消耗；失败进食不打断',()=>{
 for(const type of ['eat','water','wait']){
  const g=fixture();ok(g,'fish');ok(g,type);ok(g,'maintain',{id:'wall'});assert.equal(g.getState().health,1,type);
 }
 const g=fixture(s=>{s.inventory.food3=0;});ok(g,'fish');const before=g.getState();assert.equal(g.act('eat',{food:'food3'}).ok,false);assert.deepEqual(g.getState(),before);ok(g,'maintain',{id:'wall'});assert.equal(g.getState().health,2);
});
test('连续消耗第二点起每次继续工作都降档，第三次累计降两档且不能第四次工作',()=>{
 let g=fixture();ok(g,'fish');assert.equal(g.getState().health,1);assert.equal(g.getState().workStreak,1);ok(g,'fish');assert.equal(g.getState().health,2);assert.equal(g.getState().workStreak,2);
 const saved=g.getState();g=establishedGame({state:saved});assert.deepEqual(g.getState(),saved);const r=ok(g,'fish');assert.equal(g.getState().health,3);assert.equal(g.getState().stamina,1);assert.equal(g.getState().workStreak,3);assert.match(r.notices.join(''),/连续消耗3点体力/);
 const stopped=g.getState();assert.equal(g.act('fish').ok,false);assert.deepEqual(g.getState(),stopped);assert.deepEqual(establishedGame({state:stopped}).getState(),stopped);
});
test('连续消耗第二或第三点与体力用光同时发生，只降一档',()=>{
 for(const n of [2,3]){const g=fixture(s=>{s.stamina=n;});let r;for(let i=0;i<n;i++)r=ok(g,'fish');assert.equal(g.getState().health,n);assert.equal(g.getState().stamina,0);assert.equal(g.getState().workStreak,n);assert.equal(r.notices.filter(t=>t.includes('→')).length,1);assert.ok(r.notices.some(t=>t.includes('连续消耗'+n+'点体力、体力用光')));}
});
test('已连续消耗两点后，进食、饮水、推进及休息仍能打断后续连降',()=>{
 for(const type of ['eat','water','wait','nap','overnight']){const g=fixture();ok(g,'fish');ok(g,'fish');assert.equal(g.getState().workStreak,2);ok(g,type);assert.equal(g.getState().workStreak,0,type);const health=g.getState().health;ok(g,'fish');assert.equal(g.getState().health,health,type);assert.equal(g.getState().workStreak,1,type);}
});
test('连续消耗可通过有成本的安排规避，不是同一时段累计两点必降',()=>{
 const g=fixture();ok(g,'fish');ok(g,'eat');ok(g,'fish');assert.equal(g.getState().health,1);assert.equal(g.getState().slot,0);ok(g,'wait');ok(g,'fish');ok(g,'water');ok(g,'fish');assert.equal(g.getState().health,1);
});
test('食物与清水共用每时段一次机会，清水另限每日一次，持续食物也占用',()=>{
 let g=fixture(s=>{s.stamina=1;});ok(g,'eat');g=establishedGame({state:g.getState()});const before=g.getState();assert.equal(g.act('eat',{food:'food2'}).ok,false);assert.deepEqual(g.getState(),before);
 assert.equal(g.act('water').ok,false);assert.equal(g.getState().waterUsed,false);ok(g,'wait');ok(g,'water');assert.equal(g.getState().foodUsed,true);assert.equal(g.getState().waterUsed,true);assert.equal(g.act('eat').ok,false);ok(g,'wait');assert.equal(g.getState().foodUsed,false);ok(g,'eat',{food:'foodSlow'});assert.equal(g.getState().foodUsed,true);assert.equal(g.act('water').ok,false);assert.equal(g.act('eat').ok,false);
});
test('吃满体力失败不浪费食物机会，也不重置连续工作记录',()=>{
 const g=fixture(s=>{s.workStreak=1;});const before=g.getState();assert.equal(g.act('eat').ok,false);assert.deepEqual(g.getState(),before);assert.equal(g.getState().foodUsed,false);
});
test('精力充沛只免下一次成功工作体力，材料仍足额扣除',()=>{
 const g=fixture(s=>{s.health=0;s.stamina=0;});const before=g.getState();assert.equal(g.act('maintain',{id:'control',material:'wire3'}).ok,false);assert.deepEqual(g.getState(),before);
 ok(g,'maintain',{id:'wall'});const s=g.getState();assert.equal(s.stamina,0);assert.equal(s.health,1);assert.equal(s.inventory.pigment1,0);assert.equal(s.facilities.wall.condition,83);assert.equal(s.slot,0);assert.equal(g.act('fish').ok,false);
});
test('升级、换色、钓鱼、两档打捞都可以消耗精力充沛的一次机会',()=>{
 for(const [type,payload]of [['upgrade',{id:'wall'}],['color',{color:'red'}],['fish',{}],['salvage',{}],['salvage',{difficulty:'deep'}]]){
  const g=fixture(s=>{s.money=1000;s.health=0;});const result=ok(g,type,payload);assert.equal(g.getState().stamina,4,type);assert.equal(g.getState().health,result.deepHealthRisk?.triggered?2:1,type);ok(g,'fish');assert.equal(g.getState().stamina,3,type);
 }
});
test('危险打捞空手而归也使用一次工作机会',()=>{
 let found=false;for(let seed=1;seed<100&&!found;seed++){
  const s=establishedGame({seed:Math.imul(seed,2654435761)>>>0}).getState();s.health=0;s.weather='typhoon';const g=establishedGame({state:s}),r=ok(g,'salvage',{difficulty:'deep'});
  if(!Object.keys(r.loot).length){found=true;assert.equal(g.getState().health,1);assert.equal(g.getState().stamina,4);assert.equal(g.getState().slot,0);}
 }assert.equal(found,true);
});
test('急需休息时工作、等待、小憩和进食均不执行，睡眠可解除锁定',()=>{
 for(const slot of [0,4,5,7]){
  const g=fixture(s=>{s.slot=slot;s.health=3;s.stamina=2;});const before=g.getState();
  for(const type of ['fish','wait','nap','eat','water','watch']){assert.equal(g.act(type).ok,false);assert.deepEqual(g.getState(),before);}
  ok(g,'overnight');assert.equal(g.getState().health,2);assert.equal(g.getState().stamina,4);assert.equal(g.getState().day,2);assert.equal(g.getState().slot,slot>=5?2:0);assert.equal(S.canWork(g.getState()),true);
 }
});
test('傍晚睡觉与继续深夜互斥，熬夜仅在次日醒来时扣一档',()=>{
 const sleep=fixture(s=>{s.slot=4;});ok(sleep,'overnight');assert.equal(sleep.getState().health,0);assert.equal(sleep.getState().slot,0);
 let late=fixture(s=>{s.slot=4;});ok(late,'wait');assert.equal(late.getState().health,1);assert.equal(late.getState().nightPenaltyPending,true);assert.equal(late.getState().slot,5);late=establishedGame({state:late.getState()});ok(late,'fish');ok(late,'wait');assert.equal(late.getState().health,1);ok(late,'overnight');assert.equal(late.getState().slot,2);assert.equal(late.getState().health,2);
});

test('进入深夜及正常工作不提前触发疲惫风险，熬夜健康记录只发生在醒来时',()=>{
 const g=fixture(s=>{s.slot=4;});const before=g.getState();ok(g,'wait');assert.equal(g.getState().health,1);assert.equal(g.getState().seed,before.seed);
 const r=ok(g,'fish');assert.equal(r.workFailed,false);assert.equal(g.getState().health,1);assert.equal(g.getState().slot,5);
 assert.ok(!g.getState().journal.some(row=>row.type==='health'&&row.text.includes('熬夜')));
 const sleep=ok(g,'overnight');assert.equal(g.getState().health,2);assert.equal(sleep.notices.filter(t=>t.includes('熬夜（醒来结算）')).length,1);
 const log=g.getState().journal.find(row=>row.type==='health'&&row.text.includes('熬夜'));assert.equal(log.day,2);assert.equal(log.slot,2);
});

test('睡觉、值守、深夜小憩及活动到天亮均只在次日下午1扣一次熬夜健康',()=>{
 for(const slot of [5,6,7])for(const type of ['overnight','watch','nap','wait']){
  const g=fixture(s=>{s.slot=4;});ok(g,'wait');while(g.getState().slot<slot)ok(g,'wait');
  assert.equal(g.getState().health,1);assert.equal(g.getState().nightPenaltyPending,true);
  let report;if(type==='wait'){while(g.getState().day===1){report=ok(g,'wait');if(g.getState().day===1)assert.equal(g.getState().health,1);}}else report=ok(g,type);
  const s=g.getState();assert.equal(s.day,2,type);assert.equal(s.slot,2,type);assert.equal(s.health,2,type);assert.equal(s.nightPenaltyPending,false);assert.equal(s.nightWorked,false);assert.equal(report.notices.filter(t=>t.includes('熬夜（醒来结算）')).length,1);
  const loaded=establishedGame({state:s});ok(loaded,'wait');assert.equal(loaded.getState().health,2);assert.equal(loaded.getState().nightPenaltyPending,false);
 }
});

test('夜间连续消耗与用光体力仍立即降档，完整睡眠脱离急需休息的原规则保留',()=>{
 const g=fixture(s=>{s.slot=4;s.stamina=1;});ok(g,'wait');assert.equal(g.getState().health,1);ok(g,'fish');assert.equal(g.getState().health,2);assert.equal(g.getState().stamina,0);assert.equal(g.getState().nightPenaltyPending,true);ok(g,'overnight');assert.equal(g.getState().health,2);assert.equal(g.getState().nightPenaltyPending,false);
 const tired=fixture(s=>{s.slot=4;s.health=2;});ok(tired,'wait');assert.equal(tired.getState().health,2);assert.equal(tired.act('nap').ok,true);assert.equal(tired.getState().health,3);assert.equal(tired.act('fish').ok,false);ok(tired,'overnight');assert.equal(tired.getState().health,2);
});

test('熬夜待结算随存档保留，刷新不提前降档，醒来结清后不再追扣',()=>{
 let g=fixture(s=>{s.slot=4;});ok(g,'wait');const saved=g.getState();g=establishedGame({state:saved});assert.deepEqual(g.getState(),saved);assert.equal(g.getState().health,1);assert.equal(g.getState().nightPenaltyPending,true);g.forecast();g.preview();assert.deepEqual(g.getState(),saved);ok(g,'nap');assert.equal(g.getState().health,2);g=establishedGame({state:g.getState()});ok(g,'overnight');assert.equal(g.getState().health,1);assert.equal(g.getState().nightPenaltyPending,false);
});

test('旧存档缺少待结算字段时按已扣过熬夜处理，后续新的一夜使用延后结算',()=>{
 const old=fixture(s=>{s.slot=6;s.health=1;}).getState();delete old.nightPenaltyPending;const original=JSON.stringify(old),g=establishedGame({state:old});assert.equal(g.getState().nightPenaltyPending,false);ok(g,'nap');assert.equal(g.getState().health,1);assert.equal(JSON.stringify(old),original);
 while(g.getState().slot<4)ok(g,'wait');ok(g,'wait');assert.equal(g.getState().health,1);assert.equal(g.getState().nightPenaltyPending,true);ok(g,'overnight');assert.equal(g.getState().health,2);
});

test('熬夜待结算字段拒绝非法类型及无熬夜记录的孤立标记',()=>{
 for(const value of [null,0,1,'true']){const s=establishedGame().getState();s.nightPenaltyPending=value;assert.throws(()=>establishedGame({state:s}),/熬夜待结算/);}
 const s=establishedGame().getState();s.nightPenaltyPending=true;assert.throws(()=>establishedGame({state:s}),/熬夜待结算/);
});
test('白天小憩两格各结算一次，健康提升一档，精力充沛封顶',()=>{
 for(const health of [0,1,2]){
  const g=fixture(s=>{s.stamina=1;s.health=health;s.foodUsed=true;s.workStreak=1;});const r=ok(g,'nap'),s=g.getState();
  assert.deepEqual(r.passedSlots,[{day:1,slot:0},{day:1,slot:1}]);assert.equal(s.health,Math.max(0,health-1));assert.equal(s.stamina,3);assert.equal(s.foodUsed,false);assert.equal(s.workStreak,0);assert.equal(r.voyages.length,1);
 }
});
test('下午2及傍晚小憩跨过傍晚会判熬夜；两格代价与收益均生效',()=>{
 for(const slot of [3,4]){const g=fixture(s=>{s.slot=slot;s.stamina=1;});const r=ok(g,'nap');assert.equal(g.getState().slot,slot+2);assert.equal(g.getState().nightWorked,true);assert.equal(g.getState().health,0);assert.equal(g.getState().nightPenaltyPending,true);assert.equal(g.getState().stamina,3);assert.equal(r.passedSlots.length,2);ok(g,'overnight');assert.equal(g.getState().slot,2);assert.equal(g.getState().health,1);}
});
test('三个深夜时段小憩均在次日下午1醒来，恢复2点封顶4，醒来结算熬夜降档',()=>{
 for(const slot of [5,6,7])for(const stamina of [0,1,2,3,4])for(const health of [0,1,2]){
  const g=fixture(s=>{s.slot=slot;s.stamina=stamina;s.health=health;});const r=ok(g,'nap'),s=g.getState();assert.equal(s.day,2);assert.equal(s.slot,2);assert.equal(s.stamina,Math.min(4,stamina+2));assert.equal(s.health,Math.min(3,health+1));assert.equal(s.nightPenaltyPending,false);assert.equal(r.dailyDecay.length,1);assert.equal(r.passedSlots.length,8-slot+2);assert.equal(new Set(r.passedSlots.map(v=>v.day+'-'+v.slot)).size,r.passedSlots.length);
 }
});
test('深夜小憩结算次日上午船只，下午1航次仍等待玩家结束时段',()=>{
 const g=fixture(s=>{s.slot=7;});const r=ok(g,'nap');assert.ok(r.voyages.some(v=>v.day===2&&v.slot===0));assert.ok(!r.voyages.some(v=>v.day===2&&v.slot===2));const next=ok(g,'wait');assert.ok(next.voyages.some(v=>v.day===2&&v.slot===2));
});
test('v5迁移保留财产、当日船期与原对象，新增状态默认正常；旧零体力不自动推进',()=>{
 const s=establishedGame().getState();s.version=5;s.slot=5;s.stamina=0;s.money=321;s.waterUsed=true;delete s.health;delete s.foodUsed;delete s.workStreak;delete s.nightWorked;
 const raw=JSON.stringify(s),g=establishedGame({state:s}),out=g.getState();assert.equal(out.version,8);assert.equal(out.health,1);assert.equal(out.stamina,0);assert.equal(out.slot,5);assert.equal(out.nightWorked,true);assert.equal(out.money,321);assert.equal(out.waterUsed,true);assert.deepEqual(out.schedule,s.schedule);assert.equal(JSON.stringify(s),raw);assert.equal(g.act('fish').ok,false);ok(g,'nap');assert.equal(g.getState().stamina,2);
});
test('新健康、连做次数与进食机会字段拒绝非法存档',()=>{
 for(const [key,value]of [['health',-1],['health',4],['health',1.5],['workStreak',5],['workStreak',1.5],['workStreak',-1],['foodUsed','yes']]){
  const s=establishedGame().getState();s[key]=value;assert.throws(()=>establishedGame({state:s}),/健康或时段/);
 }
});

test('喝水后不能吃任意食物，吃任意食物后也不能喝水，失败不耗每日饮水次数',()=>{
 for(const food of Object.keys(S.FOODS)){
  let g=fixture(s=>{s.stamina=0;s.inventory[food]=1;});ok(g,'water');g=establishedGame({state:g.getState()});const before=g.getState();assert.equal(g.act('eat',{food}).ok,false);assert.deepEqual(g.getState(),before);ok(g,'wait');ok(g,'eat',{food});
  g=fixture(s=>{s.stamina=0;s.inventory[food]=1;});ok(g,'eat',{food});const ate=g.getState();assert.equal(g.act('water').ok,false);assert.deepEqual(g.getState(),ate);assert.equal(g.getState().waterUsed,false);
 }
});
test('满体力饮水失败不占用时段进食机会；持续食物仍可使用',()=>{
 const g=fixture(),before=g.getState();assert.equal(g.act('water').ok,false);assert.deepEqual(g.getState(),before);ok(g,'eat',{food:'foodSlow'});assert.equal(g.getState().foodUsed,true);assert.equal(g.getState().waterUsed,false);
});
test('疲惫失败覆盖全部常规工作，只扣体力，材料、设施、灯色和收获均不变',()=>{
 for(const [type,payload]of [['maintain',{id:'lens'}],['maintain',{id:'control'}],['maintain',{id:'wall'}],['maintain',{id:'generator'}],['upgrade',{id:'wall'}],['color',{color:'red'}],['fish',{}],['salvage',{}],['salvage',{difficulty:'deep'}]]){
  const g=fixture(s=>{s.money=1000;s.health=2;s.stamina=3;s.foodEffect={active:true,elapsed:1};}),before=g.getState(),r=ok(g,type,payload),after=g.getState();
  assert.equal(r.workFailed,true,type);assert.match(r.title,/疲惫.*失败/);assert.match(r.notices.join(''),/消耗1点体力.*工作未完成.*材料不消耗/);
  assert.equal(after.stamina,2,type);assert.equal(after.workStreak,1);assert.equal(after.health,2);assert.equal(after.slot,before.slot);assert.equal(after.day,before.day);assert.equal(after.money,before.money);
  assert.deepEqual(after.inventory,before.inventory);assert.deepEqual(after.facilities,before.facilities);assert.equal(after.color,before.color);assert.deepEqual(after.foodEffect,before.foodEffect);assert.deepEqual(after.history,before.history);assert.deepEqual(r.passedSlots,[]);assert.deepEqual(r.voyages,[]);assert.equal(r.loot,null);assert.notEqual(after.seed,before.seed);
 }
});
test('疲惫维护蓝紫材料失败也不扣料，成功时仍按本档固定份数消耗',()=>{
 for(const [material,quantity,recovery]of [['metal1',5,15],['metal2',3,20],['metal3',2,30]]){
  for(const [seed,failed]of [[12345,true],[1000,false]]){
   const g=fixture(s=>{s.seed=seed;s.health=2;s.facilities.generator={level:3,condition:50};s.inventory[material]=quantity;}),r=ok(g,'maintain',{id:'generator',material});
   assert.equal(r.workFailed,failed);assert.equal(g.getState().stamina,3);assert.equal(g.getState().inventory[material],failed?quantity:0);assert.equal(g.getState().facilities.generator.condition,failed?50:50+recovery);
  }
 }
});
test('疲惫时不符合工作条件的请求不抽失败、不扣体力且不改变随机种子',()=>{
 for(const [type,payload,change]of [['maintain',{id:'lens'},s=>s.inventory.glass1=4],['upgrade',{id:'lens'},s=>s.inventory.plastic1=0],['color',{color:'white'},()=>{}],['fish',{},s=>s.stamina=0]]){
  const g=fixture(s=>{s.health=2;change(s);}),before=g.getState();assert.equal(g.act(type,payload).ok,false);assert.deepEqual(g.getState(),before);
 }
});
test('按工作开始时健康判定；正常降到疲惫的当次工作成功，下一次才有失败风险',()=>{
 const g=fixture();ok(g,'maintain',{id:'wall'});const r=ok(g,'maintain',{id:'lens'});assert.equal(r.workFailed,false);assert.equal(g.getState().health,2);assert.equal(g.getState().seed,12345);assert.equal(g.getState().facilities.lens.condition,99);const failed=ok(g,'maintain',{id:'control'});assert.equal(failed.workFailed,true);assert.equal(g.getState().facilities.control.condition,88);assert.equal(g.getState().health,3);assert.equal(g.getState().workStreak,3);
 for(const health of [0,1]){const normal=fixture(s=>{s.money=1000;s.health=health;});const r=ok(normal,'upgrade',{id:'wall'});assert.equal(r.workFailed,false);assert.equal(normal.getState().facilities.wall.level,2);assert.equal(normal.getState().seed,12345);}
});
test('疲惫失败仍累计实际消耗；用光体力与连续2点同时触发时只降一档',()=>{
 const g=fixture(s=>{s.health=2;s.stamina=1;s.workStreak=1;}),r=ok(g,'maintain',{id:'lens'});assert.equal(r.workFailed,true);assert.equal(r.exhausted,true);assert.equal(g.getState().stamina,0);assert.equal(g.getState().health,3);assert.equal(r.notices.filter(t=>t.includes('→')).length,1);assert.equal(g.getState().facilities.lens.condition,84);assert.equal(g.act('nap').ok,false);ok(g,'overnight');assert.equal(g.getState().health,2);
});
test('疲惫失败结果及随机进度随存档保留；不会重置体力或重抽已经执行的工作',()=>{
 let g=fixture(s=>{s.health=2;});ok(g,'maintain',{id:'lens'});const saved=g.getState(),copy=establishedGame({state:saved});g=establishedGame({state:saved});assert.deepEqual(g.getState(),saved);assert.deepEqual(ok(g,'maintain',{id:'wall'}),ok(copy,'maintain',{id:'wall'}));assert.deepEqual(g.getState(),copy.getState());assert.equal(g.getState().stamina,2);
});
test('疲惫工作失败率为30%，大量独立种子样本同时覆盖成功与失败',()=>{
 assert.equal(S.CONFIG.tiredFailureChance,.3);let failed=0;const samples=2500;
 for(let i=1;i<=samples;i++){
  const g=fixture(s=>{s.seed=Math.imul(i,2654435761)>>>0;s.health=2;}),r=ok(g,'maintain',{id:'wall'});failed+=Number(r.workFailed);assert.equal(g.getState().stamina,3);
 }
 assert.ok(Math.abs(failed/samples-.3)<.015,'observed failure rate '+failed/samples);
});
