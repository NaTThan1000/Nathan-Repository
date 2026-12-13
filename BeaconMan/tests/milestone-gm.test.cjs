const {test}=require('node:test'),assert=require('node:assert/strict');
const S=require('../src/simulation.js');
function raw(change){const s=S.createGame({seed:12345}).getState();change?.(s);return S.createGame({state:s});}
function stage(level,change){return raw(s=>{s.day=3;s.owned.board=true;s.honorLevel=level;s.honor=S.CONFIG.honorThresholds[level-1];change?.(s);});}
function ok(g,type,payload){const r=g.act(type,payload);assert.equal(r.ok,true,r.error);return r;}

test('每艘船基础奖励按稀有度随机取含端点整数，四档所有金额均可出现',()=>{
 const ranges={green:[15,25],blue:[30,40],purple:[50,60],orange:[75,85]},seen=Object.fromEntries(Object.keys(ranges).map(id=>[id,new Set()]));
 for(const [id,range]of Object.entries(ranges))assert.deepEqual(S.SHIPS[id].baseRange,range);
 for(let i=1;i<=1200;i++)for(const ship of S.scheduleFor(10+i%30,6,'clear',Math.imul(i,2654435761)>>>0)){const [min,max]=ranges[ship.rarity];assert.ok(Number.isInteger(ship.base)&&ship.base>=min&&ship.base<=max);seen[ship.rarity].add(ship.base);}
 for(const [id,[min,max]]of Object.entries(ranges))assert.deepEqual([...seen[id]].sort((a,b)=>a-b),Array.from({length:max-min+1},(_,i)=>min+i),id);
});

test('随机基础奖励在船期生成时固定，预告、日中工作及刷新不重抽，次日按预告兑现',()=>{
 let g=stage(6,s=>{s.day=10;s.slot=0;s.owned.tv=true;s.weather=S.weatherFor(s.day,s.worldSeed);s.schedule=S.scheduleFor(s.day,6,s.weather,s.worldSeed);s.facilities.wall.condition=100;});
 const forecast=g.forecast(2),before=g.getState();for(let i=0;i<5;i++){assert.deepEqual(g.forecast(2),forecast);g.preview();}assert.deepEqual(g.getState(),before);ok(g,'fish');assert.deepEqual(g.getState().schedule,before.schedule);assert.deepEqual(g.forecast(2),forecast);g=S.createGame({state:g.getState()});assert.deepEqual(g.forecast(2),forecast);
 const money=g.getState().money,report=ok(g,'overnight');for(const v of report.voyages)assert.equal(v.base,before.schedule.find(s=>s.id===v.id).base);assert.equal(g.getState().money,money+report.voyages.reduce((sum,v)=>sum+v.money,0));assert.deepEqual(g.getState().schedule,forecast[1].ships);
});

test('随机范围端点仍按原评分倍率结算，半额及1.3倍四舍五入',()=>{
 for(const [base,half,bonus]of [[15,8,20],[25,13,33],[30,15,39],[40,20,52],[50,25,65],[60,30,78],[75,38,98],[85,43,111]])for(const [score,money]of [[79,0],[80,half],[100,base],[120,bonus]])assert.equal(S.rewardFor(score,base).money,money,base+'金币／'+score+'分');
});

test('旧v8当天已公布的固定基础金额保留，之后生成的船期采用随机范围',()=>{
 const initial=raw(s=>{s.facilities.wall.condition=100;s.schedule=[{id:'old-green',slot:0,rarity:'green',name:'沿岸渔船',base:20,color:'white'},{id:'old-blue',slot:1,rarity:'blue',name:'商贸货轮',base:35,color:'white'}];}).getState();
 let g=S.createGame({state:initial});for(let i=0;i<3;i++)g=S.createGame({state:g.getState()});assert.deepEqual(g.getState().schedule,initial.schedule);const one=ok(g,'wait'),two=ok(g,'wait');assert.equal(one.voyages[0].base,20);assert.equal(one.voyages[0].money,20);assert.equal(two.voyages[0].base,35);assert.equal(two.voyages[0].money,35);ok(g,'overnight');const s=g.getState();assert.deepEqual(s.schedule,S.scheduleFor(s.day,S.getHonorLevel(s),s.weather,s.worldSeed));
});

test('六级荣誉门槛0／12／30／70／130／220，8点不升级，已达成等级不回落',()=>{
 assert.deepEqual(S.CONFIG.honorThresholds,[0,12,30,70,130,220]);
 assert.equal(S.getHonorLevel(raw(s=>s.honor=8).getState()),1);
 for(let i=1;i<6;i++){
  assert.equal(S.getHonorLevel(raw(s=>s.honor=S.CONFIG.honorThresholds[i]-1).getState()),i);
  const g=raw(s=>s.honor=S.CONFIG.honorThresholds[i]);assert.equal(g.getState().honorLevel,i+1);
  const saved=g.getState();saved.honor=0;assert.equal(S.createGame({state:saved}).getState().honorLevel,i+1);
 }
});
test('旧8点里程碑及兼容标记不能让10点显示2级，普通旧档不再豁免门槛',()=>{
 for(const honor of [8,10,11,12,29,30]){
  const s=raw().getState();Object.assign(s,{honor,honorLevel:2,legacyFacilityAccess:true});s.unlocks={specialTrade:true,advancedShips:true,level3:true};const original=structuredClone(s),after=S.createGame({state:s}).getState();assert.equal(after.honorLevel,honor<12?1:honor<30?2:3);assert.equal(after.legacyFacilityAccess,false);assert.equal(S.featureUnlocked(after,'lens'),honor>=30);assert.equal(S.featureUnlocked(after,'deep'),false);assert.deepEqual(s,original);
 }
 const s=raw().getState();s.honor=10;s.unlocks.specialTrade=true;assert.equal(S.createGame({state:s}).getState().honorLevel,1);
});
test('按新门槛确实到过12后回落到10仍保留2级，旧档能用通航历史证明达成',()=>{
 let g=raw(s=>{s.honor=10;s.facilities.wall.condition=100;s.schedule=[{id:'reach',slot:0,rarity:'green',name:'测试船',base:20,color:'white'}];});ok(g,'wait');assert.equal(g.getState().honor,12);assert.equal(g.getState().honorLevel,2);
 let s=g.getState();s.facilities.wall.condition=0;s.schedule=[{id:'loss',slot:1,rarity:'green',name:'测试船',base:20,color:'white'}];g=S.createGame({state:s});ok(g,'wait');assert.equal(g.getState().honor,10);assert.equal(g.getState().honorLevel,2);assert.equal(S.createGame({state:g.getState()}).getState().honorLevel,2);
 s=g.getState();s.legacyFacilityAccess=true;assert.equal(S.createGame({state:s}).getState().honorLevel,2);
 const milestone=raw(s=>{s.honor=10;s.honorLevel=4;s.legacyFacilityAccess=true;s.journal=[{day:5,slot:2,type:'milestone',text:'荣誉里程碑：达到4级（70荣誉），透镜室和发电站可购买。'}];});assert.equal(milestone.getState().honorLevel,4);
});
test('旧档已购但荣誉未解锁的设备不能工作、损耗或投料，资源与已有等级保留',()=>{
 const s=raw().getState();s.version=7;s.owned={wall:true,warehouse:true,lens:true,control:true,generator:true,tv:true};s.facilities.lens.level=4;s.powerDays=3;s.powerReady=true;const g=S.createGame({state:s}),before=g.getState();assert.equal(S.hasPower(before),false);assert.deepEqual(S.maintenanceOptions(before,'lens'),[]);
 for(const [type,payload]of [['maintain',{id:'lens'}],['upgrade',{id:'control'}],['color',{color:'red'}],['refuel',{material:'wood'}],['salvage',{difficulty:'safe'}]])assert.equal(g.act(type,payload).ok,false);
 ok(g,'overnight');const after=g.getState();assert.equal(after.powerDays,3);assert.deepEqual(after.inventory,before.inventory);for(const id of ['lens','control','generator'])assert.deepEqual(after.facilities[id],before.facilities[id]);assert.equal(after.facilities.lens.level,4);assert.deepEqual(g.forecast(2),[]);
});
test('只有显式GM跳过门槛，关闭GM恢复锁定但保留金币物资和已购等级',()=>{
 const g=raw(s=>{s.money=321;s.honor=10;});ok(g,'gm-max-all');assert.equal(g.getState().honorLevel,1);assert.equal(S.featureUnlocked(g.getState(),'control'),true);const before=g.getState();ok(g,'gm-disable');const after=g.getState();assert.equal(after.gmUnlocked,false);assert.equal(S.featureUnlocked(after,'control'),false);assert.equal(S.facilityLevelCap(after),1);for(const key of ['money','inventory','owned','facilities','honor','honorLevel','stamina','health','day','slot','seed'])assert.deepEqual(after[key],before[key]);assert.equal(g.act('color',{color:'red'}).ok,false);assert.equal(S.createGame({state:after}).getState().gmUnlocked,false);
});
test('设施购买解锁与金币门槛分别检查，无效购买不耗资源或随机数',()=>{
 for(const [id,level]of Object.entries(S.CONFIG.featureUnlocks).filter(([id])=>S.CONFIG.purchases[id])){
  const locked=stage(level-1,s=>s.money=10000),before=locked.getState();assert.equal(locked.act('purchase',{id}).ok,false);assert.deepEqual(locked.getState(),before);
  const g=stage(level,s=>s.money=S.CONFIG.purchases[id].price);ok(g,'purchase',{id});assert.equal(g.getState().owned[id],true);assert.equal(g.getState().money,0);
 }
});
test('设施升级上限按六级里程碑为1／2／2／3／3／4，不越级扣费',()=>{
 for(let level=1;level<=6;level++){
  const cap=[1,2,2,3,3,4][level-1],g=stage(level,s=>{s.money=10000;for(const id of Object.keys(S.MATERIALS))s.inventory[id]=100;s.facilities.wall.level=cap;});
  assert.equal(S.facilityLevelCap(g.getState()),cap);const before=g.getState();assert.equal(g.act('upgrade',{id:'wall'}).ok,false);assert.deepEqual(g.getState(),before);
  if(cap>1){const s=g.getState();s.facilities.wall.level=cap-1;const available=S.createGame({state:s});ok(available,'upgrade',{id:'wall'});assert.equal(available.getState().facilities.wall.level,cap);}
 }
});
test('低级打捞只在2级起、危险打捞只在6级开放；钓鱼从开局可用',()=>{
 for(let level=1;level<=6;level++)for(const [type,payload,min]of [['fish',{},1],['salvage',{difficulty:'safe'},2],['salvage',{difficulty:'deep'},6]]){
  const g=stage(level),before=g.getState(),r=g.act(type,payload);assert.equal(r.ok,level>=min);if(!r.ok)assert.deepEqual(g.getState(),before);
 }
});
test('第二天独立解锁贸易，首日即使荣誉高也无贸易，三个日间窗口不变',()=>{
 for(let level=1;level<=6;level++)for(const day of [1,2,10])for(let slot=0;slot<8;slot++){
  const s=stage(level,v=>{v.day=day;v.slot=slot;}).getState();assert.equal(!!S.merchantFor(s),day>=2&&[2,3,4].includes(slot));
 }
});
test('荣誉1至6级的海滩掉落表及相同随机进度下的实际收获完全一致',()=>{
 for(const type of ['fishing','safe','deep'])for(let seed=1;seed<=50;seed++){
  let expected;
  for(let level=1;level<=6;level++){
   // 已开放工作权限用于隔离比较掉落；权限不会改变掉落权重。
   const g=stage(level,s=>{s.gmUnlocked=true;s.seed=seed*987654;});
   assert.deepEqual(S.lootPool(g.getState(),type).map(({category,tier,weight})=>[category,tier,weight]),S.CONFIG.lootTables[type]);
   const r=ok(g,type==='fishing'?'fish':'salvage',{difficulty:type});
   if(!expected)expected=r.loot;else assert.deepEqual(r.loot,expected);
  }
 }
});
test('3级无控制室时白光正确、另两设施最好可得100分基础收入；退档仍有半额收入',()=>{
 const s=stage(3,v=>{v.owned.lens=true;v.owned.generator=true;v.powerReady=true;v.powerDays=1;v.facilities.lens.condition=100;v.facilities.generator.condition=100;}).getState();
 const ship={id:'evening',slot:4,rarity:'blue',name:'测试船',base:35,color:'white'};
 let r=S.scoreShip(s,ship);assert.equal(r.score,100);assert.equal(r.money,35);assert.equal(r.honor,2);
 s.facilities.lens.condition=70;r=S.scoreShip(s,ship);assert.equal(r.score,80);assert.equal(r.money,18);
 s.facilities.lens.condition=100;s.facilities.generator.condition=70;r=S.scoreShip(s,ship);assert.equal(r.score,85);assert.equal(r.money,18);
 s.facilities.generator.condition=100;s.color='red';assert.equal(S.scoreShip(s,ship).money,0);s.color='white';s.powerReady=false;assert.equal(S.scoreShip(s,ship).money,0);
});
test('控制室未开放时所有天气只要求白光；5级暴雨和台风开放琥珀及红光',()=>{
 for(const weather of Object.keys(S.WEATHER))for(let level=1;level<=4;level++)for(let day=3;day<=60;day++)assert.ok(S.scheduleFor(day,level,weather).every(v=>v.color==='white'));
 for(const weather of ['downpour','typhoon']){const ships=S.scheduleFor(20,5,weather);assert.ok(ships.some(v=>v.slot>=5));for(const v of ships)assert.equal(v.color,S.requiredColor(20,v.slot,weather));}
});
test('船数独立于荣誉：同日期天气种子六个等级数量相同，低级可同格多船',()=>{
 let duplicate=false;
 for(let day=1;day<=120;day++)for(const weather of Object.keys(S.WEATHER))for(const seed of [1,12345,12112026]){
  const count=S.scheduleFor(day,1,weather,seed).length;
  for(let level=1;level<=6;level++){
   const ships=S.scheduleFor(day,level,weather,seed);assert.equal(ships.length,count);assert.ok(ships.every(v=>!v.advanced));assert.ok(ships.every(v=>v.slot<(level<3?4:level<5?5:8)));
   if(level===1&&new Set(ships.map(v=>v.slot)).size<ships.length)duplicate=true;
  }
 }
 assert.equal(duplicate,true);
});
test('行船四档稀有度按六套概率抽取，最高级沿用55／28／13／4，零权重船不出现',()=>{
 assert.deepEqual(S.CONFIG.shipRarityWeights,[[100,0,0,0],[90,10,0,0],[80,18,2,0],[70,24,6,0],[62,27,10,1],[55,28,13,4]]);
 for(let level=1;level<=6;level++){
  const counts=[0,0,0,0];let total=0;
  for(let day=10;day<=2000;day++)for(const v of S.scheduleFor(day,level,'clear')){counts[Object.keys(S.SHIPS).indexOf(v.rarity)]++;total++;}
  S.CONFIG.shipRarityWeights[level-1].forEach((weight,i)=>weight?assert.ok(Math.abs(counts[i]/total-weight/100)<.02):assert.equal(counts[i],0));
 }
});
test('晋升不重抽当日船期，次日按新等级生成；查询预告不消耗随机进度',()=>{
 const g=stage(3,s=>{s.day=6;s.honor=68;s.slot=2;s.owned.tv=true;s.schedule=[{id:'promote',slot:2,rarity:'green',name:'测试船',base:20,color:'white'}];s.facilities.wall.condition=100;});
 const before=g.getState();ok(g,'wait');assert.equal(g.getState().honorLevel,4);assert.deepEqual(g.getState().schedule,before.schedule);
 const forecast=g.forecast(2),saved=g.getState();for(let i=0;i<10;i++)assert.deepEqual(g.forecast(2),forecast);assert.deepEqual(g.getState(),saved);
 ok(g,'overnight');assert.deepEqual(g.getState().schedule,forecast[1].ships);assert.ok(g.getState().schedule.some(v=>v.slot===4));
});
test('GM全部解锁购齐、开放所有功能与上限，等级状态资金体力时间和随机进度保持',()=>{
 const g=raw(s=>{s.health=3;s.stamina=0;s.foodUsed=true;s.workStreak=1;s.facilities.wall.level=2;s.money=17;});
 const before=g.getState(),r=ok(g,'gm-unlock-all'),after=g.getState();assert.equal(after.gmUnlocked,true);assert.ok(Object.values(after.owned).every(Boolean));assert.equal(S.facilityLevelCap(after),4);
 for(const id of Object.keys(S.CONFIG.featureUnlocks))assert.equal(S.featureUnlocked(after,id),true);
 for(const key of ['facilities','money','inventory','stamina','health','foodUsed','workStreak','day','slot','seed','schedule','honor','honorLevel','actionCount','powerDays','powerReady'])assert.deepEqual(after[key],before[key],key);
 assert.deepEqual(r.passedSlots,[]);assert.equal(g.forecast(2).length,2);assert.equal(S.hasPower(after),false);
 assert.equal(S.createGame({state:after}).getState().gmUnlocked,true);ok(g,'gm-unlock-all');assert.deepEqual(g.getState().facilities,before.facilities);
});
test('GM全部升满同时解锁，四设施4级，电视仓库不增加等级；新开局清除GM权限',()=>{
 const g=raw(),before=g.getState();ok(g,'gm-max-all');const after=g.getState();assert.equal(after.gmUnlocked,true);assert.ok(Object.values(after.owned).every(Boolean));assert.ok(Object.values(after.facilities).every(f=>f.level===4));assert.equal(Object.keys(after.facilities).length,4);
 for(const id of Object.keys(after.facilities))assert.equal(after.facilities[id].condition,before.facilities[id].condition);
 assert.equal(after.money,before.money);assert.deepEqual(after.inventory,before.inventory);assert.equal(after.slot,before.slot);assert.equal(after.stamina,before.stamina);
 const reset=S.createGame().getState();assert.equal(reset.gmUnlocked,false);assert.equal(reset.legacyFacilityAccess,false);assert.equal(reset.owned.tv,false);assert.ok(Object.values(reset.facilities).every(f=>f.level===1));
});
test('旧v7保留购买状态和已有等级，移除门槛豁免，不倒扣金币或改写船期',()=>{
 const old=raw(s=>{s.owned.lens=true;s.facilities.lens.level=4;s.money=19;}).getState();old.version=7;delete old.gmUnlocked;delete old.legacyFacilityAccess;const before=structuredClone(old),g=S.createGame({state:old}),after=g.getState();
 assert.equal(after.version,8);assert.equal(after.legacyFacilityAccess,false);assert.equal(after.gmUnlocked,false);assert.deepEqual(after.owned,before.owned);assert.equal(S.featureUnlocked(after,'deep'),false);assert.equal(S.facilityLevelCap(after),1);
 for(const key of ['money','inventory','facilities','schedule','health','day','slot','seed'])assert.deepEqual(after[key],before[key]);assert.deepEqual(old,before);
});
test('三个真实零金币新开局不使用GM可正常推进到6级并购齐设施',()=>{
 const {purchasePlaythrough}=require('./purchase-playthrough.cjs');
 for(const seed of [12112026,12345,1000]){
  const {state,actions}=purchasePlaythrough(seed,{targetHonor:220});assert.equal(state.honorLevel,6);assert.equal(state.gmUnlocked,false);assert.equal(state.legacyFacilityAccess,false);assert.ok(Object.values(state.owned).every(Boolean));assert.ok(state.money>=0);assert.ok(actions.some(a=>a.type==='fish'));assert.ok(actions.some(a=>a.type==='salvage'&&a.payload.difficulty==='safe'));
 }
});
