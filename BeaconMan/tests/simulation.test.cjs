const {test}=require('node:test');
const assert=require('node:assert/strict');
const S=require('../src/simulation.js');
function fixture(change){const state=S.createGame().getState();change(state);return S.createGame({state});}
function ok(game,type,payload){const r=game.act(type,payload);assert.equal(r.ok,true,r.error);return r;}

test('一天八格；开局投入当日燃料，普通行动不重复扣除',()=>{
  const game=S.createGame();assert.equal(S.SLOTS.length,8);
  assert.equal(game.getState().inventory.fuel,2);assert.equal(game.getState().fuelPaid,true);
  ok(game,'wait');ok(game,'nap');assert.equal(game.getState().slot,2);assert.equal(game.getState().inventory.fuel,2);
});
test('维护先于同格通航，状态只在日界衰减',()=>{
  const game=S.createGame();const before=game.getState();
  const report=ok(game,'maintain',{id:'wall'});
  assert.equal(report.voyages[0].score,110);assert.equal(report.voyages[0].money,30);
  assert.equal(game.getState().facilities.wall.condition,100);
  assert.equal(game.getState().facilities.lens.condition,before.facilities.lens.condition);
});
test('喝水吃饭免费，喝水每日一次，满体力不浪费物资',()=>{
  const game=fixture(s=>{s.stamina=2;});ok(game,'water');assert.equal(game.getState().slot,0);
  const state=game.getState();assert.equal(game.act('water').ok,false);assert.deepEqual(game.getState(),state);
  ok(game,'eat');assert.equal(game.getState().slot,0);assert.equal(game.getState().stamina,4);
  const food=game.getState().inventory.food1;assert.equal(game.act('eat').ok,false);assert.equal(game.getState().inventory.food1,food);
});
test('查看预告和预评分不推进时间、不刷新随机种子',()=>{
  const game=S.createGame(),before=game.getState();
  for(let i=0;i<5;i++){game.forecast();game.preview();game.merchant();}
  assert.deepEqual(game.getState(),before);
});
test('整张买卖订单只耗一格、不耗体力，失败交易不改变任何状态',()=>{
  const game=fixture(s=>{s.slot=1;s.money=100;});const before=game.getState();
  ok(game,'trade',{order:{fuel:2,food1:1,wood:-2}});const after=game.getState();
  assert.equal(after.slot,2);assert.equal(after.stamina,before.stamina);assert.equal(after.money,62);
  assert.equal(after.inventory.fuel,before.inventory.fuel+2);assert.equal(after.inventory.wood,before.inventory.wood-2);
  const snapshot=game.getState();assert.equal(game.act('trade',{order:{fuel:1000}}).ok,false);assert.deepEqual(game.getState(),snapshot);
});
test('缺燃料可分次补足；当天只投入一次，不足时不扣半份',()=>{
  const game=fixture(s=>{s.slot=1;s.fuelPaid=false;s.inventory.fuel=0;s.money=100;});
  ok(game,'trade',{order:{fuel:1}});assert.equal(game.getState().fuelPaid,false);assert.equal(game.getState().inventory.fuel,1);
  ok(game,'trade',{order:{fuel:1}});assert.equal(game.getState().fuelPaid,true);assert.equal(game.getState().inventory.fuel,0);
  ok(game,'trade',{order:{fuel:1}});assert.equal(game.getState().inventory.fuel,1);
});
test('傍晚使用照明规则；交易补燃料先于同格通航生效',()=>{
  const game=fixture(s=>{s.day=3;s.weather='fog';s.slot=4;s.unlocks.specialTrade=true;s.fuelPaid=false;s.inventory.fuel=0;s.money=100;s.color=S.scheduleFor(3,false).find(v=>v.slot===4).color;s.schedule=S.scheduleFor(3,false);});
  const report=ok(game,'trade',{order:{fuel:2}});assert.equal(report.voyages[0].light,true);
  assert.ok(report.voyages[0].score>35);assert.equal(game.getState().fuelPaid,true);
});
test('正常过夜自动结算余夜，次日上午1起床并只结算一次日耗',()=>{
  const game=fixture(s=>{s.slot=5;s.stamina=1;s.waterUsed=true;});
  const report=ok(game,'overnight'),after=game.getState();
  assert.equal(after.day,2);assert.equal(after.slot,0);assert.equal(after.stamina,4);assert.equal(after.waterUsed,false);
  assert.equal(after.inventory.fuel,0);assert.equal(after.facilities.lens.condition,81);
  assert.deepEqual(report.passedSlots.map(v=>v.slot),[5,6,7]);
  assert.ok(report.voyages.every(v=>v.day===1));
});
test('普通深夜工作可逐格继续，天亮后强制补觉至次日下午2',()=>{
  const game=fixture(s=>{s.slot=5;s.stamina=4;});
  ok(game,'salvage');assert.equal(game.getState().slot,6);ok(game,'salvage');assert.equal(game.getState().slot,7);
  const r=ok(game,'salvage');assert.equal(game.getState().day,2);assert.equal(game.getState().slot,3);assert.equal(game.getState().stamina,4);assert.equal(r.rested,true);assert.equal(r.wakeReason,'night');assert.equal(game.getState().nightWorked,false);
  assert.deepEqual(r.passedSlots,[{day:1,slot:7},{day:2,slot:0},{day:2,slot:1},{day:2,slot:2}]);
});
test('深夜3维修先影响当格，随后才发生次日衰减',()=>{
  const game=fixture(s=>{s.slot=7;s.facilities.lens.condition=20;s.color=s.schedule.find(v=>v.slot===7).color;});
  const report=ok(game,'maintain',{id:'lens'});const voyage=report.voyages.find(v=>v.day===1);
  assert.ok(voyage.terms.some(t=>t.name==='透镜状态 100%'));
  assert.equal(game.getState().facilities.lens.condition,97);assert.equal(game.getState().slot,3);
});
test('值守占用剩余深夜并匹配每格颜色；同格多船共同受益',()=>{
  const game=fixture(s=>{s.day=2;s.weather='cloudy';s.slot=5;s.schedule=S.scheduleFor(2,false);s.facilities.generator.condition=0;s.fuelPaid=false;s.inventory.fuel=0;s.stamina=4;});
  const report=ok(game,'watch'),night=report.voyages.filter(v=>v.day===2);
  assert.equal(night.length,3);assert.ok(night.every(v=>v.watch));
  assert.ok(night.every(v=>v.terms.some(t=>t.name.startsWith('值守自动匹配')&&t.points===10)));
  assert.equal(game.getState().day,3);assert.equal(game.getState().slot,3);
  assert.deepEqual(report.passedSlots.filter(v=>v.day===2).map(v=>v.slot),[5,6,7]);
});
test('深夜工作后主动睡觉也必须补觉至次日下午2',()=>{
  const game=fixture(s=>{s.slot=5;s.stamina=1;});
  ok(game,'eat');ok(game,'water');assert.equal(game.getState().nightWorked,false);
  ok(game,'salvage');assert.equal(game.getState().nightWorked,true);ok(game,'overnight');assert.equal(game.getState().slot,3);assert.equal(game.getState().day,2);assert.equal(game.getState().stamina,4);
});
test('天气以100分为中心放大优劣，不改变中性表现',()=>{
  for(const [condition,expected]of [[65,100],[100,120],[50,70]]){
    const state=S.createGame().getState();state.facilities.wall.condition=condition;state.weather='storm';
    assert.equal(S.scoreShip(state,state.schedule[0]).score,expected);
  }
});
test('完全停电不能靠透镜升级抵消前置条件；失败不扣已有金钱',()=>{
  const game=fixture(s=>{s.slot=5;s.fuelPaid=false;s.inventory.fuel=0;s.facilities.lens={level:3,condition:100};s.facilities.control={level:3,condition:100};s.honor=1;s.unlocks.specialTrade=true;});
  const before=game.getState(),report=ok(game,'wait');
  assert.ok(report.voyages[0].score<=35);assert.equal(game.getState().money,before.money);
  assert.equal(game.getState().honor,0);assert.equal(game.getState().unlocks.specialTrade,true);
});
test('低风险打捞始终三份补给，全部基础资源都在掉落池中',()=>{
  const seen=new Set();
  for(let seed=1;seed<=240;seed++){
    const game=S.createGame({seed:Math.imul(seed,2654435761)>>>0}),report=ok(game,'salvage',{difficulty:'safe'});
    assert.equal(Object.values(report.loot).reduce((a,b)=>a+b,0),3);Object.keys(report.loot).forEach(k=>seen.add(k));
  }
  assert.deepEqual([...seen].sort(),Object.keys(S.ITEMS).filter(id=>id!=='junk').sort());
});
test('三级荣誉上限、发电站升级日耗与新航次均在正确边界生效',()=>{
  const game=fixture(s=>{s.money=1000;for(const id of Object.keys(s.inventory))s.inventory[id]=100;s.facilities.generator.level=1;});
  const quota=game.getState().fuelQuota;ok(game,'upgrade',{id:'generator'});assert.equal(game.getState().fuelQuota,quota);
  assert.equal(game.act('upgrade',{id:'generator'}).ok,false);
  while(game.getState().slot<5)ok(game,'wait');ok(game,'overnight');assert.equal(game.getState().fuelQuota,1);
});
test('满体力小憩和跳过都能推进；无效操作不会偷走一格',()=>{
  const game=fixture(s=>{s.stamina=4;});ok(game,'nap');assert.equal(game.getState().slot,1);
  const before=game.getState();assert.equal(game.act('maintain',{id:'missing'}).ok,false);assert.deepEqual(game.getState(),before);
  ok(game,'wait');assert.equal(game.getState().slot,2);
});
test('非法存档不会创建负资源或无效时段',()=>{
  const state=S.createGame().getState();state.inventory.food1=-1;assert.throws(()=>S.createGame({state}));
  state.inventory.food1=1;state.slot=8;assert.throws(()=>S.createGame({state}));
});
test('清洗不耗材；完全损坏的透镜需零件修复，修复失败不耗时',()=>{
  const game=fixture(s=>{s.facilities.lens.condition=0;s.inventory.parts=0;});const before=game.getState();
  assert.equal(game.act('maintain',{id:'lens'}).ok,false);assert.deepEqual(game.getState(),before);
  const repaired=fixture(s=>{s.facilities.lens.condition=0;s.inventory.parts=2;});ok(repaired,'maintain',{id:'lens'});
  assert.equal(repaired.getState().inventory.parts,0);assert.equal(repaired.getState().facilities.lens.condition,100);
});
test('前两天默认白光，换色集中在雾夜与风暴；同格多船同色',()=>{
  assert.ok(S.scheduleFor(1,false).filter(v=>v.slot>=4).every(v=>v.color==='white'));
  assert.ok(S.scheduleFor(2,false).filter(v=>v.slot>=4).every(v=>v.color==='white'));
  const fog=S.scheduleFor(3,false);assert.equal(fog.find(v=>v.slot===7).color,'amber');
  assert.equal(S.scheduleFor(4,false).find(v=>v.slot===4).color,'amber');
  assert.ok(S.scheduleFor(4,false).filter(v=>v.slot===5).every(v=>v.color==='red'));
});

test('体力只有四点；维护、修复、升级、配色与两档打捞均只用一点',()=>{
  assert.equal(S.createGame().getState().stamina,4);assert.equal(S.CONFIG.maxStamina,4);
  const actions=[['maintain',{id:'wall'}],['maintain',{id:'lens'},true],['upgrade',{id:'control'}],['color',{color:'red'}],['salvage',{difficulty:'safe'}],['salvage',{difficulty:'deep'}]];
  for(const [type,payload,broken]of actions){
    const game=fixture(s=>{s.money=1000;for(const id of Object.keys(s.inventory))s.inventory[id]=100;if(broken)s.facilities.lens.condition=0;});
    ok(game,type,payload);assert.equal(game.getState().stamina,3,type);
  }
});
test('零体力不能工作；一次整夜值守只需要一点',()=>{
  for(const [type,payload]of [['maintain',{id:'lens'}],['upgrade',{id:'wall'}],['salvage',{difficulty:'deep'}],['color',{color:'red'}],['watch',{}]]){
    const game=fixture(s=>{s.stamina=0;s.slot=5;s.money=1000;});const before=game.getState();
    assert.equal(game.act(type,payload).ok,false);assert.deepEqual(game.getState(),before);
  }
  const watch=fixture(s=>{s.stamina=1;s.slot=5;});ok(watch,'watch');assert.equal(watch.getState().day,2);
});
test('三种即时食物分别恢复一点、两点、三点，不走时间且不超过四点',()=>{
  for(const [id,restore]of [['food1',1],['food2',2],['food3',3]]){
    const game=fixture(s=>{s.stamina=0;s.inventory[id]=1;});ok(game,'eat',{food:id});
    assert.equal(game.getState().stamina,restore);assert.equal(game.getState().slot,0);assert.equal(game.getState().inventory[id],0);
  }
  const capped=fixture(s=>{s.stamina=3;s.inventory.food3=1;});ok(capped,'eat',{food:'food3'});assert.equal(capped.getState().stamina,4);
});
test('持续餐满体力可吃，不立即恢复、不叠加，每两格触发',()=>{
  const game=fixture(s=>{s.stamina=3;s.inventory.foodSlow=2;});ok(game,'eat',{food:'foodSlow'});assert.equal(game.getState().stamina,3);
  const before=game.getState();assert.equal(game.act('eat',{food:'foodSlow'}).ok,false);assert.deepEqual(game.getState(),before);
  ok(game,'maintain',{id:'lens'});assert.equal(game.getState().stamina,2);assert.equal(game.getState().foodEffect.elapsed,1);
  ok(game,'wait');assert.equal(game.getState().stamina,3);ok(game,'salvage');assert.equal(game.getState().stamina,2);ok(game,'wait');assert.equal(game.getState().stamina,3);
  const full=S.createGame();ok(full,'eat',{food:'foodSlow'});assert.equal(full.getState().stamina,4);
});
test('免费查询、进食、喝水不触发持续餐计时；满体力不储存恢复',()=>{
  const game=fixture(s=>{s.stamina=0;});ok(game,'eat',{food:'foodSlow'});ok(game,'wait');
  ok(game,'eat',{food:'food1'});ok(game,'water');game.forecast();assert.equal(game.getState().foodEffect.elapsed,1);assert.equal(game.getState().stamina,2);
  ok(game,'wait');assert.equal(game.getState().stamina,3);
  const full=S.createGame();ok(full,'eat',{food:'foodSlow'});ok(full,'wait');ok(full,'wait');assert.equal(full.getState().stamina,4);
  ok(full,'maintain',{id:'lens'});assert.equal(full.getState().stamina,3);ok(full,'wait');assert.equal(full.getState().stamina,4);
});
test('持续餐按所有推进的时段计时，包含值守与跳过；日末最后一格后清除',()=>{
  const watch=fixture(s=>{s.slot=5;s.stamina=1;s.foodEffect={active:true,elapsed:0};});const report=ok(watch,'watch');
  assert.equal(report.notices.filter(t=>t.startsWith('炖汤持续效果')).length,1);
  assert.deepEqual(watch.getState().foodEffect,{active:false,elapsed:0});
  const last=fixture(s=>{s.slot=7;s.stamina=2;s.foodEffect={active:true,elapsed:1};});const crossed=ok(last,'wait');
  assert.equal(crossed.notices.filter(t=>t.startsWith('炖汤持续效果')).length,1);assert.deepEqual(last.getState().foodEffect,{active:false,elapsed:0});
});
test('旧100点体力存档按比例迁移，旧食物与财产保留，坏存档拒绝',()=>{
  for(const [oldValue,newValue]of [[0,0],[1,1],[25,1],[26,2],[70,3],[100,4]]){
    const old=S.createGame().getState();old.version=1;old.stamina=oldValue;old.day=3;old.money=231;delete old.foodEffect;
    for(const stock of [old.inventory,...Object.values(old.market)]){stock.food=7;for(const id of Object.keys(S.FOODS))delete stock[id];}
    const migrated=S.createGame({state:old}).getState();assert.equal(migrated.version,3);assert.equal(migrated.stamina,newValue);assert.equal(migrated.money,231);
    assert.equal(migrated.inventory.food1,7);assert.equal(migrated.inventory.food2,0);assert.equal(migrated.day,3);assert.equal(old.version,1);
  }
  const bad=S.createGame().getState();bad.stamina=5;assert.throws(()=>S.createGame({state:bad}));
  bad.stamina=2.5;assert.throws(()=>S.createGame({state:bad}));
});
test('小憩一格恢复2点；贸易仍不扣体力',()=>{
  const game=fixture(s=>{s.stamina=1;});ok(game,'nap');assert.equal(game.getState().stamina,3);assert.equal(game.getState().slot,1);
  ok(game,'trade',{order:{wood:1}});assert.equal(game.getState().stamina,3);assert.equal(game.getState().slot,2);
});
test('工作先结算当格，用光最后一点后强制休息两格并恢复满',()=>{
  const game=fixture(s=>{s.stamina=1;});const r=ok(game,'salvage');
  assert.equal(game.getState().slot,3);assert.equal(game.getState().stamina,4);assert.equal(r.exhausted,true);assert.equal(r.rested,true);
  assert.deepEqual(r.passedSlots.map(v=>v.slot),[0,1,2]);assert.ok(r.voyages.some(v=>v.slot===0));assert.ok(r.voyages.some(v=>v.slot===2));
});
test('日间耗尽保留两格休息与过夜；深夜耗尽统一补觉至下午2',()=>{
  const late=fixture(s=>{s.slot=2;s.stamina=1;});ok(late,'salvage');assert.equal(late.getState().day,2);assert.equal(late.getState().slot,0);
  const eve=fixture(s=>{s.slot=1;s.stamina=1;});ok(eve,'salvage');assert.equal(eve.getState().day,1);assert.equal(eve.getState().slot,4);
  for(const slot of [5,6,7]){const night=fixture(s=>{s.slot=slot;s.stamina=1;});const r=ok(night,'salvage');assert.equal(night.getState().day,2);assert.equal(night.getState().slot,3);assert.equal(night.getState().stamina,4);assert.equal(r.wakeReason,'exhaustion');assert.equal(new Set(r.passedSlots.map(v=>v.day+'-'+v.slot)).size,r.passedSlots.length);}
});
test('深夜各种工作、跳过与小憩均计入熬夜，仍允许下一格继续操作',()=>{
  for(const [type,payload]of [['salvage',{}],['fish',{}],['maintain',{id:'lens'}],['upgrade',{id:'wall'}],['color',{color:'red'}],['wait',{}],['nap',{}]]){
    const game=fixture(s=>{s.slot=5;s.money=1000;for(const id of Object.keys(s.inventory))s.inventory[id]=100;});
    const r=ok(game,type,payload);assert.equal(game.getState().slot,6,type);assert.equal(game.getState().nightWorked,true,type);assert.equal(r.rested,false,type);
    ok(game,'overnight');assert.equal(game.getState().day,2,type);assert.equal(game.getState().slot,3,type);assert.equal(game.getState().stamina,4,type);
  }
});
test('深夜免费吃饭喝水与查询不触发熬夜；失败操作也不触发',()=>{
  const game=fixture(s=>{s.slot=5;s.stamina=1;});ok(game,'eat');ok(game,'water');game.forecast();game.preview();
  const before=game.getState();assert.equal(before.nightWorked,false);assert.equal(game.act('maintain',{id:'missing'}).ok,false);assert.deepEqual(game.getState(),before);
  ok(game,'overnight');assert.equal(game.getState().day,2);assert.equal(game.getState().slot,0);
});
test('熬夜记录在刷新存档后保留，吃饭和小憩无法取消补觉',()=>{
  let game=fixture(s=>{s.slot=5;});ok(game,'salvage');game=S.createGame({state:game.getState()});
  assert.equal(game.getState().nightWorked,true);ok(game,'eat');assert.equal(game.getState().nightWorked,true);ok(game,'nap');assert.equal(game.getState().slot,7);assert.equal(game.getState().nightWorked,true);
  game=S.createGame({state:game.getState()});ok(game,'overnight');assert.equal(game.getState().day,2);assert.equal(game.getState().slot,3);
});
test('深夜耗尽即使炖汤回体也补觉到下午2，不重复结算航次',()=>{
  const game=fixture(s=>{s.slot=7;s.stamina=1;s.foodEffect={active:true,elapsed:1};});const r=ok(game,'salvage');
  assert.equal(r.exhausted,true);assert.equal(game.getState().day,2);assert.equal(game.getState().slot,3);assert.equal(game.getState().stamina,4);
  assert.deepEqual(r.passedSlots,[{day:1,slot:7},{day:2,slot:0},{day:2,slot:1},{day:2,slot:2}]);
});
test('深夜补觉自动结算上午航次与一次日耗，不提供普通工作的人工值守',()=>{
  const game=fixture(s=>{s.slot=7;});const before=game.getState(),r=ok(game,'maintain',{id:'lens'}),after=game.getState();
  assert.equal(after.slot,3);assert.equal(after.inventory.fuel,before.inventory.fuel-2);assert.equal(after.facilities.wall.condition,before.facilities.wall.condition-11);assert.equal(after.facilities.lens.condition,97);
  assert.deepEqual(r.voyages.map(v=>[v.day,v.slot]),[[1,7],[2,0],[2,2]]);assert.ok(r.voyages.every(v=>v.watch===false));
  assert.equal(after.money-before.money,r.voyages.reduce((n,v)=>n+v.money,0));assert.equal(new Set(r.voyages.map(v=>v.id)).size,r.voyages.length);
});
test('补觉完成清除熬夜记录，下一晚直接睡觉仍在上午1起床',()=>{
  const game=fixture(s=>{s.slot=7;});ok(game,'wait');assert.equal(game.getState().nightWorked,false);assert.equal(game.getState().slot,3);
  ok(game,'wait');ok(game,'wait');assert.equal(game.getState().slot,5);assert.equal(game.getState().nightWorked,false);
  ok(game,'overnight');assert.equal(game.getState().day,3);assert.equal(game.getState().slot,0);
});
test('旧版已有熬夜记录在迁移时保留，缺省记录兼容，不接受非法标记',()=>{
  const s=S.createGame().getState();s.version=2;s.slot=6;s.nightWorked=true;delete s.items;delete s.inventory.junk;for(const m of Object.values(s.market))delete m.junk;
  const game=S.createGame({state:s});assert.equal(game.getState().nightWorked,true);ok(game,'overnight');assert.equal(game.getState().slot,3);
  const legacy=S.createGame().getState();delete legacy.nightWorked;assert.equal(S.createGame({state:legacy}).getState().nightWorked,false);
  legacy.nightWorked='yes';assert.throws(()=>S.createGame({state:legacy}),/深夜活动状态/);
});
test('旧存档在深夜2或3时自动补齐熬夜记录，直接睡觉也不能提前起床',()=>{
  for(const slot of [6,7]){const game=fixture(s=>{s.slot=slot;s.nightWorked=false;});assert.equal(game.getState().nightWorked,true);ok(game,'overnight');assert.equal(game.getState().day,2);assert.equal(game.getState().slot,3);}
});
test('持续餐在工作结束恢复也不会取消已经触发的体力耗尽休息',()=>{
  const game=fixture(s=>{s.stamina=1;s.foodEffect={active:true,elapsed:1};});const r=ok(game,'salvage');assert.equal(r.exhausted,true);assert.equal(r.rested,true);assert.equal(game.getState().slot,3);
});
test('值班只需至少一点，自动完成全夜，固定次日下午2醒满',()=>{
  const game=fixture(s=>{s.slot=5;s.stamina=1;});const r=ok(game,'watch');assert.equal(game.getState().slot,3);assert.equal(game.getState().day,2);assert.equal(game.getState().stamina,4);
  assert.equal(r.wakeReason,'watch');assert.equal(r.exhausted,false);assert.ok(r.voyages.filter(v=>v.day===1).every(v=>v.watch));
});
test('钓鱼以食物为主，材料与垃圾均可获得；道具仓库结构可持久保存',()=>{
  const seen=new Set();let food=0,total=0;
  for(let seed=1;seed<=180;seed++){const game=S.createGame({seed:Math.imul(seed,2654435761)>>>0}),r=ok(game,'fish');assert.equal(game.getState().stamina,3);for(const[id,n]of Object.entries(r.loot)){seen.add(id);total+=n;if(S.FOODS[id])food+=n;}}
  assert.ok(food>total*.6);assert.ok(seen.has('junk'));assert.ok(seen.has('wood'));
  const s=S.createGame().getState();s.items.testItem=2;assert.equal(S.createGame({state:s}).getState().items.testItem,2);
});
test('旧四点体力版本迁移为v3，新增垃圾与道具容器，不改原库存',()=>{
  const s=S.createGame().getState();s.version=2;s.stamina=2;s.money=123;delete s.items;delete s.inventory.junk;for(const m of Object.values(s.market))delete m.junk;
  const out=S.createGame({state:s}).getState();assert.equal(out.version,3);assert.equal(out.stamina,2);assert.equal(out.money,123);assert.equal(out.inventory.junk,0);assert.deepEqual(out.items,{});
});
