const assert=require('node:assert/strict'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('../tools/runtime-deps.cjs').runtimeDependency('playwright');
(async()=>{const browser=await chromium.launch({headless:true,channel:'chrome'});try{
 const errors=[],main=await browser.newPage({viewport:{width:1280,height:1100}});
 main.on('pageerror',e=>errors.push(e.message));await main.goto(pathToFileURL(path.resolve(__dirname,'../turnbased-shoot-demo-pack.html')).href+'?rules=realtime');
 await main.waitForFunction(()=>rtRunState()&&RESOURCE_DB.rt_coin_13);await main.clock.install({time:new Date(0)});await main.clock.pauseAt(new Date(60000));await main.click('#btn-start-game');
 await main.evaluate(()=>{
  const check=(v,m)=>{if(!v)throw Error(m);};
  for(const id of ['trial_weapon_runGun','trial_weapon_supplyDrone','trial_weapon_killMove','trial_weapon_killShot','trial_weapon_bombBaby','trial_weapon_bombDecoy','trial_weapon_claymore','trial_weapon_remoteBomb'])check(!ITEMS_DB[id]&&!ITEM_POOL_ALL.includes(id),'新版移除 '+id);
  check(ITEMS_DB.trial_weapon_jet,'普通喷气背包保留，移除的是充能道具');
  enterFloor(5);
  for(let i=0;i<40;i++){rollShopSlots(rtRunRoom(),5);check(rtRunRoom()._shopSlots.every(s=>s.cfgId&&Number.isFinite(s.price)&&(s.type==='item'?ITEMS_DB[s.cfgId]:RESOURCE_DB[s.cfgId])),'商店不能有空商品');}
  const paint=ctx.fillText,labels=[];try{ctx.fillText=(value,...args)=>{labels.push(String(value));return paint.call(ctx,value,...args);};drawShopPrices();}finally{ctx.fillText=paint;}check(labels.every(s=>!s.includes('undefined')),'价格不显示undefined');
  enterFloor(4);const state=rtRunState();state.pending=[];state.waves=[];state.nextWave=0;monsters=[];rtRunClear();itemsOnGround=[];resourcesOnGround=[];
  const id='single_step_fire_rate';spawnItemOnGrid(8,1,id);spawnResourceOnGrid(8,1,'heart_full');rtRunDropCoin(13,8,1);rtRunDropCoin(7,8,1);
  check(playerResources.coins===0,'清房后掉币不自动拾取');rtPlayerTick(2.1);check(state.ladder,'梯子出现');rtRunDropCoin(4,8,1);check(playerResources.coins===0,'有梯子后也不自动拾取');
  const positions=[...itemsOnGround,...resourcesOnGround,state.ladder].map(o=>o.col+','+o.row);check(new Set(positions).size===positions.length,'同点掉落分配到相邻空格');
  check(!spawnMonsterAtRandomPos('step_fixed',['地面'],null,{col:8,row:1}),'不能在道具格生成怪物');
  const picked=resourcesOnGround.filter(r=>RESOURCE_DB[r.cfgId]?.type==='coin').length;itemsOnGround=[];check(rtRunAdvance(),'前进触发吸附');check(playerResources.coins===24&&RT_RUN.flights.length===picked,'前进即时入账24金币并仅生成飞行动画');check(!resourcesOnGround.some(r=>RESOURCE_DB[r.cfgId]?.type==='coin'),'新房间没有旧金币残留');
  enterFloor(1);const entry=rtRunState().pending[0];const old={...entry.cell};currentRoomGrid[old.col][old.row]=TILE.ROCK;RT.world=entry.due;rtRunTick();check(monsters.length===0&&entry.cell&&entry.due===RT.world+.6,'预告点失效后新位置重新预告0.6秒');
  const target={...entry.cell};RT.world=entry.due;rtRunTick();check(monsters.length===1&&monsters[0].col===target.col&&monsters[0].row===target.row,'实体精确生成在重新预告的位置');
  enterFloor(8);const bossEntry=rtRunState().pending[0],q=cellRect(bossEntry.cell.col,bossEntry.cell.row),arcs=[],oldArc=ctx.arc;
  try{ctx.arc=function(x,y,...args){arcs.push([x,y]);return oldArc.call(this,x,y,...args);};render();}finally{ctx.arc=oldArc;}
  check(arcs.some(([x,y])=>Math.abs(x-(q.cx+CELL/2))<.01&&Math.abs(y-(q.cy+CELL/2))<.01),'2×2 Boss预告符号位于完整占格中心');
  applyItem('single_step_fire_rate');scrapUpdateHUD();
  check(getComputedStyle(document.getElementById('minimap')).display==='none','右侧地图隐藏');
  check(document.getElementById('item-bar').getBoundingClientRect().width>0&&getComputedStyle(document.getElementById('floor-map-sidebar')).display!=='none','已拾取道具栏保持可见');
  rtUpdateHUD();check(document.getElementById('realtime-hud').parentElement.id==='rt-combat-top','射击提示移到顶部');
 });
 const arena=await browser.newPage({viewport:{width:1280,height:1000}});arena.on('pageerror',e=>errors.push(e.message));
 await arena.goto(pathToFileURL(path.resolve(__dirname,'../custom-arena.html')).href);await arena.waitForFunction(()=>!document.querySelector('#arena-start').disabled);await arena.selectOption('#arena-rules','realtime');await arena.clock.install({time:new Date(0)});await arena.clock.pauseAt(new Date(60000));
 await arena.evaluate(()=>{
  const check=(v,m)=>{if(!v)throw Error(m);},near=(a,b)=>Math.abs(a-b)<1e-6;
  arenaBossEncounter=null;arena.start={col:2,row:3};arena.placements=new Map([['5,3',{kind:'monster',id:'step_fixed',col:5,row:3}]]);arenaLoad(false);
  const m=monsters[0];m.hp=m.maxHp=100;
  const plan={type:'shot',attackColor:'red',origin:{col:5,row:3},cells:[{col:4,row:3},{col:3,row:3},{col:2,row:3}],dir:{dx:-1,dy:0}};
  SINGLE_STEP.plans.set(m.id,plan);RT.plans.set(m.id,{plan,start:0,due:1,early:false});RT.freeze=RT.freezeMax=2;stepSetTimeEffect(true);
  playerInventory=['trial_weapon_knockback'];recalcAllStats();RT.gun='magazine';RT.ammo=6;RT.reload=0;
  check(rtShoot('right'),'子弹时间内射击');check(m.col===6&&near(m.px,gridToPixel(6,3).x),'击退同步逻辑和视觉');
  check(RT.plans.get(m.id).plan.cells.every(c=>c.row===3)&&RT.plans.get(m.id).plan.cells[0].col===5,'预告整体跟随击退');check(RT.plans.get(m.id).due===1,'击退不重置攻击进度');
  const world=RT.world;rtPlayerTick(.25);animateMonsters(.25);check(RT.world===world&&m.col===6&&near(m.px,gridToPixel(6,3).x),'冻结期间不会被旧动画拉回');
  arena.start={col:3,row:3};arena.placements=new Map([['8,1',{kind:'monster',id:'boss_jumper_i',col:8,row:1}]]);arenaLoad(false);const boss=monsters[0];
  const slam={type:'boss-phase',stage:'slam',to:{col:4,row:2},cells:[{col:4,row:2},{col:5,row:2},{col:4,row:3},{col:5,row:3}],attackColor:'red',hit:true};
  SINGLE_STEP.plans.set(boss.id,slam);RT.plans.set(boss.id,{plan:slam,start:0,due:1,early:false});
  RT.world=RT.plans.get(boss.id).due-.3;rtDodge({col:4,row:3});check(RT.freeze>0&&boss.col===4&&boss.row===2&&near(boss.px,gridToPixel(4,2).x),'闪避触发Boss提前落地后视觉和占格一致');
  check(!boss.jumpAnimTimer&&!boss._stepJump&&!boss._visualPath.length,'清除旧跳跃动画');
  arenaKnockback(boss,1,0);check(boss.col===5&&near(boss.px,gridToPixel(5,2).x),'冻结Boss可被玩家击退');
  rtPlayerTick(.1);check(near(boss.px,gridToPixel(boss.col,boss.row).x),'冻结Boss不会视觉回弹');
  const draw=ctx.drawImage,draws=[];try{ctx.drawImage=function(...args){draws.push(args[0]);return draw.apply(this,args);};render();}finally{ctx.drawImage=draw;}
  const fieldIndex=draws.lastIndexOf(stepTimeFx.surface),masks=[...stepDodgeMasks.values()];
  check(fieldIndex>=0&&draws.slice(fieldIndex+1).every(image=>masks.includes(image)),'冻结层覆盖场景，精准闪避亮边残影单独绘制在其上');
  RT.freeze=2;RT.freezeMax=2;rtUpdateHUD();check(document.querySelector('#rt-bullet-time i').style.width==='100%','子弹时间满进度');rtPlayerTick(.5);rtUpdateHUD();
  check(document.querySelector('#rt-bullet-time i').style.width==='75%'&&document.querySelector('#rt-bullet-time span').textContent.includes('1.5'),'倒计时同步缩短');
 });
 for(const width of [600,1280]){await main.setViewportSize({width,height:1100});await main.waitForTimeout(80);assert.equal(await main.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'界面无横向溢出 '+width);}
 assert.deepEqual(errors,[]);console.log('PASS: 离开吸币、位移预告、冻结Boss／击退、无空商品、独占生成、预告落点、顶部冻结层和倒计时、道具栏与移除道具');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
