const {test}=require('node:test');
const assert=require('node:assert/strict');
const S=require('../src/simulation.js');
const {establishedGame}=require('./fixtures.cjs');
function fixture(change){const state=establishedGame().getState();change(state);return establishedGame({state});}
function nightShip(slot,color='white'){return {id:'test-'+slot,slot,rarity:'green',name:'沿岸渔船',base:20,color};}
function nightFixture(change){return fixture(s=>{s.schedule=[0,2,4,5,6,7].map(slot=>nightShip(slot));change(s);});}
function ok(game,type,payload){const r=game.act(type,payload);assert.equal(r.ok,true,r.error);return r;}

test('新开局金钱为零，旧存档财产和已有高阶补给保持不变',()=>{
 const initial=establishedGame().getState();assert.equal(initial.money,0);assert.equal(initial.honorLevel,1);assert.equal(initial.inventory.fuel,1);assert.equal(initial.inventory.foodSlow,1);
 for(const [id,spec]of Object.entries(S.MATERIALS))if(spec.category==='common'){assert.equal(initial.inventory[id],spec.tier===1?5:0);assert.equal(initial.market.base[id],[10,6,4][spec.tier-1]);}
 const saved=structuredClone(initial);saved.money=123;delete saved.honorLevel;saved.inventory.glass1=3;saved.market.base.glass1=7;saved.inventory.glass3=7;const restored=establishedGame({state:saved}).getState();assert.equal(restored.money,123);assert.equal(restored.inventory.glass1,3);assert.equal(restored.market.base.glass1,7);assert.equal(restored.inventory.glass3,7);assert.equal(restored.honorLevel,1);assert.equal(saved.honorLevel,undefined);
});

test('六级荣誉框架兼容旧里程碑，已达成等级永久保留，全部门槛确定',()=>{
 assert.deepEqual(S.CONFIG.honorThresholds,[0,12,30,70,130,220]);
 for(const [honor,level]of [[0,1],[8,1],[12,2],[29,2],[30,3],[69,3],[70,4],[129,4],[130,5],[219,5],[220,6],[999,6]])assert.equal(S.getHonorLevel({...establishedGame().getState(),honor}),level);
 for(const [key,level]of [['specialTrade',2],['advancedShips',3],['level3',4]]){const state=establishedGame().getState();delete state.honorLevel;state.unlocks[key]=true;assert.equal(establishedGame({state}).getState().honorLevel,1);}
 for(const level of [5,6]){const game=fixture(s=>{s.honorLevel=level;s.honor=0;});ok(game,'wait');assert.equal(establishedGame({state:game.getState()}).getState().honorLevel,level);}
 for(const level of [0,7,1.5,null,'3'])assert.throws(()=>fixture(s=>{s.honorLevel=level;}));
});

test('三套掉落权重逐项匹配，不按荣誉过滤，每件物品只属于一组',()=>{
 const expected={fishing:[['food',1,100],['food',2,60],['food',3,20],['material',1,40],['material',2,10],['junk',1,200],['junk',2,80]],safe:[['food',1,40],['food',2,10],['material',1,100],['material',2,60],['junk',1,200],['junk',2,80]],deep:[['food',1,10],['food',2,40],['food',3,80],['material',1,80],['material',2,200],['material',3,50],['junk',1,80],['junk',2,200],['junk',3,100],['junk',4,40]]};
 assert.deepEqual(S.CONFIG.lootTables,expected);
 const unlock={food:[1,3,5],material:[1,3,5],junk:[1,2,4,6]};
 for(let level=1;level<=6;level++)for(const [type,rows]of Object.entries(expected)){
  const state=establishedGame().getState();state.honorLevel=level;const pool=S.lootPool(state,type),seen=new Set();assert.deepEqual(pool.map(({category,tier,weight})=>[category,tier,weight]),rows);
  for(const group of pool){assert.ok(group.items.length>0);for(const id of group.items){assert.ok(!seen.has(id));seen.add(id);assert.deepEqual(S.supplySpec(id),{category:group.category,tier:group.tier});assert.equal(S.itemUnlockLevel(id),unlock[group.category][group.tier-1]);if(S.FOODS[id])assert.equal(S.FOODS[id].source,type==='fishing'?'fishing':'salvage');}}
 }
});

test('所有荣誉阶段的实际打捞使用相同完整掉落表，保留3／3／6份和危险失败机制',()=>{
 for(let level=1;level<=6;level++)for(const type of ['fishing','safe','deep']){
  let failures=0;for(let seed=1;seed<=150;seed++){
   const state=establishedGame({seed:Math.imul(seed,2654435761)>>>0}).getState();state.honorLevel=level;const allowed=new Set(S.lootPool(state,type).flatMap(row=>row.items));const game=establishedGame({state}),report=ok(game,type==='fishing'?'fish':'salvage',{difficulty:type});const count=Object.values(report.loot).reduce((a,b)=>a+b,0);
   if(type==='deep'){assert.ok(count===0||count===6);if(!count)failures++;}else assert.equal(count,3);
   for(const id of Object.keys(report.loot)){assert.ok(allowed.has(id),id);}
  }if(type==='deep')assert.ok(failures>0&&failures<150);
 }
});

test('实际抽样按类别等级权重分配，不因十种垃圾包装或八种材料而放大概率',()=>{
 for(const type of ['fishing','safe','deep']){
  const counts={};let total=0;const state=establishedGame().getState();state.honorLevel=6;const pool=S.lootPool(state,type),weight=pool.reduce((sum,g)=>sum+g.weight,0);
  for(let seed=1;seed<=1600;seed++){state.seed=Math.imul(seed,2654435761)>>>0;const report=ok(establishedGame({state}),type==='fishing'?'fish':'salvage',{difficulty:type});for(const [id,n]of Object.entries(report.loot)){const spec=S.supplySpec(id),key=spec.category+spec.tier;counts[key]=(counts[key]||0)+n;total+=n;}}
  for(const group of pool){const actual=(counts[group.category+group.tier]||0)/total;assert.ok(Math.abs(actual-group.weight/weight)<.035,type+' '+group.category+group.tier+': '+actual);}
 }
});

test('商店独立按荣誉解锁；锁定物品可卖但不可买，失败订单不改变状态',()=>{
 for(let level=1;level<=6;level++){
  const game=fixture(s=>{s.slot=2;s.money=1000;s.honorLevel=level;for(const id of Object.keys(S.ITEMS)){s.inventory[id]=2;s.market.base[id]=2;}});
  for(const id of Object.keys(S.ITEMS)){
   const unlocked=level>=S.itemUnlockLevel(id);assert.equal(game.merchant().stock[id],unlocked?2:0,id);
   if(!unlocked){const before=game.getState();assert.equal(game.act('trade',{order:{food1:1,[id]:1}}).ok,false);assert.deepEqual(game.getState(),before);ok(game,'trade',{trader:'sell',order:{[id]:-1}});assert.equal(game.merchant().stock[id],0);assert.equal(game.getState().market.base[id],3);}
  }
 }
});

test('日中晋升立即开放商品，不补满已买库存；刷新与荣誉回落不重新锁定',()=>{
 const game=fixture(s=>{s.slot=2;s.money=100;s.honor=28;s.honorLevel=2;s.unlocks.specialTrade=true;s.facilities.wall.condition=100;s.schedule=[{id:'unlock',slot:2,rarity:'green',name:'沿岸渔船',base:20,color:'white'}];});
 assert.equal(game.merchant().stock.glass2,0);ok(game,'trade',{order:{glass1:1}});const remaining=game.merchant().stock.glass1;ok(game,'wait');assert.equal(game.getState().honor,30);assert.equal(S.getHonorLevel(game.getState()),3);assert.equal(game.merchant().stock.glass2,S.CONFIG.stock.glass2);assert.equal(game.merchant().stock.glass1,remaining);ok(game,'trade',{order:{glass2:1}});const saved=game.getState();saved.honor=0;const restored=establishedGame({state:saved});assert.equal(restored.merchant().stock.glass2,S.CONFIG.stock.glass2-1);assert.equal(restored.getState().honorLevel,3);
});

test('一天八格；开局自动投入木材，当天免费操作不重复扣除',()=>{
 const game=establishedGame(),before=game.getState();assert.equal(S.SLOTS.length,8);assert.equal(before.powerDays,1);assert.equal(before.inventory.wood,2);assert.equal(before.inventory.coal,1);assert.equal(before.inventory.fuel,1);
 ok(game,'wait');ok(game,'nap');assert.equal(game.getState().slot,3);assert.equal(game.getState().inventory.wood,2);assert.equal(game.getState().powerDays,1);
});

test('维护不结船；手动结束时段按维护后的状态通航',()=>{
 const game=establishedGame(),before=game.getState(),work=ok(game,'maintain',{id:'wall'});
 assert.deepEqual(work.voyages,[]);assert.deepEqual(work.passedSlots,[]);assert.equal(game.getState().slot,0);assert.equal(game.getState().facilities.wall.condition,83);
 const report=ok(game,'wait');assert.equal(report.voyages[0].score,100);assert.equal(report.voyages[0].money,report.voyages[0].base);assert.equal(game.getState().facilities.lens.condition,before.facilities.lens.condition);
});

test('喝水吃饭免费，喝水每日一次，满体力不浪费物资',()=>{
  const game=fixture(s=>{s.stamina=2;});ok(game,'water');assert.equal(game.getState().slot,0);
  const state=game.getState();assert.equal(game.act('water').ok,false);assert.deepEqual(game.getState(),state);
  assert.equal(game.act('eat').ok,false);ok(game,'wait');ok(game,'eat');assert.equal(game.getState().slot,1);assert.equal(game.getState().stamina,4);
  const food=game.getState().inventory.food1;assert.equal(game.act('eat').ok,false);assert.equal(game.getState().inventory.food1,food);
});
test('查看预告和预评分不推进时间、不刷新随机种子',()=>{
  const game=establishedGame(),before=game.getState();
  for(let i=0;i<5;i++){game.forecast();game.preview();game.merchant();}
  assert.deepEqual(game.getState(),before);
});
test('整张买卖订单不耗时间和体力，失败交易不改变任何状态',()=>{
  const game=fixture(s=>{s.slot=2;s.honorLevel=6;s.money=100;});const before=game.getState();
  const report=ok(game,'trade',{order:{fuel:2,food1:1,wood:-2}});const after=game.getState();
  assert.equal(after.slot,before.slot);assert.equal(after.actionCount,before.actionCount);assert.deepEqual(report.voyages,[]);assert.deepEqual(report.passedSlots,[]);assert.deepEqual(after.history,before.history);assert.equal(after.stamina,before.stamina);assert.equal(after.money,58+report.voyages.reduce((n,v)=>n+v.money,0));
  assert.equal(after.inventory.fuel,before.inventory.fuel+2);assert.equal(after.inventory.wood,before.inventory.wood-2);
  const snapshot=game.getState();assert.equal(game.act('trade',{order:{fuel:1000}}).ok,false);assert.deepEqual(game.getState(),snapshot);
});
test('停电后日中买入材料不会补投，载入和免费操作也不恢复，次日日初才投入',()=>{
 let game=fixture(s=>{s.slot=2;s.powerDays=0;s.powerReady=false;s.inventory.wood=0;s.inventory.coal=0;s.inventory.fuel=0;s.money=100;});
 ok(game,'trade',{order:{wood:2}});assert.equal(game.getState().inventory.wood,2);assert.equal(game.getState().powerDays,0);assert.equal(S.hasPower(game.getState()),false);
 game=establishedGame({state:game.getState()});ok(game,'nap');assert.equal(S.hasPower(game.getState()),false);assert.equal(game.getState().inventory.wood,2);
 while(game.getState().slot<5)ok(game,'wait');ok(game,'overnight');assert.equal(game.getState().inventory.wood,1);assert.equal(game.getState().powerDays,1);assert.equal(S.hasPower(game.getState()),true);
});

test('傍晚交易买入燃料不影响当格未亮状态，值守也不能绕过日初供能',()=>{
 const game=fixture(s=>{s.day=3;s.weather='smog';s.slot=4;s.honorLevel=6;s.unlocks.specialTrade=true;s.powerDays=0;s.powerReady=false;s.inventory.wood=0;s.inventory.coal=0;s.inventory.fuel=0;s.money=100;s.schedule=[{id:'evening',slot:4,rarity:'green',name:'沿岸渔船',base:20,color:'white'}];});
 const trade=ok(game,'trade',{order:{fuel:2}});assert.equal(game.getState().slot,4);assert.deepEqual(trade.voyages,[]);const report=ok(game,'wait');assert.equal(report.voyages[0].light,true);assert.equal(report.voyages[0].lightState,'off');assert.equal(report.voyages[0].score,75);assert.equal(game.getState().powerDays,0);assert.equal(game.getState().inventory.fuel,2);
});

test('傍晚睡满整夜，次日上午1起床、健康提升且只结算一次日耗',()=>{
 const game=fixture(s=>{s.slot=4;s.stamina=1;s.waterUsed=true;}),r=ok(game,'overnight'),s=game.getState();
 assert.equal(s.day,2);assert.equal(s.slot,0);assert.equal(s.stamina,4);assert.equal(s.health,0);assert.equal(s.waterUsed,false);assert.equal(s.inventory.wood,1);assert.equal(s.facilities.lens.condition,80);
 assert.deepEqual(r.passedSlots.map(v=>v.slot),[4,5,6,7]);assert.equal(r.dailyDecay.length,1);assert.ok(r.voyages.every(v=>v.day===1));
});

test('深夜工作停留原时段，逐格推进至天亮后补觉到次日下午1',()=>{
 const game=fixture(s=>{s.slot=5;});ok(game,'salvage');ok(game,'salvage');assert.equal(game.getState().slot,5);assert.equal(game.getState().stamina,2);
 ok(game,'wait');ok(game,'wait');const r=ok(game,'wait'),s=game.getState();assert.equal(s.day,2);assert.equal(s.slot,2);assert.equal(s.stamina,4);assert.equal(s.nightWorked,false);assert.equal(r.wakeReason,'night');
 assert.deepEqual(r.passedSlots,[{day:1,slot:7},{day:2,slot:0},{day:2,slot:1}]);
});

test('深夜3维修不结船；结束时段后先结船再做日末衰减',()=>{
 const game=nightFixture(s=>{s.slot=7;s.facilities.lens.condition=20;s.color=s.schedule.find(v=>v.slot===7).color;});
 const work=ok(game,'maintain',{id:'lens'});assert.deepEqual(work.voyages,[]);assert.equal(game.getState().facilities.lens.condition,35);
 const report=ok(game,'wait'),voyage=report.voyages.find(v=>v.day===1);assert.ok(voyage.terms.some(t=>t.name==='透镜状态 35% · 裂开'));assert.equal(game.getState().facilities.lens.condition,31);assert.equal(game.getState().slot,2);
});

test('值守占用剩余深夜并匹配每格颜色；同格多船共同受益',()=>{
 const game=fixture(s=>{s.day=2;s.weather='cloudy';s.slot=5;s.schedule=[nightShip(5),nightShip(7)];const ship=s.schedule.find(v=>v.slot===5);s.schedule.push({...ship,id:'duplicate'});s.color='red';});
 const report=ok(game,'watch'),night=report.voyages.filter(v=>v.day===2);assert.equal(night.length,3);assert.ok(night.every(v=>v.watch&&v.lightState==='correct'));
 assert.ok(night.every(v=>v.terms.some(t=>t.name.startsWith('值守自动匹配')&&t.points===0)));assert.equal(game.getState().day,3);assert.equal(game.getState().slot,2);assert.deepEqual(report.passedSlots.filter(v=>v.day===2).map(v=>v.slot),[5,6,7]);
});

test('进入深夜即锁定晚起；吃喝与工作不重复处罚',()=>{
 const game=fixture(s=>{s.slot=4;s.stamina=1;});ok(game,'wait');const h=game.getState().health;assert.equal(h,1);ok(game,'eat');assert.equal(game.act('water').ok,false);ok(game,'salvage');assert.equal(game.getState().health,h);ok(game,'overnight');assert.equal(game.getState().slot,2);assert.equal(game.getState().day,2);assert.equal(game.getState().stamina,4);assert.equal(game.getState().health,h+1);
});

test('天气不再改变同一状态下的评分，也不产生旧上限或额外故障扣分',()=>{
 for(const weather of Object.keys(S.WEATHER))for(const [condition,expected]of [[80,100],[60,80],[20,60],[0,40]]){
 const state=establishedGame().getState();state.facilities.wall.condition=condition;state.weather=weather;assert.equal(S.scoreShip(state,{...state.schedule[0],slot:0}).score,expected);
 }
});

test('完全停电不能靠透镜升级抵消前置条件；失败不扣已有金钱',()=>{
  const game=nightFixture(s=>{s.slot=5;s.powerDays=0;s.fuelPaid=false;s.inventory.wood=0;s.inventory.coal=0;s.inventory.fuel=0;s.facilities.lens={level:3,condition:100};s.facilities.control={level:3,condition:100};s.honor=1;s.honorLevel=2;s.unlocks.specialTrade=true;});
  const before=game.getState(),report=ok(game,'wait');
  assert.ok(report.voyages[0].score===75);assert.equal(game.getState().money,before.money);
  assert.equal(game.getState().honor,0);assert.equal(game.getState().unlocks.specialTrade,true);
});
test('低级打捞始终三份，满解锁后仍仅出1～2级沉船食物、材料与垃圾',()=>{
 const seen=new Set();for(let seed=1;seed<=800;seed++){const state=establishedGame({seed:Math.imul(seed,2654435761)>>>0}).getState();state.honorLevel=6;const r=ok(establishedGame({state}),'salvage');assert.equal(Object.values(r.loot).reduce((a,b)=>a+b,0),3);for(const id of Object.keys(r.loot)){seen.add(id);assert.ok(S.supplySpec(id).tier<=2,id);}}
 for(const [id,spec]of Object.entries(S.MATERIALS))assert.equal(seen.has(id),spec.tier<=2,id);
 assert.ok([...seen].some(id=>S.JUNKS[id]));assert.deepEqual([...seen].filter(id=>S.FOODS[id]).sort(),['food1','food2','foodSlow'].sort());
});

test('已开通旧档样例的四设施均可升到4级，各级使用对应稀有度，满级不再扣费',()=>{
 for(const id of Object.keys(S.CONFIG.facilities)){
  const game=fixture(s=>{s.money=10000;s.stamina=4;s.health=0;s.facilities[id].condition=60;for(const key of Object.keys(S.MATERIALS))s.inventory[key]=10;});
  for(let level=1;level<=3;level++){const before=game.getState(),cost=S.upgradeCost(id,level);assert.ok(Object.keys(cost).filter(key=>key!=='money').every(key=>S.MATERIALS[key].tier===level));ok(game,'upgrade',{id});const after=game.getState();assert.equal(after.facilities[id].level,level+1);assert.equal(after.facilities[id].condition,60);assert.equal(after.money-before.money,-cost.money);for(const [key,n]of Object.entries(cost))assert.equal(key==='money'?after.money:after.inventory[key],(key==='money'?before.money:before.inventory[key])-n);}
  const before=game.getState();assert.equal(game.act('upgrade',{id}).ok,false);assert.deepEqual(game.getState(),before);
 }
});

test('满体力小憩跳过两格，结束时段推进一格；无效操作不推进',()=>{
 const game=establishedGame();ok(game,'nap');assert.equal(game.getState().slot,2);ok(game,'wait');assert.equal(game.getState().slot,3);const before=game.getState();assert.equal(game.act('maintain',{id:'missing'}).ok,false);assert.deepEqual(game.getState(),before);
});

test('非法存档不会创建负资源或无效时段',()=>{
  const state=establishedGame().getState();state.inventory.food1=-1;assert.throws(()=>establishedGame({state}));
  state.inventory.food1=1;state.slot=8;assert.throws(()=>establishedGame({state}));
});
test('透镜用玻璃维护与修复，缺材料失败不耗时，恢复量按预留配置',()=>{
 const game=fixture(s=>{s.facilities.lens.condition=0;s.inventory.glass1=0;});const before=game.getState();assert.equal(game.act('maintain',{id:'lens'}).ok,false);assert.deepEqual(game.getState(),before);
 const repaired=fixture(s=>{s.facilities.lens.condition=0;s.inventory.glass1=5;});ok(repaired,'maintain',{id:'lens'});assert.equal(repaired.getState().inventory.glass1,0);assert.equal(repaired.getState().facilities.lens.condition,15);
});

test('前两天白光，雾霾末夜暖黄，暴雨与台风傍晚暖黄深夜红光',()=>{
 for(const day of [1,2])assert.ok(S.scheduleFor(day,1).filter(v=>v.slot>=4).every(v=>v.color==='white'));
 assert.equal(S.requiredColor(3,7,'smog'),'amber');assert.equal(S.requiredColor(3,5,'smog'),'white');
 for(const weather of ['downpour','typhoon']){assert.equal(S.requiredColor(4,4,weather),'amber');for(const slot of [5,6,7])assert.equal(S.requiredColor(4,slot,weather),'red');}
 for(const ship of S.scheduleFor(4,6,'typhoon'))assert.equal(ship.color,S.requiredColor(4,ship.slot,'typhoon'));
});

test('体力只有四点；维护、修复、升级、配色与两档打捞均只用一点',()=>{
  assert.equal(establishedGame().getState().stamina,4);assert.equal(S.CONFIG.maxStamina,4);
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
  for(const [id,restore]of [['food1',1],['kelp',1],['food2',2],['fish',2],['food3',3],['crab',3]]){
    const game=fixture(s=>{s.stamina=0;s.inventory[id]=1;});ok(game,'eat',{food:id});
    assert.equal(game.getState().stamina,restore);assert.equal(game.getState().slot,0);assert.equal(game.getState().inventory[id],0);
  }
  const capped=fixture(s=>{s.stamina=3;s.inventory.food3=1;});ok(capped,'eat',{food:'food3'});assert.equal(capped.getState().stamina,4);
});
test('持续餐满体力可吃；工作不累计计时，推进两格才触发',()=>{
 const game=fixture(s=>{s.stamina=3;s.inventory.foodSlow=2;});ok(game,'eat',{food:'foodSlow'});const before=game.getState();assert.equal(game.act('eat',{food:'foodSlow'}).ok,false);assert.deepEqual(game.getState(),before);
 ok(game,'maintain',{id:'lens'});assert.equal(game.getState().stamina,2);assert.equal(game.getState().foodEffect.elapsed,0);ok(game,'wait');assert.equal(game.getState().stamina,2);ok(game,'wait');assert.equal(game.getState().stamina,3);
 const full=establishedGame();ok(full,'eat',{food:'foodSlow'});assert.equal(full.getState().stamina,4);
});

test('免费查询、进食、喝水不触发持续餐计时；满体力不储存恢复',()=>{
  const game=fixture(s=>{s.stamina=0;});ok(game,'eat',{food:'foodSlow'});ok(game,'wait');
  ok(game,'eat',{food:'food1'});assert.equal(game.act('water').ok,false);game.forecast();assert.equal(game.getState().foodEffect.elapsed,1);assert.equal(game.getState().stamina,1);
  ok(game,'wait');assert.equal(game.getState().stamina,2);ok(game,'water');assert.equal(game.getState().stamina,3);
  const full=establishedGame();ok(full,'eat',{food:'foodSlow'});ok(full,'wait');ok(full,'wait');assert.equal(full.getState().stamina,4);
  ok(full,'maintain',{id:'lens'});assert.equal(full.getState().stamina,3);ok(full,'wait');assert.equal(full.getState().stamina,3);ok(full,'wait');assert.equal(full.getState().stamina,4);
});
test('持续餐按所有推进的时段计时，包含值守与跳过；日末最后一格后清除',()=>{
  const watch=fixture(s=>{s.slot=5;s.stamina=1;s.foodEffect={active:true,elapsed:0};});const report=ok(watch,'watch');
  assert.equal(report.notices.filter(t=>t.startsWith('持续饱腹效果')).length,1);
  assert.deepEqual(watch.getState().foodEffect,{active:false,elapsed:0});
  const last=fixture(s=>{s.slot=7;s.stamina=2;s.foodEffect={active:true,elapsed:1};});const crossed=ok(last,'wait');
  assert.equal(crossed.notices.filter(t=>t.startsWith('持续饱腹效果')).length,1);assert.deepEqual(last.getState().foodEffect,{active:false,elapsed:0});
});
test('旧100点体力存档按比例迁移，旧食物与财产保留，坏存档拒绝',()=>{
  for(const [oldValue,newValue]of [[0,0],[1,1],[25,1],[26,2],[70,3],[100,4]]){
    const old=establishedGame().getState();old.version=1;old.stamina=oldValue;old.day=3;old.money=231;delete old.foodEffect;
    for(const stock of [old.inventory,...Object.values(old.market)]){stock.food=7;for(const id of Object.keys(S.FOODS))delete stock[id];}
    const migrated=establishedGame({state:old}).getState();assert.equal(migrated.version,8);assert.equal(migrated.stamina,newValue);assert.equal(migrated.money,231);
    assert.equal(migrated.inventory.food1,7);assert.equal(migrated.inventory.food2,0);assert.equal(migrated.day,3);assert.equal(old.version,1);
  }
  const bad=establishedGame().getState();bad.stamina=5;assert.throws(()=>establishedGame({state:bad}));
  bad.stamina=2.5;assert.throws(()=>establishedGame({state:bad}));
});
test('白天小憩跳过两格恢复2体力并提升健康；贸易不扣体力',()=>{
 const game=fixture(s=>{s.stamina=1;s.money=100;});const r=ok(game,'nap');assert.equal(game.getState().stamina,3);assert.equal(game.getState().slot,2);assert.equal(game.getState().health,0);assert.equal(r.passedSlots.length,2);ok(game,'trade',{trader:'materials',order:{wood:1}});assert.equal(game.getState().stamina,3);assert.equal(game.getState().slot,2);
});

test('用光体力只降一档，不自动推进时间或休息',()=>{
 const game=fixture(s=>{s.stamina=1;}),r=ok(game,'salvage');assert.equal(game.getState().slot,0);assert.equal(game.getState().stamina,0);assert.equal(game.getState().health,2);assert.equal(r.exhausted,true);assert.equal(r.rested,false);assert.deepEqual(r.passedSlots,[]);assert.deepEqual(r.voyages,[]);assert.equal(game.act('salvage').ok,false);ok(game,'nap');assert.equal(game.getState().stamina,2);assert.equal(game.getState().health,1);
});

test('所有时段耗尽均停留原地；睡眠按是否熬夜决定起床时段',()=>{
 for(const slot of [1,2,4,5,6,7]){const game=fixture(s=>{s.slot=slot;s.stamina=1;});const r=ok(game,'salvage');assert.equal(game.getState().slot,slot);assert.equal(game.getState().stamina,0);assert.equal(r.rested,false);const sleep=ok(game,'overnight');assert.equal(game.getState().day,2);assert.equal(game.getState().slot,slot>=5?2:0);assert.equal(new Set(sleep.passedSlots.map(v=>v.day+'-'+v.slot)).size,sleep.passedSlots.length);}
});

test('深夜常规工作不走时间，等待只推进一格，小憩直接结束当日',()=>{
 for(const [type,payload]of [['salvage',{}],['fish',{}],['maintain',{id:'lens'}],['upgrade',{id:'wall'}],['color',{color:'red'}],['wait',{}],['nap',{}]]){const game=fixture(s=>{s.money=1000;s.slot=5;for(const id of Object.keys(s.inventory))s.inventory[id]=100;});const r=ok(game,type,payload);assert.equal(game.getState().slot,type==='nap'?2:type==='wait'?6:5,type);assert.equal(game.getState().day,type==='nap'?2:1,type);assert.equal(r.rested,type==='nap',type);if(type!=='nap'){ok(game,'overnight');assert.equal(game.getState().slot,2);}}
});

test('深夜吃喝和查询不重复降低健康；失败操作原样保留',()=>{
 const game=fixture(s=>{s.slot=5;s.stamina=1;});ok(game,'eat');assert.equal(game.act('water').ok,false);game.forecast();game.preview();const before=game.getState();assert.equal(before.nightWorked,true);assert.equal(before.health,1);assert.equal(game.act('maintain',{id:'missing'}).ok,false);assert.deepEqual(game.getState(),before);ok(game,'overnight');assert.equal(game.getState().day,2);assert.equal(game.getState().slot,2);assert.equal(game.getState().health,2);
});

test('熬夜记录刷新保留；深夜小憩只恢复2体力、不提升健康',()=>{
 let game=fixture(s=>{s.slot=4;s.stamina=1;});ok(game,'wait');game=establishedGame({state:game.getState()});assert.equal(game.getState().nightWorked,true);const health=game.getState().health;ok(game,'nap');assert.equal(game.getState().day,2);assert.equal(game.getState().slot,2);assert.equal(game.getState().stamina,3);assert.equal(game.getState().health,health+1);assert.equal(game.getState().nightWorked,false);
});

test('深夜耗尽不走时间；之后推进触发持续餐，不重复结船',()=>{
 const game=fixture(s=>{s.slot=7;s.stamina=1;s.foodEffect={active:true,elapsed:1};});const work=ok(game,'salvage');assert.equal(work.exhausted,true);assert.equal(game.getState().day,1);assert.equal(game.getState().stamina,0);const r=ok(game,'wait');assert.equal(game.getState().day,2);assert.equal(game.getState().slot,2);assert.equal(game.getState().stamina,4);assert.deepEqual(r.passedSlots,[{day:1,slot:7},{day:2,slot:0},{day:2,slot:1}]);
});

test('补觉结算上午两格及一次日耗，不抢先结算下午1航次',()=>{
 const game=nightFixture(s=>{s.slot=7;}),before=game.getState();ok(game,'maintain',{id:'lens'});const r=ok(game,'wait'),after=game.getState();assert.equal(after.slot,2);assert.equal(after.inventory.wood,before.inventory.wood-1);assert.equal(after.facilities.wall.condition,before.facilities.wall.condition-3);assert.equal(after.facilities.lens.condition,95);assert.deepEqual(r.voyages.map(v=>[v.day,v.slot]),[[1,7],[2,0]]);assert.ok(r.voyages.every(v=>v.watch===false));assert.equal(after.money-before.money,r.voyages.reduce((n,v)=>n+v.money,0));
});

test('补觉清除熬夜记录，下一晚傍晚睡觉可在上午1起床',()=>{
 const game=fixture(s=>{s.slot=7;});ok(game,'wait');assert.equal(game.getState().nightWorked,false);assert.equal(game.getState().slot,2);ok(game,'wait');ok(game,'wait');assert.equal(game.getState().slot,4);assert.equal(game.getState().nightWorked,false);ok(game,'overnight');assert.equal(game.getState().day,3);assert.equal(game.getState().slot,0);
});

test('旧版已有熬夜记录在迁移时保留，缺省记录兼容，不接受非法标记',()=>{
  const s=establishedGame().getState();s.version=2;s.slot=6;s.nightWorked=true;delete s.items;delete s.inventory.junk;for(const m of Object.values(s.market))delete m.junk;
  const game=establishedGame({state:s});assert.equal(game.getState().nightWorked,true);ok(game,'overnight');assert.equal(game.getState().slot,2);
  const legacy=establishedGame().getState();delete legacy.nightWorked;assert.equal(establishedGame({state:legacy}).getState().nightWorked,false);
  legacy.nightWorked='yes';assert.throws(()=>establishedGame({state:legacy}),/深夜活动状态/);
});
test('旧存档在深夜2或3时自动补齐熬夜记录，直接睡觉也不能提前起床',()=>{
  for(const slot of [6,7]){const game=fixture(s=>{s.slot=slot;s.nightWorked=false;});assert.equal(game.getState().nightWorked,true);ok(game,'overnight');assert.equal(game.getState().day,2);assert.equal(game.getState().slot,2);}
});
test('持续餐不随工作回体，用光体力后仍可在下一次推进触发',()=>{
 const game=fixture(s=>{s.stamina=1;s.foodEffect={active:true,elapsed:1};}),r=ok(game,'salvage');assert.equal(r.exhausted,true);assert.equal(r.rested,false);assert.equal(game.getState().slot,0);assert.equal(game.getState().stamina,0);ok(game,'wait');assert.equal(game.getState().stamina,1);assert.equal(game.getState().health,2);
});

test('值班只需至少一点，自动完成全夜，固定次日下午1醒满',()=>{
  const game=fixture(s=>{s.slot=5;s.stamina=1;});const r=ok(game,'watch');assert.equal(game.getState().slot,2);assert.equal(game.getState().day,2);assert.equal(game.getState().stamina,4);
  assert.equal(r.wakeReason,'watch');assert.equal(r.exhausted,false);assert.ok(r.voyages.filter(v=>v.day===1).every(v=>v.watch));
});
test('钓鱼仅出海产食物、1～2级材料与垃圾；道具仓库结构可持久保存',()=>{
 const seen=new Set();let food=0,junk=0,total=0;
 for(let seed=1;seed<=800;seed++){const state=establishedGame({seed:Math.imul(seed,2654435761)>>>0}).getState();state.honorLevel=6;const game=establishedGame({state}),r=ok(game,'fish');assert.equal(game.getState().stamina,3);assert.equal(Object.values(r.loot).reduce((a,b)=>a+b,0),3);for(const[id,n]of Object.entries(r.loot)){seen.add(id);total+=n;if(S.FOODS[id])food+=n;else {assert.ok(S.supplySpec(id).tier<=2);if(S.JUNKS[id])junk+=n;}}}
 assert.ok(junk>food);assert.ok(Math.abs(food/total-180/510)<.035);assert.ok([...seen].some(id=>S.MATERIALS[id]));
 assert.deepEqual([...seen].filter(id=>S.FOODS[id]).sort(),['kelp','fish','crab','conch'].sort());
 const state=establishedGame().getState();state.items.testItem=2;assert.equal(establishedGame({state}).getState().items.testItem,2);
});

test('旧四点体力版本迁移为v7，新增垃圾与道具容器，不改原库存',()=>{
  const s=establishedGame().getState();s.version=2;s.stamina=2;s.money=123;delete s.items;delete s.inventory.junk;for(const m of Object.values(s.market))delete m.junk;
  const out=establishedGame({state:s}).getState();assert.equal(out.version,8);assert.equal(out.stamina,2);assert.equal(out.money,123);assert.equal(out.inventory['junk-rope'],0);assert.deepEqual(out.items,{});
});

test('沉船补给与海产共用四类效果，同类价格一致',()=>{
  assert.equal(Object.keys(S.FOOD_EFFECTS).length,4);
  for(const [packed,seafood]of [['food1','kelp'],['food2','fish'],['food3','crab'],['foodSlow','conch']]){
    assert.equal(S.FOODS[packed].effect,S.FOODS[seafood].effect);
    assert.equal(S.CONFIG.prices[packed],S.CONFIG.prices[seafood]);
    assert.equal(S.FOODS[packed].source,'salvage');assert.equal(S.FOODS[seafood].source,'fishing');
  }
});
test('压缩饼干与海螺共用持续效果，互不叠加，跨日清除',()=>{
  for(const id of ['foodSlow','conch']){
    const game=fixture(s=>{s.stamina=2;s.inventory.foodSlow=1;s.inventory.conch=1;});
    ok(game,'eat',{food:id});const before=game.getState();
    assert.equal(game.act('eat',{food:id==='foodSlow'?'conch':'foodSlow'}).ok,false);assert.deepEqual(game.getState(),before);
    ok(game,'wait');assert.equal(game.getState().stamina,2);ok(game,'wait');assert.equal(game.getState().stamina,3);
    while(game.getState().slot<5)ok(game,'wait');ok(game,'overnight');assert.deepEqual(game.getState().foodEffect,{active:false,elapsed:0});
  }
});
test('原v3存档补零海产库存，保留原食物数量、饮水和持续效果',()=>{
  const old=establishedGame().getState();old.waterUsed=true;old.foodEffect={active:true,elapsed:1};old.inventory.food3=7;old.money=234;
  for(const stock of [old.inventory,...Object.values(old.market)])for(const id of ['kelp','fish','crab','conch'])delete stock[id];
  const saved=JSON.stringify(old),out=establishedGame({state:old}).getState();
  assert.equal(out.inventory.food3,7);assert.equal(out.money,234);assert.equal(out.waterUsed,true);assert.deepEqual(out.foodEffect,old.foodEffect);
  for(const stock of [out.inventory,...Object.values(out.market)])for(const id of ['kelp','fish','crab','conch'])assert.equal(stock[id],0);
  assert.equal(JSON.stringify(old),saved);
  out.inventory.fish=-1;assert.throws(()=>establishedGame({state:out}),/物资/);
});
test('清水每日次数刷新存档保留，满体力不耗次数，跨日恢复，不能买卖',()=>{
  const full=establishedGame();const before=full.getState();assert.equal(full.act('water').ok,false);assert.deepEqual(full.getState(),before);
  let game=fixture(s=>{s.stamina=1;s.slot=1;});ok(game,'water');game=establishedGame({state:game.getState()});
  const used=game.getState();assert.equal(game.act('water').ok,false);assert.equal(game.act('trade',{order:{water:-1}}).ok,false);assert.deepEqual(game.getState(),used);
  while(game.getState().slot<5)ok(game,'wait');ok(game,'overnight');assert.equal(game.getState().waterUsed,false);
  ok(game,'salvage');ok(game,'water');assert.equal(game.getState().stamina,4);assert.equal(game.getState().waterUsed,true);
});
test('海产可按同类价格出售及买回，商船每天重置，持有量保留',()=>{
  const game=fixture(s=>{s.slot=2;s.honorLevel=3;s.money=100;s.inventory.fish=2;});const before=game.getState();
  assert.equal(game.merchant().stock.fish,0);const sold=ok(game,'trade',{order:{fish:-1}});
  assert.equal(game.getState().money,before.money+18+sold.voyages.reduce((n,v)=>n+v.money,0));assert.equal(game.merchant().stock.fish,1);
  ok(game,'trade',{order:{fish:1}});assert.equal(game.getState().inventory.fish,2);assert.equal(game.merchant().stock.fish,0);
  while(game.getState().slot<5)ok(game,'wait');ok(game,'overnight');assert.equal(game.getState().market.base.fish,0);assert.equal(game.getState().inventory.fish,2);
});

test('材料是七类三级通用材料加三种供能材料，名称与稀有度对应',()=>{
  assert.equal(Object.keys(S.MATERIALS).length,24);assert.equal(Object.keys(S.FUELS).length,3);
  for(const type of ['glass','metal','rubber','wire','pigment','stone','plastic'])for(let tier=1;tier<=3;tier++){
    const m=S.MATERIALS[type+tier];assert.ok(m.name.startsWith('【'+tier+'级】'));assert.equal(m.rarity,['green','blue','purple'][tier-1]);
  }
  assert.deepEqual(Object.values(S.FUELS).map(f=>[f.name,f.rarity,f.days]),[['木材','green',1],['煤炭','blue',2],['燃料','purple',3]]);
});
test('维护仅消耗一种指定材料，各等级固定份数、恢复量和设施等级限制生效',()=>{
  for(const [id,type]of [['lens','glass'],['control','wire'],['wall','pigment'],['generator','metal']])for(let level=1;level<=4;level++){
    for(let tier=1;tier<=3;tier++){
      const game=fixture(s=>{s.facilities[id]={level,condition:50};for(const key of Object.keys(S.MATERIALS))s.inventory[key]=5;}),before=game.getState(),material=type+tier,r=game.act('maintain',{id,material});
      if(tier>level){assert.equal(r.ok,false);assert.deepEqual(game.getState(),before);continue;}
      assert.equal(r.ok,true);assert.equal(game.getState().facilities[id].condition,50+[15,20,30][tier-1]);
      for(const key of Object.keys(S.MATERIALS))assert.equal(game.getState().inventory[key],before.inventory[key]-(key===material?[5,3,2][tier-1]:0));
    }
  }
});
test('绿材不足五份时维护完整失败；默认维护可选择足量蓝材，不混用库存',()=>{
  const game=fixture(s=>{s.facilities.lens={level:3,condition:70};s.inventory.glass1=4;s.inventory.glass2=3;s.inventory.glass3=2;}),before=game.getState();
  assert.equal(game.act('maintain',{id:'lens',material:'glass1'}).ok,false);assert.deepEqual(game.getState(),before);
  const report=ok(game,'maintain',{id:'lens'}),after=game.getState();
  assert.equal(after.facilities.lens.condition,90);assert.equal(after.inventory.glass1,4);assert.equal(after.inventory.glass2,0);assert.equal(after.inventory.glass3,2);
  assert.equal(after.slot,before.slot);assert.equal(after.stamina,before.stamina-1);assert.match(report.title,/玻璃 3份，恢复20点/);
});

test('维护封顶时仍消耗本档固定份数，回执只报告实际恢复量',()=>{
  for(const [tier,quantity]of [[1,5],[2,3],[3,2]]){
    const material='glass'+tier,game=fixture(s=>{s.facilities.lens={level:3,condition:95};s.inventory[material]=quantity;});
    const report=ok(game,'maintain',{id:'lens',material});assert.equal(game.getState().facilities.lens.condition,100);assert.equal(game.getState().inventory[material],0);assert.match(report.title,/恢复5点状态/);
  }
});

test('墙体先石块后颜料，在预留分界处切换且不同时要求两类',()=>{
  const game=fixture(s=>{s.facilities.wall={level:2,condition:25};s.inventory.stone1=5;s.inventory.stone2=3;s.inventory.pigment1=5;});
  assert.equal(game.act('maintain',{id:'wall',material:'pigment1'}).ok,false);ok(game,'maintain',{id:'wall',material:'stone1'});assert.equal(game.getState().facilities.wall.condition,40);
  const before=game.getState();assert.equal(game.act('maintain',{id:'wall',material:'stone2'}).ok,false);assert.deepEqual(game.getState(),before);ok(game,'maintain',{id:'wall',material:'pigment1'});assert.equal(game.getState().facilities.wall.condition,55);
});
test('等级不再增加评分或减缓衰减，升级不恢复状态也不影响供电',()=>{
  const low=establishedGame().getState(),high=structuredClone(low);for(const f of Object.values(high.facilities))f.level=4;
  for(const ship of low.schedule)assert.equal(S.scoreShip(low,ship).score,S.scoreShip(high,ship).score);
  low.slot=5;high.slot=5;const a=establishedGame({state:low}),b=establishedGame({state:high});ok(a,'overnight');ok(b,'overnight');
  for(const id of Object.keys(S.CONFIG.facilities))assert.equal(a.getState().facilities[id].condition,b.getState().facilities[id].condition);
  assert.equal(a.getState().powerDays,b.getState().powerDays);assert.deepEqual(a.getState().inventory,b.getState().inventory);
});
test('自动供能只在日初按木材、煤炭、燃料选择，一份覆盖1、2、3天',()=>{
 const dawn=g=>{while(g.getState().slot<5)ok(g,'wait');ok(g,'overnight');};
 for(const [id,days]of [['wood',1],['coal',2],['fuel',3]]){
 const game=fixture(s=>{s.powerDays=0;s.powerReady=false;for(const key of Object.keys(S.FUELS))s.inventory[key]=key===id?2:0;});assert.equal(game.getState().inventory[id],2);dawn(game);assert.equal(game.getState().powerDays,days);assert.equal(game.getState().inventory[id],1);
 for(let day=1;day<days;day++){dawn(game);assert.equal(game.getState().powerDays,days-day);assert.equal(game.getState().inventory[id],1);}dawn(game);assert.equal(game.getState().powerDays,days);assert.equal(game.getState().inventory[id],0);
 }
 const game=fixture(s=>{s.powerDays=0;s.inventory.wood=1;s.inventory.coal=1;s.inventory.fuel=1;});dawn(game);assert.equal(game.getState().inventory.wood,0);assert.equal(game.getState().inventory.coal,1);
});

test('手动预约次日日初投料，日中免费且不扣料，刷新保留，仅日初扣一次',()=>{
 let game=establishedGame(),before=game.getState();ok(game,'refuel',{material:'coal'});const after=game.getState();assert.equal(after.fuelChoice,'coal');assert.equal(after.powerDays,before.powerDays);assert.equal(after.inventory.coal,before.inventory.coal);assert.equal(after.slot,before.slot);assert.equal(after.stamina,before.stamina);
 game=establishedGame({state:after});assert.deepEqual(game.getState(),after);const snap=game.getState();assert.equal(game.act('refuel',{material:'metal1'}).ok,false);assert.deepEqual(game.getState(),snap);
 while(game.getState().slot<5)ok(game,'wait');ok(game,'overnight');const dawn=game.getState();assert.equal(dawn.powerDays,2);assert.equal(dawn.inventory.coal,0);assert.equal(dawn.inventory.wood,before.inventory.wood);assert.equal(dawn.fuelChoice,null);assert.deepEqual(establishedGame({state:dawn}).getState(),dawn);
});

test('四十种垃圾四档价格区间递增，定价存档稳定且不同种子有变化',()=>{
  assert.equal(Object.keys(S.JUNKS).length,40);const a=establishedGame({seed:123}).getState(),b=establishedGame({seed:789}).getState();let changed=false;
  for(const [id,spec]of Object.entries(S.JUNKS)){const n=a.junkPrices[id];assert.ok(n>=spec.sellRange[0]&&n<=spec.sellRange[1]);if(n!==b.junkPrices[id])changed=true;}
  assert.equal(changed,true);assert.deepEqual(establishedGame({state:a}).getState().junkPrices,a.junkPrices);
});
test('垃圾仅可出售，不能买回、维护、升级或供电；非法订单整体失败',()=>{
  const game=fixture(s=>{s.slot=2;s.inventory['junk-rope']=2;s.inventory['junk-captainwatch']=1;});const before=game.getState(),price=before.junkPrices['junk-rope'];
  for(const [type,payload]of [['trade',{order:{wood:1,'junk-rope':1}}],['maintain',{id:'generator',material:'junk-rope'}],['refuel',{material:'junk-rope'}]]){assert.equal(game.act(type,payload).ok,false);assert.deepEqual(game.getState(),before);}
  const sold=ok(game,'trade',{order:{'junk-rope':-1}});assert.equal(game.getState().inventory['junk-rope'],1);assert.equal(game.getState().money,before.money+price+sold.voyages.reduce((n,v)=>n+v.money,0));
  assert.ok(Object.keys(S.upgradeCost('generator',1)).filter(id=>id!=='money').length===3);assert.ok(Object.keys(S.upgradeCost('generator',1)).every(id=>!S.JUNKS[id]));
});
test('旧v3材料迁移为v6，保留数量、供电、食物、布局无关数据和原对象',()=>{
  const old=establishedGame().getState();old.version=3;old.inventory={fuel:7,wood:5,parts:9,paint:6,junk:4,...Object.fromEntries(Object.keys(S.FOODS).map(id=>[id,2]))};for(const key of Object.keys(old.market))old.market[key]={...old.inventory};delete old.powerDays;delete old.junkPrices;old.fuelPaid=true;old.money=456;old.waterUsed=true;
  const raw=JSON.stringify(old),migrated=establishedGame({state:old}).getState();assert.equal(migrated.version,8);assert.equal(migrated.inventory.metal1,9);assert.equal(migrated.inventory.pigment1,6);assert.equal(migrated.inventory['junk-rope'],4);assert.equal(migrated.inventory.fuel,7);assert.equal(migrated.inventory.wood,5);assert.equal(migrated.powerDays,1);assert.equal(migrated.money,456);assert.equal(migrated.waterUsed,true);assert.equal(JSON.stringify(old),raw);
});
test('危险打捞可覆盖四档垃圾，收获数量不变，持续随机结果可重现',()=>{
  const seen=new Set();for(let seed=1;seed<=1400;seed++){const state=establishedGame({seed:Math.imul(seed,2654435761)>>>0}).getState();state.honorLevel=6;const game=establishedGame({state}),before=game.getState(),r=ok(game,'salvage',{difficulty:'deep'});assert.ok([0,6].includes(Object.values(r.loot).reduce((a,b)=>a+b,0)));for(const id of Object.keys(r.loot))if(S.JUNKS[id])seen.add(S.JUNKS[id].rarity);assert.deepEqual(establishedGame({state:before}).act('salvage',{difficulty:'deep'}).loot,r.loot);}
  assert.deepEqual([...seen].sort(),['green','blue','purple','orange'].sort());
});


test('80／100／120收益边界统一；奇数基础收益四舍五入且失败不罚已有金钱',()=>{
 for(const [score,mult,money]of [[0,0,0],[79,0,0],[80,.5,18],[99,.5,18],[100,1,35],[119,1,35],[120,1.3,46],[130,1.3,46]]){
 const r=S.rewardFor(score,35);assert.equal(r.band.multiplier,mult);assert.equal(r.money,money);
 }
});
test('四设施共享状态边界，各自状态名称与积分生效，80至100提供相同缓冲',()=>{
 const expected={lens:[10,-10,-25,-45],control:[10,-5,-15,-20],wall:[0,-20,-40,-60],generator:[10,-5,-25,-45]};
 for(const id of Object.keys(expected))for(const [value,index]of [[0,3],[19,3],[20,2],[59,2],[60,1],[79,1],[80,0],[100,0]]){
 const status=S.facilityStatus(id,value);assert.equal(status.index,index);assert.equal(status.points,expected[id][index]);assert.equal(status.name,S.CONFIG.facilities[id].states[index]);
 }
});
test('日间四档为100／80／60／40分，其他设施、射灯与天气不影响日间',()=>{
 const state=establishedGame().getState(),ship={...state.schedule[0],slot:0};
 for(const [value,score,mult]of [[100,100,1],[79,80,.5],[59,60,0],[19,40,0]]){
 state.facilities.wall.condition=value;state.facilities.lens.condition=0;state.facilities.control.condition=0;state.facilities.generator.condition=0;state.powerReady=false;state.weather='typhoon';const r=S.scoreShip(state,ship);assert.equal(r.score,score);assert.equal(r.band.multiplier,mult);assert.equal(r.terms.length,2);
 }
});
test('夜间关键组合：最佳130，单项次档110，全次档80，严重故障与错灯为零收入',()=>{
 const examples=[[[100,100,100],'white',true,130,1.3],[[70,100,100],'white',true,110,1],[[100,70,70],'white',true,100,1],[[70,70,70],'white',true,80,.5],[[40,100,100],'white',true,95,.5],[[10,100,100],'white',true,75,0],[[100,100,100],'red',true,65,0],[[100,100,100],'white',false,75,0]];
 for(const [values,color,power,score,mult]of examples){const state=establishedGame().getState();['lens','control','generator'].forEach((id,i)=>state.facilities[id].condition=values[i]);state.color=color;state.powerReady=power;const r=S.scoreShip(state,{slot:5,name:'测试船',base:20,color:'white'});assert.equal(r.score,score);assert.equal(r.band.multiplier,mult);assert.equal(r.terms.reduce((n,t)=>n+t.points,0),score);}
});
test('枚举160种合法夜间状态：只有三设备最好且灯正确有额外收益，故障发电站始终未亮',()=>{
 let count=0,bonus=0;
 for(let lens=0;lens<4;lens++)for(let control=0;control<4;control++)for(let generator=0;generator<4;generator++)for(const light of generator===3?['off']:['correct','wrong','off']){
 const state=establishedGame().getState();for(const [id,tier]of Object.entries({lens,control,generator}))state.facilities[id].condition=[80,60,20,0][tier];state.powerReady=light!=='off';state.color=light==='wrong'?'red':'white';const r=S.scoreShip(state,{slot:5,name:'测试船',base:20,color:'white'},false);count++;assert.equal(r.lightState,light);assert.ok(r.score>=0);assert.equal(r.terms.reduce((n,t)=>n+t.points,0),r.score);if(r.band.multiplier>1){bonus++;assert.deepEqual([lens,control,generator,light],[0,0,0,'correct']);}if(lens===3||generator===3)assert.equal(r.money,0);
 }
 assert.equal(count,160);assert.equal(bonus,1);
});
test('六种天气按当天基础损耗向上取整，不采用次日天气，不随机损坏发电站',()=>{
 const losses={clear:[4,2,3,1],cloudy:[5,3,4,2],rain:[8,4,6,2],downpour:[12,6,9,3],smog:[16,8,12,4],typhoon:[20,10,15,5]};
 for(const [weather,loss]of Object.entries(losses)){
 const game=nightFixture(s=>{s.weather=weather;s.slot=7;for(const f of Object.values(s.facilities))f.condition=100;});const before=game.getState(),r=ok(game,'wait'),after=game.getState();assert.deepEqual(['lens','control','wall','generator'].map(id=>100-after.facilities[id].condition),loss);assert.equal(r.dailyDecay.length,1);assert.equal(r.dailyDecay[0].weather,weather);assert.equal(r.dailyDecay[0].day,1);assert.equal(r.voyages.find(v=>v.day===1).score,130);assert.equal(after.weather,'cloudy');assert.equal(after.seed,before.seed);
 }
 const broken=nightFixture(s=>{s.slot=7;s.weather='typhoon';for(const f of Object.values(s.facilities))f.condition=1;});ok(broken,'wait');assert.ok(Object.values(broken.getState().facilities).every(f=>f.condition===0));
});
test('发电站故障在日初锁定未亮，日中修复到可用仍未亮，次日恢复',()=>{
 let game=nightFixture(s=>{s.facilities.generator.condition=19;s.powerReady=false;s.powerDays=2;});ok(game,'maintain',{id:'generator'});assert.equal(game.getState().facilities.generator.condition,34);assert.equal(S.hasPower(game.getState()),false);game=establishedGame({state:game.getState()});assert.equal(S.hasPower(game.getState()),false);
 while(game.getState().slot<5)ok(game,'wait');assert.ok(game.preview().every(v=>v.lightState==='off'));ok(game,'overnight');assert.equal(S.hasPower(game.getState()),true);assert.equal(game.getState().powerDays,1);
});
test('控制室故障禁止手动和自动换色，保留灯光；维护后可当天换色',()=>{
 const game=nightFixture(s=>{s.slot=5;s.color='red';s.facilities.control.condition=19;});const before=game.getState();assert.equal(S.hasPower(before),true);assert.equal(game.act('color',{color:'white'}).ok,false);assert.deepEqual(game.getState(),before);const r=ok(game,'watch');assert.ok(r.voyages.filter(v=>v.day===1).every(v=>v.lightState==='wrong'));assert.equal(game.getState().color,'red');
 const repaired=nightFixture(s=>{s.health=0;s.color='red';s.facilities.control.condition=0;s.inventory.wire1=10;});ok(repaired,'maintain',{id:'control'});assert.equal(repaired.getState().facilities.control.condition,15);assert.equal(repaired.act('color',{color:'white'}).ok,false);ok(repaired,'maintain',{id:'control'});ok(repaired,'color',{color:'white'});assert.equal(repaired.getState().color,'white');
});
test('值夜班不能点亮停电射灯，也不覆盖故障发电站的未亮状态',()=>{
 for(const fault of [false,true]){const game=nightFixture(s=>{s.slot=5;if(fault)s.facilities.generator.condition=19;else s.powerDays=0;s.powerReady=false;});const r=ok(game,'watch');assert.ok(r.voyages.filter(v=>v.day===1).every(v=>v.lightState==='off'&&v.money===0));}
});
test('投料预约可以取消、累加剩余天数；库存被卖掉后日初自动回退，不出现负库存',()=>{
 const game=fixture(s=>{s.powerDays=3;});ok(game,'refuel',{material:'coal'});ok(game,'refuel',{material:null});assert.equal(game.getState().fuelChoice,null);ok(game,'refuel',{material:'coal'});while(game.getState().slot<5)ok(game,'wait');ok(game,'overnight');assert.equal(game.getState().powerDays,4);assert.equal(game.getState().inventory.coal,0);
 const fallback=fixture(s=>{s.slot=2;});ok(fallback,'refuel',{material:'coal'});ok(fallback,'trade',{order:{coal:-1}});while(fallback.getState().slot<5)ok(fallback,'wait');const r=ok(fallback,'overnight');assert.equal(fallback.getState().powerDays,1);assert.equal(fallback.getState().inventory.wood,1);assert.equal(fallback.getState().inventory.coal,0);assert.ok(r.notices.some(t=>t.includes('预约的煤炭库存不足')));
});
test('v4迁移保留当前天财产、余能与历史结算，不日中投料，旧天气和船只接入新目录',()=>{
 const old=establishedGame().getState();old.version=4;old.slot=4;old.weather='fog';old.powerDays=0;old.waterUsed=true;old.money=456;old.schedule=[{id:'legacy',slot:5,name:'夜航渔船',base:30,color:'white'}];old.history=[{score:175,money:77,weather:'storm'}];delete old.worldSeed;delete old.powerReady;delete old.fuelChoice;const raw=JSON.stringify(old),out=establishedGame({state:old}).getState();assert.equal(out.version,8);assert.equal(out.money,456);assert.equal(out.powerDays,0);assert.equal(out.powerReady,false);assert.equal(out.waterUsed,true);assert.equal(out.weather,'smog');assert.equal(out.schedule[0].rarity,'blue');assert.equal(out.schedule[0].base,35);assert.deepEqual(out.history,old.history);assert.equal(out.inventory.wood,old.inventory.wood);assert.equal(JSON.stringify(old),raw);
 for(const [key,value]of [['powerReady','yes'],['fuelChoice','metal1'],['worldSeed',-1]]){const bad=structuredClone(out);bad[key]=value;assert.throws(()=>establishedGame({state:bad}));}
});
test('前期船数沿用日期阶段且不看天气；可用时段按里程碑决定',()=>{
 for(const [day,count,maxSlot]of [[1,2,2],[2,2,2],[3,3,4],[4,3,4],[5,4,5],[6,4,5],[7,5,7],[9,5,7]]){
 const base=S.scheduleFor(day,6,'clear');assert.equal(base.length,count);assert.ok(base.every(v=>v.slot<=maxSlot));for(const weather of Object.keys(S.WEATHER)){assert.deepEqual(S.scheduleFor(day,6,weather).map(v=>v.slot),base.map(v=>v.slot));assert.ok(S.scheduleFor(day,6,weather).every(v=>v.slot<=maxSlot));}
 }
});
test('中后期好天气平均船数更多，同天气有上下浮动；四档船种与时段独立',()=>{
 const seen=Object.fromEntries(Object.keys(S.SHIPS).map(id=>[id,new Set()])),averages=[];
 for(const [weather,w]of Object.entries(S.WEATHER)){let total=0;const counts=new Set();for(let day=10;day<1500;day++){const ships=S.scheduleFor(day,6,weather);assert.ok(ships.length>=w.ships-1&&ships.length<=w.ships+1);counts.add(ships.length);total+=ships.length;for(const ship of ships){assert.equal(ship.name,S.SHIPS[ship.rarity].name);assert.ok(Number.isInteger(ship.base)&&ship.base>=S.SHIPS[ship.rarity].baseRange[0]&&ship.base<=S.SHIPS[ship.rarity].baseRange[1]);seen[ship.rarity].add(ship.slot);}}assert.equal(counts.size,3);averages.push(total/1490);}
 for(let i=1;i<averages.length;i++)assert.ok(averages[i-1]>averages[i]);for(const slots of Object.values(seen))assert.equal(slots.size,8);
 for(const weather of Object.keys(S.WEATHER)){const base=S.scheduleFor(18,1,weather),advanced=S.scheduleFor(18,6,weather);assert.equal(advanced.length,base.length);assert.ok(advanced.every(s=>!s.advanced));}
});

test('独立天气种子确保预告稳定，跨日兑现；极端天气远少于晴阴',()=>{
 const counts=Object.fromEntries(Object.keys(S.WEATHER).map(id=>[id,0]));for(let day=3;day<10000;day++)counts[S.weatherFor(day)]++;assert.ok(counts.clear>counts.rain&&counts.cloudy>counts.rain&&counts.rain>counts.downpour&&counts.downpour>counts.smog&&counts.smog>counts.typhoon);assert.ok(counts.typhoon<200);
 const state=establishedGame({seed:12345}).getState();state.honorLevel=6;state.schedule=S.scheduleFor(1,6,state.weather,state.worldSeed,true);const game=establishedGame({state});const before=game.getState(),forecast=game.forecast(4);for(let i=0;i<8;i++)game.forecast(4);assert.deepEqual(game.getState(),before);
 for(let day=1;day<4;day++){while(game.getState().slot<5)ok(game,'wait');ok(game,'overnight');assert.equal(game.getState().weather,forecast[day].weather);assert.deepEqual(game.getState().schedule,forecast[day].ships);}
});
test('持续不维护会失去全部行船收入，免费休息不会避免日末设备损耗',()=>{
 const game=establishedGame();while(game.getState().day<40){while(game.getState().slot<5)ok(game,'wait');ok(game,'overnight');}const r=ok(game,'wait');assert.ok(['lens','control','wall'].every(id=>game.getState().facilities[id].condition<20));assert.ok(game.preview().every(v=>v.money===0));assert.equal(r.voyages.reduce((n,v)=>n+v.money,0),0);
});


test('联合商队仅在每天下午1、下午2、傍晚1出现，三类商人不受天气与荣誉限制',()=>{
 for(const day of [1,3,9,10,30])for(const weather of Object.keys(S.WEATHER))for(const unlocked of [false,true])for(let slot=0;slot<8;slot++){
 const state=establishedGame().getState();state.day=day;state.slot=slot;state.weather=weather;state.unlocks.specialTrade=unlocked;const merchant=S.merchantFor(state);
 if([2,3,4].includes(slot)){assert.ok(merchant);assert.equal(merchant.id,'base');assert.equal(merchant.name,'联合商队');assert.equal(merchant.until,4);assert.deepEqual(Object.values(merchant.traders).map(t=>t.name),['食品商','材料商','收购商']);}else assert.equal(merchant,null);
 }
});
test('连续免费贸易不恢复食物、不结船、不损耗供能，零体力也不触发强制休息',()=>{
 const game=fixture(s=>{s.slot=2;s.honorLevel=6;s.stamina=0;s.money=500;s.foodEffect={active:true,elapsed:1};s.fuelChoice='coal';});const before=game.getState();
 for(const [trader,order]of [['food',{food1:1}],['materials',{coal:1}],['sell',{wood:-1}],['food',{food2:1}]]){const r=ok(game,'trade',{trader,order});assert.deepEqual(r.passedSlots,[]);assert.deepEqual(r.voyages,[]);assert.deepEqual(r.dailyDecay,[]);assert.equal(r.rested,false);assert.equal(r.exhausted,false);assert.deepEqual(r.start,r.end);}
 const after=game.getState();for(const key of ['day','slot','stamina','foodEffect','facilities','powerDays','powerReady','fuelChoice','waterUsed','nightWorked','seed','worldSeed','history','actionCount','schedule'])assert.deepEqual(after[key],before[key],key);
});
test('免费贸易不会提前结算当前格行船，之后推进一次只结算一次',()=>{
 const game=fixture(s=>{s.slot=2;s.money=500;s.facilities.wall.condition=100;});const ship=game.getState().schedule.find(v=>v.slot===2);assert.ok(ship);
 ok(game,'trade',{trader:'materials',order:{wood:1}});ok(game,'trade',{trader:'food',order:{food1:1}});ok(game,'trade',{trader:'sell',order:{wood:-1}});assert.equal(game.getState().history.length,0);
 const r=ok(game,'wait');assert.equal(r.voyages.filter(v=>v.id===ship.id).length,1);assert.equal(game.getState().history.filter(v=>v.id===ship.id).length,1);const after=game.getState().money;ok(game,'trade',{trader:'materials',order:{wood:1}});assert.equal(game.getState().money,after-5);assert.equal(game.getState().history.filter(v=>v.id===ship.id).length,1);
});
test('三类商人的范围分别为食物、材料及供能、收购，越界订单整体失败',()=>{
 const game=fixture(s=>{s.slot=2;s.honorLevel=6;s.money=500;s.inventory['junk-rope']=2;});
 for(const [trader,order]of [['food',{wood:1}],['food',{food1:-1}],['materials',{food1:1}],['materials',{wood:-1}],['sell',{food1:1}],['materials',{'junk-rope':1}],['missing',{food1:1}],['food',{food1:1,wood:1}]]){const before=game.getState();assert.equal(game.act('trade',{trader,order}).ok,false);assert.deepEqual(game.getState(),before);}
 ok(game,'trade',{trader:'food',order:{food1:1}});ok(game,'trade',{trader:'materials',order:{coal:1,metal1:1}});ok(game,'trade',{trader:'sell',order:{food1:-1,wood:-1,'junk-rope':-1}});
});
test('同日三个贸易时段共享库存，离港与刷新不补货，次日统一重置',()=>{
 let game=fixture(s=>{s.slot=2;s.money=1000;});const stock=game.merchant().stock.wood;ok(game,'trade',{trader:'materials',order:{wood:stock}});assert.equal(game.merchant().stock.wood,0);ok(game,'wait');assert.equal(game.merchant().stock.wood,0);game=establishedGame({state:game.getState()});assert.equal(game.merchant().stock.wood,0);ok(game,'wait');assert.equal(game.merchant().stock.wood,0);ok(game,'wait');assert.equal(game.getState().slot,5);assert.equal(game.merchant(),null);const before=game.getState();assert.equal(game.act('trade',{trader:'food',order:{food1:1}}).ok,false);assert.deepEqual(game.getState(),before);ok(game,'overnight');while(game.getState().slot<2)ok(game,'wait');assert.equal(game.merchant().stock.wood,S.CONFIG.stock.wood);
});
test('三商合并后预告每日固定贸易时段，旧特殊商船解锁不再改变窗口与商店',()=>{
 const a=fixture(s=>{s.day=3;s.slot=4;s.unlocks.specialTrade=false;}),state=a.getState();state.unlocks.specialTrade=true;const b=establishedGame({state});assert.deepEqual(a.merchant(),b.merchant());for(const day of b.forecast(4))assert.deepEqual(day.tradeSlots,[2,3,4]);
});


test('普通物品卖价为标准买价60%向下取整，全部三级材料、供能和食物接入',()=>{
 const merchant=fixture(s=>{s.slot=2;}).merchant();const expected={wood:3,coal:6,fuel:9,food1:10,food2:18,food3:25,foodSlow:21,glass1:6,metal1:9,pigment1:7,stone1:3,plastic1:4,glass2:18,metal2:28,pigment2:23,metal3:67,pigment3:54};for(const [id,price]of Object.entries(expected))assert.equal(merchant.sellPrices[id],price,id);
 for(const id of [...Object.keys(S.MATERIALS),...Object.keys(S.FOODS)])assert.equal(merchant.sellPrices[id],Math.floor(S.CONFIG.prices[id]*3/5),id);
});
test('多份出售先按单件六折取整再乘数量，买回按标准价，垃圾独立随机售价保留',()=>{
 for(const [id,quantity,expected]of [['pigment1',2,14],['metal1',3,27],['food1',2,20],['coal',2,12],['crab',2,50]]){const game=fixture(s=>{s.slot=2;s.honorLevel=6;s.money=1000;s.inventory[id]=quantity;}),before=game.getState();ok(game,'trade',{order:{[id]:-quantity}});assert.equal(game.getState().money,before.money+expected);assert.equal(game.getState().slot,before.slot);ok(game,'trade',{order:{[id]:quantity}});assert.equal(game.getState().money,before.money+expected-S.CONFIG.prices[id]*quantity);}
 const game=fixture(s=>{s.slot=2;});for(const id of Object.keys(S.JUNKS))assert.equal(game.merchant().sellPrices[id],game.getState().junkPrices[id]);
});
