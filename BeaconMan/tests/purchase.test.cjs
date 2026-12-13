const {test}=require('node:test'),assert=require('node:assert/strict');
const S=require('../src/simulation.js');
const {establishedGame}=require('./fixtures.cjs');
function fresh(change){const s=S.createGame({seed:12345}).getState();s.honorLevel=6;s.day=3;s.owned.board=true;change?.(s);return S.createGame({state:s});}
function ok(g,type,payload){const r=g.act(type,payload);assert.equal(r.ok,true,r.error);return r;}

test('真实新开局仅墙体和仓库可用，未购发电站不自动吃掉初始燃料',()=>{
 const g=S.createGame(),s=g.getState();assert.equal(s.version,8);assert.deepEqual(s.owned,{wall:true,warehouse:true,lens:false,control:false,generator:false,tv:false,board:false});assert.equal(s.money,0);assert.equal(s.inventory.wood,3);assert.equal(s.powerDays,0);assert.equal(S.hasPower(s),false);assert.deepEqual(g.forecast(2),[]);assert.ok(g.preview().every(v=>v.slot===s.slot));
});
test('四项购买价格准确，只扣金币、不耗材、不耗体力、不推进时间或随机进度',()=>{
 for(const [id,price]of [['lens',140],['control',160],['generator',200],['tv',80]]){
  const g=fresh(s=>{s.money=price;s.stamina=0;s.health=0;s.foodUsed=true;s.workStreak=1;}),before=g.getState(),r=ok(g,'purchase',{id}),after=g.getState();assert.equal(S.CONFIG.purchases[id].price,price);assert.equal(after.money,0);assert.equal(after.owned[id],true);assert.equal(after.health,0);assert.equal(after.stamina,0);assert.equal(after.workStreak,1);assert.equal(after.foodUsed,true);assert.equal(after.seed,before.seed);assert.equal(after.actionCount,before.actionCount);assert.equal(after.day,before.day);assert.equal(after.slot,before.slot);assert.deepEqual(after.inventory,before.inventory);assert.deepEqual(after.facilities,before.facilities);assert.deepEqual(r.voyages,[]);assert.deepEqual(r.passedSlots,[]);assert.match(r.title,new RegExp(price+' 金钱'));assert.equal(r.workFailed,false);
 }
});
test('缺钱、重复购买、无购买项目时原样失败，不多扣一次',()=>{
 for(const id of Object.keys(S.CONFIG.purchases)){
  const g=fresh(s=>{s.owned.board=id!=='board';s.money=S.CONFIG.purchases[id].price-1;}),before=g.getState();assert.equal(g.act('purchase',{id}).ok,false);assert.deepEqual(g.getState(),before);
  const enough=fresh(s=>{s.owned.board=id!=='board';s.money=1000;});ok(enough,'purchase',{id});const bought=enough.getState();assert.equal(enough.act('purchase',{id}).ok,false);assert.deepEqual(enough.getState(),bought);
 }
 for(const id of ['wall','warehouse','unknown']){const g=fresh(s=>{s.money=1000;}),before=g.getState();assert.equal(g.act('purchase',{id}).ok,false);assert.deepEqual(g.getState(),before);}
});
test('电视只购买一次，买入后立即开放两日预告，刷新保留购买状态',()=>{
 let g=fresh(s=>{s.money=80;});assert.deepEqual(g.forecast(),[]);ok(g,'purchase',{id:'tv'});const bought=g.getState();assert.equal(g.forecast(2).length,2);assert.equal(g.forecast(2)[0].day,bought.day);assert.equal(g.forecast(2)[1].day,bought.day+1);g=S.createGame({state:bought});assert.deepEqual(g.getState(),bought);assert.equal(g.forecast(2).length,2);assert.equal(g.act('upgrade',{id:'tv'}).ok,false);assert.equal(g.act('upgrade',{id:'warehouse'}).ok,false);assert.deepEqual(g.getState(),bought);
});
test('未购设施不能维护、升级、换色、值守或预约燃料，规则层同样拦截',()=>{
 const g=fresh(s=>{s.money=10000;s.slot=5;}),before=g.getState();
 for(const [type,payload]of [['maintain',{id:'lens'}],['maintain',{id:'control'}],['maintain',{id:'generator'}],['upgrade',{id:'lens'}],['upgrade',{id:'control'}],['upgrade',{id:'generator'}],['color',{color:'red'}],['watch',{}],['refuel',{material:'wood'}]]){assert.equal(g.act(type,payload).ok,false,type);assert.deepEqual(g.getState(),before);}
 assert.deepEqual(S.maintenanceOptions(before,'lens'),[]);const ship={id:'night',slot:5,rarity:'green',name:'沿岸渔船',base:20,color:'white'},score=S.scoreShip(before,ship);assert.equal(score.money,0);assert.equal(score.lightState,'off');assert.ok(score.terms.some(t=>t.name==='透镜未购买'));
});
test('未购买的设备不损耗且不投料，墙体仍按日末天气损耗',()=>{
 const g=fresh(),before=g.getState(),r=ok(g,'overnight'),after=g.getState();assert.equal(after.facilities.wall.condition,before.facilities.wall.condition-3);for(const id of ['lens','control','generator'])assert.deepEqual(after.facilities[id],before.facilities[id]);assert.deepEqual(after.inventory,before.inventory);assert.equal(after.powerDays,0);assert.equal(r.dailyDecay.length,1);assert.deepEqual(r.dailyDecay[0].loss.map(v=>v.id),['wall']);
});
test('日中购买发电站不补投燃料；次日日初才统一供能',()=>{
 const g=fresh(s=>{s.money=500;s.slot=2;}),before=g.getState();ok(g,'purchase',{id:'lens'});ok(g,'purchase',{id:'control'});ok(g,'purchase',{id:'generator'});assert.equal(g.getState().money,0);assert.equal(g.getState().powerDays,0);assert.equal(S.hasPower(g.getState()),false);assert.deepEqual(g.getState().inventory,before.inventory);ok(g,'refuel',{material:'coal'});ok(g,'overnight');const after=g.getState();assert.equal(after.day,before.day+1);assert.equal(after.slot,0);assert.equal(after.inventory.coal,before.inventory.coal-1);assert.equal(after.inventory.wood,before.inventory.wood);assert.equal(after.powerDays,2);assert.equal(S.hasPower(after),true);
});
test('每个设施的三级升级按5／4／3份三种材料加对应金币结算',()=>{
 const fees={wall:[100,250,600],lens:[140,350,800],control:[160,400,900],generator:[180,450,1000]};
 for(const [id,money]of Object.entries(fees))for(let level=1;level<=3;level++){
  const s=establishedGame({seed:1000}).getState();s.facilities[id].level=level;s.money=money[level-1];for(const key of Object.keys(S.MATERIALS))s.inventory[key]=30;const g=S.createGame({state:s}),before=g.getState(),cost=S.upgradeCost(id,level);assert.equal(cost.money,money[level-1]);const materials=Object.keys(cost).filter(key=>key!=='money');assert.equal(materials.length,3);for(const key of materials){assert.equal(S.MATERIALS[key].tier,level);assert.equal(cost[key],[5,4,3][level-1]);}
  const r=ok(g,'upgrade',{id}),after=g.getState();assert.equal(r.workFailed,false);assert.equal(after.money,0);assert.equal(after.facilities[id].level,level+1);assert.equal(after.facilities[id].condition,before.facilities[id].condition);assert.equal(after.slot,before.slot);assert.equal(after.stamina,before.stamina-1);for(const key of Object.keys(before.inventory))assert.equal(after.inventory[key],before.inventory[key]-(cost[key]||0));
 }
});
test('升级缺钱或缺一份材料时不扣资源；疲惫失败只扣体力、不扣金币材料',()=>{
 for(const id of Object.keys(S.CONFIG.facilities)){
  const s=establishedGame({seed:12345}).getState();s.money=10000;for(const key of Object.keys(S.MATERIALS))s.inventory[key]=20;const cost=S.upgradeCost(id,1);
  for(const key of Object.keys(cost)){const bad=structuredClone(s);if(key==='money')bad.money=cost.money-1;else bad.inventory[key]=cost[key]-1;const g=S.createGame({state:bad}),before=g.getState();assert.equal(g.act('upgrade',{id}).ok,false);assert.deepEqual(g.getState(),before);}
  s.health=2;const g=S.createGame({state:s}),before=g.getState(),r=ok(g,'upgrade',{id}),after=g.getState();assert.equal(r.workFailed,true);assert.equal(after.stamina,before.stamina-1);assert.equal(after.money,before.money);assert.deepEqual(after.inventory,before.inventory);assert.deepEqual(after.facilities,before.facilities);assert.match(r.notices.join(''),/金币不扣除/);
 }
});
test('旧v6档保留已购买记录、财产、余能、时段与健康，使用资格遵循新门槛',()=>{
 const old=establishedGame({seed:1000}).getState();old.version=6;delete old.owned;old.money=321;old.health=2;old.workStreak=1;old.foodUsed=true;old.facilities.lens.level=3;const raw=JSON.stringify(old),g=S.createGame({state:old}),after=g.getState();assert.equal(after.version,8);assert.ok(Object.entries(after.owned).filter(([id])=>id!=='board').every(([,owned])=>owned));assert.equal(after.owned.board,false);assert.equal(after.money,321);assert.equal(after.health,2);assert.equal(after.workStreak,1);assert.equal(after.foodUsed,true);assert.deepEqual(after.inventory,old.inventory);assert.deepEqual(after.facilities,old.facilities);assert.equal(after.powerDays,old.powerDays);assert.equal(after.powerReady,false);assert.equal(after.slot,old.slot);assert.equal(after.seed,old.seed);assert.equal(JSON.stringify(old),raw);assert.equal(g.forecast(2).length,0);assert.equal(S.featureUnlocked(after,'lens'),false);
});
test('v8部分购买状态刷新保留，非法购买状态拒绝载入',()=>{
 const g=fresh(s=>{s.money=140;});ok(g,'purchase',{id:'lens'});const saved=g.getState(),loaded=S.createGame({state:saved}).getState();assert.deepEqual(loaded,saved);assert.equal(loaded.owned.lens,true);assert.equal(loaded.owned.control,false);assert.equal(loaded.owned.generator,false);assert.equal(loaded.owned.tv,false);
 for(const change of [s=>delete s.owned,s=>s.owned.wall=false,s=>s.owned.warehouse=false,s=>s.owned.tv='yes',s=>delete s.owned.generator]){const bad=structuredClone(saved);change(bad);assert.throws(()=>S.createGame({state:bad}),/购买状态/);}
});
test('三个实际零金币新开局可经通航、打捞和贸易购齐四项设施及信息看板并支付一次完整升级',()=>{
 const {purchasePlaythrough}=require('./purchase-playthrough.cjs');
 for(const seed of [12112026,12345,1000]){const {actions,state}=purchasePlaythrough(seed);assert.ok(Object.values(state.owned).every(Boolean));assert.equal(state.facilities.wall.level,2);assert.equal(state.goalComplete,true);assert.ok(state.money>=0);assert.equal(actions.filter(a=>a.type==='purchase').length,5);assert.ok(actions.some(a=>a.type==='upgrade'));assert.ok(actions.some(a=>a.type==='salvage'));assert.ok(actions.some(a=>a.type==='trade'));}
});
