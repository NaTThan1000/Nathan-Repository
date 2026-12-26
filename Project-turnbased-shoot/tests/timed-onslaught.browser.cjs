const assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
const {chromium}=require('../tools/runtime-deps.cjs').runtimeDependency('playwright');
(async()=>{const browser=await chromium.launch({headless:true,channel:'chrome'});try{
 const errors=[],main=await browser.newPage();main.on('pageerror',e=>errors.push(e.message));
 await main.goto(pathToFileURL(path.resolve(__dirname,'../turnbased-shoot-demo-pack.html')).href+'?rules=onslaught');await main.waitForFunction(()=>currentFloor&&!document.querySelector('#btn-start-game').disabled);
 assert.equal(await main.locator('#rt-mode').inputValue(),'onslaught');await main.click('#btn-start-game');await main.clock.install({time:new Date(0)});await main.clock.pauseAt(new Date(60000));
 await main.evaluate(()=>{
  const check=(v,m)=>{if(!v)throw Error(m);};enterFloor(1);playerStats.hp=playerStats.maxHp=1000;
  check(toActive()&&RT.gun==='pistol'&&TO.room.remaining===20,'限时版启动、自动回弹手枪与20秒');
  check(Object.keys(allFloors).length===18&&Object.values(allFloors).every(f=>['normal','boss'].includes(f.rooms[0].type)),'三大层18场战斗，整顿由随机事件承接');
  check(currentRoomGrid[1].every(t=>t===TILE.BOUNDARY)&&currentRoomGrid[11].every(t=>t===TILE.BOUNDARY)&&rtRunFloorCells().length===63,'首场有效9×7');
  check(!ITEMS_DB.single_step_fire_rate&&!ITEMS_DB.realtime_magazine&&ITEMS_DB.onslaught_fire_rate,'新手枪排除无效装填与容量，加入实际射速道具');
  check(TO.room.pending.length===1,'开场逐只预告');RT.world=.6;rtRunTick();check(monsters.length===1,'第一只实际生成');
  RT.world=.75;rtRunTick();check(TO.room.pending.length===1,'未杀完即逐只补入');RT.world=1.35;rtRunTick();check(monsters.length===2,'原怪存活仍继续补入');
  enterFloor(1);playerStats.hp=playerStats.maxHp=1000;
  TO.room.remaining=1000;let maxAlive=0;for(let i=0;i<900&&!TO.room.ended;i++){rtPlayerTick(.1);maxAlive=Math.max(maxAlive,monsters.length);for(const m of [...monsters])damageMonster(m,100000);toCheckClear();}
  check(TO.room.ended&&TO.room.reason==='cleared'&&TO.room.kills===48&&TO.room.spawned===48,'有限总量全部出现并被击杀才清层，不因短暂场上清零结束');
  for(let i=0;i<15;i++)rtPlayerTick(.1);
  check(toEventDialog.open&&playerInventory.includes('single_step_attack'),'清层有保底成长与随机事件');
  const rect=toEventDialog.getBoundingClientRect();check(rect.x>0&&rect.y>0&&rect.right<=innerWidth&&rect.bottom<=innerHeight,'战后事件居中且完整位于视口内');
  const elapsed=TO.room.elapsed,remaining=TO.room.remaining;check(rtPaused(),'事件暂停战斗');toOpenEvent();check(TO.room.elapsed===elapsed&&TO.room.remaining===remaining,'重复打开事件不重复结算');
  toCloseEvent();TO.room.eventDone=false;TO.event={kind:'shop',items:['single_step_attack','single_step_health','single_step_range'],bought:new Set()};playerResources.coins=100;toOpenEvent();const before=playerInventory.length;toEventDialog.querySelector('button').click();check(playerInventory.length===before+1&&playerResources.coins===100-toShopPrice('single_step_attack'),'商店真实扣款并给道具');toEventDialog.querySelector('button').click();check(playerInventory.length===before+1,'同一商品不可重复领取');[...toEventDialog.querySelectorAll('button')].at(-1).click();check(!toEventDialog.open&&TO.room.eventDone,'商店结束整顿');
  toSetMode('realtime');check(!toActive()&&Object.keys(allFloors).length===25&&ITEMS_DB.single_step_fire_rate&&ITEMS_DB.realtime_magazine,'切回原即时版恢复25房与道具目录');
  toSetMode('interrupt');check(!RT.enabled&&ITEMS_DB.single_step_fire_rate.name==='射速+','旧单步射速目录恢复');
  document.querySelector('#rt-mode').value='onslaught';toSetMode('onslaught');startGameFromMenu();playerStats.hp=playerStats.maxHp=1000;
  for(let floor=1;floor<=18;floor++){
   check(currentFloor.floorNum===floor,'前进到第'+floor+'场');if(TO.room.bossRoom){RT.world=.6;rtRunTick();check(monsters.some(m=>m.aiType?.startsWith('boss_')),'Boss房必须生成并击败Boss');for(const m of [...monsters])damageMonster(m,100000);toCheckClear();check(TO.room.ended&&TO.room.reason==='cleared','Boss房击杀后结算');for(let i=0;i<15;i++)rtPlayerTick(.1);}else{TO.room.remaining=.01;rtPlayerTick(.02);check(TO.room.ended&&TO.room.reason==='timeout'&&monsters.length===0&&!TO.room.pending.length&&!RT.enemySpawns.length,'普通场超时停止敌人及所有待生成');}
   const kind=TO.event.kind,buttons=[...toEventDialog.querySelectorAll('button:not(:disabled)')];(kind==='shop'||kind==='curse'?buttons.at(-1):buttons[0]).click();
   check(TO.room.eventDone,'每层事件完成');rtRunAdvance();if(!gameOver&&currentFloor.floorNum===floor)rtRunAdvance();
  }
  check(gameOver&&document.querySelector('#victory-modal').classList.contains('show'),'18层超时结算、整顿、前进与最终通关');resetGameToFloor1();check(TO.room.remaining===20&&TO.room.combo===0&&TO.room.kills===0&&!toEventDialog.open,'重开完整隔离');
 });assert.deepEqual(errors,[]);
 const arena=await browser.newPage();arena.on('pageerror',e=>errors.push(e.message));await arena.goto(pathToFileURL(path.resolve(__dirname,'../custom-arena.html')).href+'?rules=onslaught');await arena.waitForFunction(()=>!document.querySelector('#arena-start').disabled);await arena.selectOption('#arena-rules','onslaught');await arena.clock.install({time:new Date(0)});await arena.clock.pauseAt(new Date(60000));
 await arena.evaluate(()=>{
  const check=(v,m)=>{if(!v)throw Error(m);},near=(a,b)=>Math.abs(a-b)<1e-6;
  // 本组按发检查Combo和结算；储弹及回弹边界由timed-ammo专项覆盖。
  const shoot=dir=>{RT.ammo=Math.max(1,RT.ammo);return rtShoot(dir);};
  function scene(){document.querySelector('#onslaught-stream').checked=false;arenaBossEncounter=null;arena.start={col:2,row:3};arena.placements=new Map([['6,3',{kind:'monster',id:'step_fixed',col:6,row:3}]]);arenaLoad(false);playerInventory=[];recalcAllStats();playerStats.hp=playerStats.maxHp=100;const m=monsters[0];m.hp=m.maxHp=10000;return m;}
  let m=scene();let s=TO.room;check(toActive()&&RT.gun==='pistol','自定义场独立新玩法');const t=s.remaining,clock=RT.clock;RT.ammo=0;
  for(let i=0;i<20;i++)check(shoot('right'),'就绪射击 '+i);
  check(RT.clock===clock&&RT.ammo===0&&RT.reload===0&&near(s.remaining,t)&&s.combo===20,'每发消耗1弹、射击不扣时且每发只加1Combo');
  let hp=m.hp;shoot('right');check(near(hp-m.hp,playerStats.attack*2)&&s.combo===21,'20后伤害双倍并维持');shoot('up');check(s.combo===0,'空枪立即断Combo');
  shoot('right');rtPlayerTick(.99);shoot('right');check(s.combo===2,'1秒内续上');rtPlayerTick(1.001);check(s.combo===0,'超过1秒归零');
  const saved=fireSingleStepWeapon;try{fireSingleStepWeapon=function(){weaponDamageMonster(m,1);weaponDamageMonster(m,1);weaponDamageMonster(m,1);};shoot('right');check(s.combo===1,'一发多弹／多目标只累计一次');}finally{fireSingleStepWeapon=saved;}
  toResetCombo();currentRoomGrid[4][3]=TILE.POOP;initTileData();shoot('right');check(s.combo===1&&currentRoomGrid[4][3]===TILE.FLOOR,'命中木箱累计Combo');
  const col=player.col;rtMove('right');rtMove('right');rtMove('left');check(player.col===col+1&&!RT.motion,'同一时刻多次按键走格，无额外间隔');
  m=scene();s=TO.room;s.remaining=1000;stepTestHooks.beforeRealtimeWorld(20);check(s.elapsed===20&&near(toReturnScale(),1),'20秒开始衰减');s.elapsed=50;check(near(toReturnScale(),.5),'衰减中点');let before=s.remaining;toCredit(4);check(near(s.remaining-before,2),'返时按压力折算');s.elapsed=80;before=s.remaining;toCredit(100);check(s.remaining===before,'80秒后返时归零');
  s.elapsed=0;s.remaining=20;RT.freeze=.5;RT.freezeLead=0;const world=RT.world;rtPlayerTick(.2);check(s.elapsed===0&&s.remaining===20&&RT.world===world,'子弹时间冻结自然倒计时、压力和世界');before=s.remaining;shoot('right');check(near(s.remaining,before),'冻结中射击同样不扣时');rtEndFreeze();
  function charge(capacity){const p={type:'shot',attackColor:'yellow',attackMode:'break-yellow',breakCapacity:capacity,windupSeconds:3,cells:[{col:2,row:3}],dir:{dx:-1,dy:0}};SINGLE_STEP.plans.set(m.id,p);const g=rtPlanState(p,RT.world,m);RT.plans.set(m.id,g);return g;}
  let g=charge(6);hp=m.hp;damageMonster(m,2);check(m.hp===hp-2&&g.breakHp===4,'蓄力并行扣生命和打断条');before=s.remaining;damageMonster(m,4);check(g.until>RT.world&&near(s.remaining-before,4),'破条返时与硬直');g=charge(6);before=s.remaining;damageMonster(m,6);check(g.until>RT.world&&s.remaining===before,'重复打断有效但同怪不再返时');hp=m.hp;damageMonster(m,2);check(m.hp===hp-2,'不叠旧1.5倍易伤');
  m=scene();s=TO.room;m.hp=1;g=charge(100);before=s.remaining;const coins=playerResources.coins;damageMonster(m,1);check(near(s.remaining-before,4.4)&&s.kills===1&&playerResources.coins===coins&&s.coinDrops.length===1,'蓄力击杀同时获首次打断与击杀返时，金币先落地');damageMonster(m,1);check(s.kills===1,'死亡不重复奖励');
  m=scene();s=TO.room;s.remaining=.01;rtPlayerTick(.02);check(s.ended&&s.reason==='timeout'&&monsters.length===0,'自定义场超时结算');
  arenaLoad(false);check(TO.room.remaining===20&&!TO.room.ended&&TO.room.combo===0,'自定义场重试重置');
  document.querySelector('#onslaught-stream').checked=true;document.querySelector('#onslaught-total').value=7;arenaLoad(false);s=TO.room;
  check(s.pending.length===0&&s.queue.length===6,'手工摆放计入总量，不再额外成批开场');
  for(let i=0;i<120&&s.spawned<7;i++){RT.world+=.1;rtRunTick();}
  check(monsters.length===7&&s.spawned===7&&!s.queue.length&&!s.pending.length,'自定义场未清空也逐只补怪，到总量后停止');
 });
 await arena.selectOption('#arena-rules','realtime');assert.equal(await arena.evaluate(()=>toActive()),false);assert.equal(await arena.evaluate(()=>Boolean(ITEMS_DB.single_step_fire_rate&&ITEMS_DB.realtime_magazine)),true);
 await arena.selectOption('#arena-rules','interrupt');assert.equal(await arena.evaluate(()=>ITEMS_DB.single_step_fire_rate.name),'射速+');assert.deepEqual(errors,[]);
 console.log('PASS: 限时激战专用入口与切换、有限连续补怪／多人同场、完整18层与事件、无限射击走格、Combo、返时衰减、冻结、并行打断与击杀、重开隔离');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
