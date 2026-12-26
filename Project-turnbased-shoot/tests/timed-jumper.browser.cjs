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
  const result=await page.evaluate(()=>{
   const check=(v,m)=>{if(!v)throw Error(m);},near=(a,b)=>Math.abs(a-b)<.006;
   const random=monsterActionRandom;monsterActionRandom=()=>0;
   function place(col,row){Object.assign(player,{col,row});const q=gridToPixel(col,row);player.px=q.x;player.py=q.y;}
   function scene(){
    RT_RUN.initializing=true;toCloseEvent();currentRoomGrid=parseGrid(BUILTIN_TEMPLATES().open.tiles);
    monsters=[];bullets=[];bombs=[];resourcesOnGround=[];itemsOnGround=[];initTileData();arenaResetEffects();
    gameStarted=true;gameOver=false;floorFadeBusy=false;roomTransition=null;playerInventory=[];recalcAllStats();playerStats.hp=playerStats.maxHp=1000;player.invincibleSteps=0;place(2,3);
    stepSpawnOriginal('boss_jumper_i',['地面'],null,{col:8,row:3});const m=monsters[0];m.hp=m.maxHp=1000;
    RT.clock=RT.world=0;RT.freeze=RT.freezeLead=0;RT.motion=null;RT.enemyMotions=[];rtClearHeld();rtNewRoom();
    TO.room=toMakeState(['boss_jumper_i'],1,1);TO.room.remaining=1000;
    const p=stepBossSequence(m,'slam');SINGLE_STEP.plans.set(m.id,p);RT.plans.set(m.id,rtPlanState(p,0,m));return m;
   }
   function advance(to){while(RT.world<to-1e-8)rtPlayerTick(Math.min(.005,to-RT.world));}
   try{
    let m=scene(),p=RT.plans.get(m.id).plan;
    check(p.sequence.phases.map(p=>p.stage).join(',')==='shake,vanish,slam,recover','大跳无提前预告阶段');
    advance(.499);check(m._shaking&&!m.jumperVanished,'抖动未满0.5秒保持可见');
    advance(.5);check(RT.plans.get(m.id).plan.stage==='vanish'&&m.jumperVanished&&!m._shaking,'0.5秒开始消失');
    place(5,2);advance(.999);check(RT.plans.get(m.id).plan.stage==='vanish'&&!RT.enemyMotions.length,'消失期间没有落点或位移动画');
    advance(1);let s=RT.plans.get(m.id);p=s.plan;
    check(p.stage==='slam'&&p.attackColor==='red'&&p.cells.length===12&&near(s.start,1)&&near(s.due,2.0),'1秒进入完整1秒红格充能');
    check(singleStepFootprint(m,p.to.col,p.to.row).some(c=>c.col===5&&c.row===2),'进入充能时才按玩家新位置锁定');
    const locked=JSON.stringify({to:p.to,cells:p.cells});place(10,5);rtSyncPlans();rtEnemyActionTick();advance(1.999);
    check(JSON.stringify({to:p.to,cells:p.cells})===locked&&m.col===8&&m.row===3&&!RT.enemyMotions.length,'充能期间玩家移动不修改落点也不提前落地');
    const edge=p.cells.find(c=>!singleStepFootprint(m,p.to.col,p.to.row).some(o=>stepVariantCellMatches(o,c)));place(edge.col,edge.row);
    advance(2.0);check(RT.enemyMotions.length===1&&playerStats.hp===1000,'充能完开始落地动画');
    advance(2.049);check(playerStats.hp===1000,'落地动画中点前不判伤');advance(2.055);
    check(playerStats.hp===999&&m.col===p.to.col&&m.row===p.to.row&&!m.jumperVanished,'落地中点按原12格外围判伤');
    s=RT.plans.get(m.id);check(s.plan.stage==='recover'&&near(s.start,2.1)&&near(s.due,2.6)&&near(s.due-s.start,.5),'恢复从落地结束起计满0.5秒');
    advance(2.105);check(!RT.enemyMotions.length,'落地动画持续0.1秒后结束');advance(2.599);check(RT.plans.get(m.id)===s,'恢复结束前不开始下一招');advance(2.605);check(RT.plans.get(m.id)!==s,'约2.6秒进入下一行动');
    m=scene();advance(.6);place(8,3);advance(1);p=RT.plans.get(m.id).plan;
    check(p.to.col===8&&p.to.row===3,'可锁定原地落点');advance(2.0);check(RT.enemyMotions.length===1,'原地落下同样保留0.1秒落地动画');advance(2.055);check(near(RT.plans.get(m.id).due,2.6),'原地落点不会提前恢复完毕');
    m=scene();advance(1.2);s=RT.plans.get(m.id);const world=RT.world,due=s.due;RT.freeze=.4;RT.freezeLead=0;rtPlayerTick(.2);
    check(RT.world===world&&RT.plans.get(m.id)===s&&s.due===due,'子弹时间冻结大跳充能进度');rtEndFreeze();
    advance(1.7);const old={col:player.col,row:player.row};place(11,5);rtDodge(old);check(RT.freeze>0&&s.early,'离开红格仍可触发原闪避收益');
    toSetMode('realtime');p=stepBossSequence(m,'slam');check(p.sequence.phases.map(p=>p.stage).join(',')==='shake,vanish,early,slam,recover','旧即时版保留原大跳');
    toSetMode('onslaught');m=scene();p=stepBossSequence(m,'shot');check(p.action==='jumper-lob'&&near(rtPlanDuration(p),3),'黄色抛射保持原规则');
    return '0.5 + 0.5 + 1.0 + 0.1 + 0.5 = 2.6s';
   }finally{monsterActionRandom=random;}
  });console.log('PASS:',file,'大跳实际时间线、落点锁定、外围伤害、原地落地、完整恢复、冻结与旧版隔离',result);await page.close();
 }
 assert.deepEqual(errors,[]);
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
