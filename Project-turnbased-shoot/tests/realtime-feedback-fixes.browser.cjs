const assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
const {chromium}=require('../tools/runtime-deps.cjs').runtimeDependency('playwright');
(async()=>{const browser=await chromium.launch({headless:true,channel:'chrome'});try{
 const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(pathToFileURL(path.resolve(__dirname,'../custom-arena.html')).href+'?rules=realtime');await page.waitForFunction(()=>!document.querySelector('#arena-start').disabled);await page.selectOption('#arena-rules','realtime');await page.clock.install({time:new Date(0)});await page.clock.pauseAt(new Date(60000));
 await page.evaluate(()=>{
  const check=(v,m)=>{if(!v)throw Error(m);};
  function scene(id='step_mobile',col=6,row=3){arenaBossEncounter=null;arena.start={col:2,row:3};arena.placements=new Map([[col+','+row,{kind:'monster',id,col,row}]]);arenaLoad(false);playerInventory=[];recalcAllStats();playerStats.hp=playerStats.maxHp=100;player.invincibleSteps=0;monsters[0].hp=monsters[0].maxHp=100;return monsters[0];}
  let m=scene('step_fixed',6,5);Object.assign(player,{col:2,row:1});let p=stepEnemyAttackPlan(m,player);check(p.cells.length===4,'斜向5格缩放到4格');Object.assign(player,{col:1,row:0});check(!stepEnemyAttackPlan(m,player),'对角线第5格不再触发攻击');Object.assign(player,{col:1,row:5});check(stepEnemyAttackPlan(m,player).cells.length===5,'同行仍为5格');
  m=scene('step_fighter',6,3);const coin={cfgId:'coin_gold',col:5,row:3,...gridToPixel(5,3)};resourcesOnGround.push(coin);check(arenaCanMoveMonster(m,5,3),'地面资源不阻挡普通怪移动');singleStepDisplaceMonster(m,5,3);check(coin.col===5&&coin.row===3&&resourcesOnGround.includes(coin),'怪物踩住资源后资源不被挤走');check(rtCellAvailable(5,3,{ignoreMonster:m,allowResources:true}),'允许单位与资源同格');check(!rtCellAvailable(5,3,{ignoreMonster:m}),'新掉落仍不能与已有掉落重叠');
  m=scene();stepSpawnOriginal('step_mobile',['飞行'],null,{col:8,row:5});const other=monsters.find(o=>o!==m);other.hp=100;
  const red={type:'shot',attackColor:'red',cells:[{col:2,row:3}],dir:{dx:-1,dy:0},origin:{col:6,row:3}},idle={type:'chase',cells:[],path:[{col:8,row:4}]};
  SINGLE_STEP.plans.set(m.id,red);RT.plans.set(m.id,rtPlanState(red,0,m));SINGLE_STEP.plans.set(other.id,idle);RT.plans.set(other.idleId||other.id,rtPlanState(idle,0,other));
  Object.assign(player,{col:2,row:4});RT.world=RT.plans.get(m.id).due-.3;rtDodge({col:2,row:3});check(RT.freeze>0,'首只红招正常触发冻结');const s=RT.plans.get(other.id),start=s.start,due=s.due;
  let plans=0;const attack=stepEnemyAttackPlan;try{stepEnemyAttackPlan=function(...a){plans++;return attack(...a);};Object.assign(player,{col:8,row:2});rtSyncPlans();rtShoot('up');rtEnemyTick();rtEnemyActionTick();}finally{stepEnemyAttackPlan=attack;}
  check(plans===0&&RT.plans.get(other.id)===s&&s.plan===idle&&s.start===start&&s.due===due,'冻结期间移动与射击均不重新判断其他怪物攻击');
  const second={...red,cells:[{col:8,row:2}],origin:{col:8,row:5}};SINGLE_STEP.plans.set(other.id,second);RT.plans.set(other.id,rtPlanState(second,RT.world,other));const beforeShots=SINGLE_STEP.shots.length,remaining=RT.freeze;Object.assign(player,{col:9,row:2});rtDodge({col:8,row:2});check(SINGLE_STEP.shots.length===beforeShots&&RT.freeze===remaining&&!RT.plans.get(other.id).early,'冻结中离开另一红格不提前执行，也不刷新冻结');
  rtEndFreeze();rtSyncPlans();check(RT.plans.get(other.id).plan===second,'结束冻结仍保留原已锁定攻击');
  m=scene('boss_jumper_i',8,3);const random=monsterActionRandom;let oldEarly,newEarly;
  try{monsterActionRandom=()=>0;const old=rtActionBossSequence(m,'slam');oldEarly=rtActionBossPhase(m,{...old.sequence,index:2});const current=stepBossSequence(m,'slam');newEarly=stepBossMakePhase(m,{...current.sequence,index:2});}finally{monsterActionRandom=random;}
  check(oldEarly.cells.length===12&&JSON.stringify(oldEarly.cells)===JSON.stringify(newEarly.cells)&&JSON.stringify(oldEarly.to)===JSON.stringify(newEarly.to),'即时版红色砸地与旧规则的12格范围和落点完全一致');
  const slam=stepBossMakePhase(m,{...newEarly.sequence,index:3});SINGLE_STEP.plans.set(m.id,slam);RT.plans.set(m.id,rtPlanState(slam,0,m));const locked=JSON.stringify(slam.cells);Object.assign(player,{col:10,row:5});RT.world=.2;rtEnemyActionTick();check(JSON.stringify(slam.cells)===locked,'红色砸地锁定后不使用3×3跟随逻辑');
  const edge=slam.cells.find(c=>!singleStepFootprint(m,slam.to.col,slam.to.row).some(o=>stepVariantCellMatches(o,c)));Object.assign(player,edge);player.invincibleSteps=0;const hp=playerStats.hp;RT.world=RT.plans.get(m.id).due;rtEnemyTick();rtPlayerTick(.051);check(playerStats.hp===hp-1,'红色砸地按12格外围真实伤害，不只按Boss中心占格判定');
 });assert.deepEqual(errors,[]);
 const main=await browser.newPage();main.on('pageerror',e=>errors.push(e.message));await main.goto(pathToFileURL(path.resolve(__dirname,'../turnbased-shoot-demo-pack.html')).href+'?rules=realtime');await main.waitForFunction(()=>document.querySelector('#btn-start-game')&&!document.querySelector('#btn-start-game').disabled);await main.evaluate(()=>startGameFromMenu());await main.clock.install({time:new Date(0)});await main.clock.pauseAt(new Date(60000));
 await main.evaluate(()=>{
  const check=(v,m)=>{if(!v)throw Error(m);};RT_RUN.statRooms=0;RT.gun='pistol';let baseClears=0;const roll=rollRoomClearDrop;const awards=[];
  try{rollRoomClearDrop=function(...args){baseClears++;return roll(...args);};
   const normal=Object.values(allFloors).filter(f=>f.rooms[0].type==='normal');for(const floor of normal){enterFloor(floor.floorNum);monsters=[];const state=rtRunState();state.pending=[];state.nextWave=state.waves.length;rtRunClear();if(state.statReward)awards.push(state.statReward);rtRunClear();}
   check(baseClears===15&&awards.length===7,'15个普通房额外给7件属性道具，原清房掉落仍各执行一次且不重复领奖');
   check(awards.every(id=>Object.hasOwn(RT_RUN_CONFIG.statDrops.weights,id)&&!['single_step_fire_rate','realtime_magazine'].includes(id)),'手枪额外属性不抽无效装填和容量');
   resetGameToFloor1();check(RT_RUN.statRooms===0,'新局重置额外属性计数');
  }finally{rollRoomClearDrop=roll;}
 });assert.deepEqual(errors,[]);console.log('PASS: 资源同格、0.7斜射程、冻结无新规划或提前攻击、红色砸地旧判定、额外属性掉落及重开隔离');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
