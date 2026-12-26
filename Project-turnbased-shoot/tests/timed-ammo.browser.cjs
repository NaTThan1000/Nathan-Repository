const assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
const {chromium}=require('../tools/runtime-deps.cjs').runtimeDependency('playwright');
(async()=>{const browser=await chromium.launch({headless:true,channel:'chrome'});try{
 const errors=[];
 for(const file of ['turnbased-shoot-demo-pack.html','custom-arena.html']){
  const page=await browser.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.goto(pathToFileURL(path.resolve(__dirname,'..',file)).href+'?rules=onslaught');
  if(file==='custom-arena.html'){await page.waitForFunction(()=>!document.querySelector('#arena-start').disabled);await page.selectOption('#arena-rules','onslaught');}
  else {await page.waitForFunction(()=>!document.querySelector('#btn-start-game').disabled);await page.evaluate(()=>startGameFromMenu());}
  await page.clock.install({time:new Date(0)});await page.clock.pauseAt(new Date(60000));
  await page.evaluate(()=>{
   const check=(v,m)=>{if(!v)throw Error(m);},near=(a,b)=>Math.abs(a-b)<1e-7,id='onslaught_fire_rate';
   function scene(){
    if(RT_IS_ARENA)arenaLoad(false);
    RT_RUN.initializing=true;toCloseEvent();currentRoomGrid=parseGrid(BUILTIN_TEMPLATES().open.tiles);
    monsters=[];bullets=[];bombs=[];resourcesOnGround=[];itemsOnGround=[];initTileData();arenaResetEffects();
    gameStarted=true;gameOver=false;floorFadeBusy=false;transition=null;playerInventory=[];recalcAllStats();playerStats.hp=playerStats.maxHp=1000;
    Object.assign(player,{col:2,row:3});const q=gridToPixel(2,3);player.px=q.x;player.py=q.y;
    stepSpawnOriginal('step_fixed',['地面'],null,{col:6,row:3});const m=monsters[0];m.hp=m.maxHp=100000;
    RT.clock=RT.world=0;RT.motion=null;rtClearHeld();rtNewRoom();toResetAmmo();
    const p={type:'wait',cells:[],windupSeconds:10000};SINGLE_STEP.plans.set(m.id,p);RT.plans.set(m.id,rtPlanState(p,0,m));
    TO.room=toMakeState(['step_fixed'],1,1);TO.room.remaining=10000;return m;
   }
   function empty(){for(let i=0;i<6;i++)check(rtShoot('right'),'6发同帧连点 '+i);}
   let m=scene(),s=TO.room,shots=totalShots,hp=m.hp,before=s.remaining;
   check(rtCapacity()===6&&RT.ammo===6&&RT.recharge===0&&toRecoveryRate()===2,'开局6发满弹、每秒恢复2发');
   RT.pistolCharge=0;empty();check(totalShots===shots+6&&m.hp===hp-12&&RT.ammo===0&&s.remaining===before,'无射击间隔、每次扣1弹、无额外弹体及射击扣时');
   const last=s.lastHit,combo=s.combo;check(!rtShoot('up')&&totalShots===shots+6&&s.combo===combo&&s.lastHit===last,'第7次空弹输入不发射、不改变Combo');
   check(!rtReload()&&RT.reload===0,'无需手动换弹');
   rtPlayerTick(.499);check(RT.ammo===0&&near(RT.recharge,.998)&&!rtShoot('right')&&near(s.remaining,before-.499),'0.499秒尚未回弹，只有自然计时');
   rtPlayerTick(.001);check(RT.ammo===1&&near(RT.recharge,0)&&rtShoot('right')&&RT.ammo===0,'0.5秒恢复1发且可立即发射');
   rtPlayerTick(1.5);check(RT.ammo===3&&near(RT.recharge,0),'较大时间步正确恢复多发');
   m=scene();rtShoot('right');rtPlayerTick(.25);check(RT.ammo===5&&near(RT.recharge,.5),'未满弹时累计半格恢复进度');
   rtShoot('up');check(RT.ammo===4&&near(RT.recharge,.5),'继续射击不重置回弹进度');rtPlayerTick(.25);check(RT.ammo===5&&near(RT.recharge,0),'从首次射击起满0.5秒即恢复');
   rtPlayerTick(10);check(RT.ammo===6&&RT.recharge===0,'满弹封顶且不积攒额外进度');rtShoot('right');rtPlayerTick(.499);check(RT.ammo===5,'满弹空等后不能瞬间返弹');rtPlayerTick(.001);check(RT.ammo===6&&RT.recharge===0,'再次完整等待恢复');
   check(ITEM_POOL_COMMON.includes(id)&&ITEM_POOL_ALL.includes(id)&&ITEMS_DB[id].stackable&&ITEMS_DB[id].name==='回弹速度+'&&ITEMS_DB[id].effects.fireRate===.5,'原道具转为可叠加回弹速度道具');
   const random=Math.random;try{
    const common=ITEM_POOL_COMMON.filter(isEligibleItemDrop);Math.random=()=>(common.indexOf(id)+.5)/common.length;check(rollItem('common')===id,'普通掉落池实际可抽到道具');
    const events=Object.keys(ITEMS_DB).filter(id=>isEligibleItemDrop(id)&&!['single_step_fire_rate','realtime_magazine'].includes(id));Math.random=()=>(events.indexOf(id)+.5)/events.length;check(toRandomItem()===id,'宝箱与商店候选可抽到回弹道具');
   }finally{Math.random=random;}
   applyItem(id);check(toRecoveryRate()===2.5&&rtCapacity()===6,'一件道具每秒恢复2.5发，容量仍为6');
   empty();rtPlayerTick(.399);check(RT.ammo===0,'升级后0.399秒尚未恢复');rtPlayerTick(.001);check(RT.ammo===1&&rtShoot('right'),'2.5发/秒在0.4秒回弹');
   applyItem(id);check(toRecoveryRate()===3&&playerInventory.filter(x=>x===id).length===2,'重复拾取叠加到3发/秒');
   rtPlayerTick(1/3-.001);check(RT.ammo===0,'第二次升级的恢复边界之前');rtPlayerTick(.001);check(RT.ammo===1&&rtShoot('right'),'3发/秒在1/3秒回弹');
   rtPlayerTick(.1);const progress=RT.recharge;applyItem(id);check(near(progress,.3)&&near(RT.recharge,progress)&&toRecoveryRate()===3.5,'途中升级保留已恢复比例');rtPlayerTick(.2);check(RT.ammo===1&&near(RT.recharge,0),'剩余部分按新速度恢复');
   rtRecoveryStat();check(document.getElementById('step-fire-rate').textContent==='3.5'&&document.getElementById('step-fire-rate').parentElement.querySelector('.scrap-stat-name').textContent==='回弹速度','HUD显示回弹速度');
   RT.recharge=.4;const ammo=RT.ammo;rtNewRoom();check(RT.ammo===ammo&&RT.recharge===.4,'换房保留余弹及恢复进度');
   check(rtAmmoCells().length===6&&rtAmmoCells().filter(Boolean).length===ammo&&rtReloadProgress()===.4,'六格弹药仅显示可用弹数，独立恢复条显示进度');
   const rect=ctx.rect,stroke=ctx.stroke;let rectangles=0;const strokes=[];try{ctx.rect=function(...a){rectangles++;return rect.apply(this,a);};ctx.stroke=function(...a){strokes.push(ctx.strokeStyle);return stroke.apply(this,a);};rtDrawAmmo();check(rectangles===6&&strokes.includes('#70d8ed'),'实际绘制6格弹药及回弹条');}finally{ctx.rect=rect;ctx.stroke=stroke;}
   m=scene();s=TO.room;empty();RT.freeze=2;RT.freezeLead=0;before=s.remaining;rtPlayerTick(.249);check(RT.ammo===0,'子弹时间0.249秒尚未回弹');rtPlayerTick(.001);check(RT.ammo===1&&rtShoot('right')&&s.remaining===before&&RT.world===0,'子弹时间0.25秒回弹，世界与倒计时冻结');
   applyItem(id);rtPlayerTick(.199);check(RT.ammo===0,'升级后子弹时间恢复边界之前');rtPlayerTick(.001);check(RT.ammo===1&&rtShoot('right'),'2.5发/秒在子弹时间每0.2秒回弹');
   RT.freeze=.1;RT.freezeLead=0;RT.recharge=0;rtPlayerTick(.2);check(near(RT.recharge,.75),'跨出子弹时间只加速实际覆盖时间');
   RT.freeze=2;RT.freezeLead=.06;RT.recharge=0;rtPlayerTick(.1);check(near(RT.recharge,.35),'闪避表现引导阶段不提前加速');
   m=scene();s=TO.room;s.remaining=.01;empty();check(!s.ended&&s.remaining===.01,'射击没有耗时，不会以弹药耗尽结束房间');rtPlayerTick(.02);check(s.ended&&toHUD.hidden,'自然倒计时结束正常结算');rtPlayerTick(.48);if(toEventDialog.open){s.eventDone=true;toCloseEvent();}check(RT.ammo===1&&rtShoot('up')&&RT.ammo===0&&s.remaining===0,'战后关闭事件后继续回弹及试射，不重开倒计时');
   applyItem(id);toSetMode('realtime');check(!ITEMS_DB[id]&&!ITEM_POOL_ALL.includes(id)&&ITEMS_DB.single_step_fire_rate.name==='装填速度+','旧即时版目录恢复');
   RT.gun='pistol';RT.freeze=RT.freezeLead=0;RT.pistolCharge=0;rtPlayerTick(.25);check(near(RT.pistolCharge,.5),'旧即时手枪仍按固定0.5秒恢复射击冷却');
   toSetMode('interrupt');check(!ITEMS_DB[id]&&ITEMS_DB.single_step_fire_rate.effects.fireRate===.5,'旧单步规则保留');
   toSetMode('onslaught');check(toRecoveryRate()===2.5&&RT.ammo===6&&RT.recharge===0,'切回限时版恢复道具效果并重置储弹');
   if(RT_IS_ARENA){arenaBossEncounter=null;arenaLoad(false);check(RT.ammo===6&&RT.recharge===0&&toRecoveryRate()===2,'自定义重试满弹及基础回弹速度');}
   else {RT_RUN.initializing=false;resetGameToFloor1();check(RT.ammo===6&&RT.recharge===0&&toRecoveryRate()===2,'正式版重开满弹及基础回弹速度');RT.ammo=2;RT.recharge=.4;enterFloor(2);check(RT.ammo===2&&RT.recharge===.4,'实际正式换层保留余弹与恢复进度');}
  });console.log('PASS:',file,'6发同帧连点、空弹保护、0.5秒回弹、满弹封顶、连续开火保留进度、回弹道具及子弹时间、UI、换层重开与旧版隔离');await page.close();
 }
 assert.deepEqual(errors,[]);
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
