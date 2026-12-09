const assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
const {chromium}=require('../tools/runtime-deps.cjs').runtimeDependency('playwright');
(async()=>{const browser=await chromium.launch({headless:true,channel:'chrome'});try{
 for(const file of ['turnbased-shoot-demo-pack.html','custom-arena.html']){
  const page=await browser.newPage({viewport:{width:1280,height:1000}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(pathToFileURL(path.resolve(__dirname,'../'+file)).href+'?rules=realtime');await page.waitForFunction(()=>currentFloor&&typeof RT_CONFIG!=='undefined'&&MONSTER_DB.step_fixed);
  await page.clock.install({time:new Date(0)});await page.clock.pauseAt(new Date(60000));
  await page.evaluate(()=>{
   const check=(v,msg)=>{if(!v)throw Error(msg);};rtSetMode(true);RT_RUN.initializing=true;
   function scene(id='step_fixed',capacity=4){
    currentRoomGrid=parseGrid(BUILTIN_TEMPLATES().open.tiles);currentFloor.rooms.find(r=>r.id===currentRoomId).grid=currentRoomGrid;
    monsters=[];bombs=[];bullets=[];resourcesOnGround=[];itemsOnGround=[];tileData={};inCombat=true;gameStarted=true;gameOver=false;transition=null;floorFadeBusy=false;arenaResetEffects();playerInventory=[];
    Object.assign(player,{col:2,row:3,invincibleSteps:0,targetPx:null,targetPy:null});const q=gridToPixel(2,3);player.px=q.x;player.py=q.y;
    Object.assign(playerStats,{hp:100,maxHp:100,attack:2,range:4});RT.gun='magazine';RT.reload=0;RT.ammo=6;RT.held.clear();
    const cfg=MONSTER_DB[id],at=gridToPixel(5,3),m={...cfg,id:++monsterIdCounter,cfgId:id,col:5,row:3,px:at.x,py:at.y,hp:50,maxHp:50,displayHp:50,predictedPath:[],_visualPath:[]};monsters.push(m);singleStepReset();RT.world=0;
    const p={type:id==='step_fixed'?'shot':'boss-phase',stage:'beam',hit:true,attackColor:'yellow',breakCapacity:capacity,origin:{col:5,row:3},dir:{dx:-1,dy:0},cells:[{col:4,row:3},{col:3,row:3},{col:2,row:3}]};
    SINGLE_STEP.plans.set(m.id,p);RT.plans.set(m.id,rtPlanState(p,0,m));return m;
   }
   let m=scene(),s=RT.plans.get(m.id);check(s.breakHp===4,'蓄力开始满打断条');rtShoot('right');check(m.hp===50&&s.breakHp===2&&!s.until,'真实射击只扣打断条');
   RT.world=1;rtShoot('right');check(m.hp===50&&s.broken&&s.until===3,'超过旧0.6秒仍可破条，生命保留');
   const until=s.until;damageMonster(m,2);check(m.hp===47&&s.until===until,'破绽实际伤害1.5倍且不延长硬直');RT.world=until;damageMonster(m,2);check(m.hp===45,'硬直到期不再易伤');
   m=scene();s=RT.plans.get(m.id);damageMonster(m,1000);check(m.hp===50&&s.broken,'破条命中溢出不穿透生命');
   m=scene();s=RT.plans.get(m.id);m.hp=2;damageMonster(m,2);check(m.hp===2&&monsters.includes(m)&&s.breakHp===2,'低生命不能在打断条阶段被击杀');damageMonster(m,2);damageMonster(m,2);check(m.hp===0&&!monsters.includes(m),'破条后可正常击杀');
   m=scene();s=RT.plans.get(m.id);damageMonster(m,1);let actions=0;const apply=singleStepApplyPlan;
   try{singleStepApplyPlan=function(enemy,p){if(enemy===m&&p.type==='shot')actions++;return apply(enemy,p);};RT.world=s.due;rtEnemyTick();}finally{singleStepApplyPlan=apply;}
   check(actions===1&&!rtActiveBreakGauge(m),'未破条按时出招并移除打断条');damageMonster(m,2);check(m.hp===48,'出招后恢复生命受伤');
   m=scene();s=RT.plans.get(m.id);RT.freeze=2;RT.freezeLead=0;const due=s.due;rtPlayerTick(.5);damageMonster(m,1);check(s.due===due&&s.breakHp===3&&m.hp===50,'冻结期间计时不推进，仍可扣打断条');
   const rect=ctx.fillRect,paint=[];try{ctx.fillRect=function(...a){paint.push({color:ctx.fillStyle,args:a,blur:ctx.shadowBlur});return rect.apply(this,a);};drawStepMonsterHealth(m,performance.now());}finally{ctx.fillRect=rect;}
   check(paint.length===2&&paint[1].color==='#ffe15d'&&paint[1].args[3]===5&&paint[1].blur>0,'普通怪连续黄色高亮粗条，无分块，无普通血条叠加');
   RT.freeze=0;rtNewRoom();check(!RT.plans.get(m.id)?.broken,'换房不残留旧破绽');
   m=scene('duke_fly');s=RT.plans.get(m.id);drawStepBossHealth(performance.now());let bar=document.querySelector('#boss-health progress');
   check(bar.classList.contains('rt-break-gauge')&&bar.max===4&&bar.value===4&&getComputedStyle(bar).height==='26px','Boss血条位置替换为更粗黄色打断条');damageMonster(m,1);drawStepBossHealth(performance.now());check(bar.value===3&&m.hp===50,'Boss打断条逐次扣减');
   damageMonster(m,3);drawStepBossHealth(performance.now());bar=document.querySelector('#boss-health progress');check(!bar.classList.contains('rt-break-gauge')&&bar.max===50&&bar.value===50,'破条恢复原血量与血条样式');
   m=scene('step_fixed',0);stepTestHooks.onDirectWeaponHit(m,performance.now());damageMonster(m,2);check(m.hp===48&&!RT.plans.get(m.id).until,'普通黄招正常扣生命，不一击打断');
   m=scene();rtSetMode(false);damageMonster(m,2);check(m.hp===48,'旧版不使用即时版打断条');rtSetMode(true);
  });
  assert.deepEqual(errors,[]);console.log('PASS: '+file+' 伤害转入打断条、全蓄力窗口、破条／释放恢复生命伤害、硬直易伤、连续黄条、换房和旧版隔离');await page.close();
 }
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
