const assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
const {chromium}=require('../tools/runtime-deps.cjs').runtimeDependency('playwright');
(async()=>{const browser=await chromium.launch({headless:true,channel:'chrome'});try{
 const errors=[];
 for(const file of ['turnbased-shoot-demo-pack.html','custom-arena.html']){
  const page=await browser.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.goto(pathToFileURL(path.resolve(__dirname,'..',file)).href+'?rules=onslaught');
  if(file==='custom-arena.html'){await page.waitForFunction(()=>!document.querySelector('#arena-start').disabled);await page.selectOption('#arena-rules','onslaught');await page.click('#arena-start');}
  else{await page.waitForFunction(()=>!document.querySelector('#btn-start-game').disabled);await page.click('#btn-start-game');}
  await page.clock.install({time:new Date(0)});await page.clock.pauseAt(new Date(60000));
  await page.evaluate(()=>{
   const check=(v,m)=>{if(!v)throw Error(m);};
   function place(col,row){Object.assign(player,{col,row});const q=gridToPixel(col,row);player.px=q.x;player.py=q.y;}
   function scene(id='step_mobile'){
    toCloseEvent();currentRoomGrid=parseGrid(BUILTIN_TEMPLATES().open.tiles);monsters=[];resourcesOnGround=[];itemsOnGround=[];bullets=[];initTileData();arenaResetEffects();
    gameStarted=true;gameOver=false;floorFadeBusy=false;playerInventory=[];recalcAllStats();playerStats.hp=playerStats.maxHp=1000;place(2,3);
    stepSpawnOriginal(id,['飞行'],null,{col:6,row:3});const m=monsters[0];m.hp=m.maxHp=1000;
    RT.clock=RT.world=0;RT.freeze=RT.freezeLead=0;RT.enemyMotions=[];RT.motion=null;RT.plans.clear();SINGLE_STEP.plans.clear();
    TO.room=toMakeState([id],1,1);TO.room.remaining=1000;return m;
   }
   function red(m){const p={type:'shot',attackColor:'red',origin:{col:6,row:3},dir:{dx:-1,dy:0},cells:[{col:2,row:3},{col:3,row:3}]};SINGLE_STEP.plans.set(m.id,p);const s=rtPlanState(p,0,m);RT.plans.set(m.id,s);return s;}
   for(const [time,expected]of [[0,false],[.6999,false],[.7,true],[.85,true],[.9999,true],[1,false]]){
    const m=scene(),s=red(m);check(s.due===1,'红招完整1秒');RT.world=time;place(2,4);rtDodge({col:2,row:3});
    check(Boolean(RT.freeze>0)===expected&&Boolean(s.early)===expected,'真实闪避窗口 '+time);
   }
   for(const [time,expected]of [[.6999,false],[.7,true]]){
    const enemy=scene(),state=red(enemy);RT.world=time;check(rtMove('down')&&player.row===4,'真实走格离开红格');check(Boolean(RT.freeze>0)===expected&&Boolean(state.early)===expected,'走格触发窗口 '+time);
   }
   let m=scene(),s=red(m);RT.world=.2;
   const styles=[],alphas=[],strokes=[],fill=ctx.fill,stroke=ctx.strokeRect;
   const draw=time=>{styles.length=alphas.length=strokes.length=0;RT.world=time;drawDangerOverlay();return {color:styles[0],alpha:alphas[0],strokes:[...strokes]};};
   try{
    ctx.fill=function(...args){styles.push(ctx.fillStyle);alphas.push(ctx.globalAlpha);return fill.apply(this,args);};ctx.strokeRect=function(...args){strokes.push({color:ctx.strokeStyle,width:ctx.lineWidth,args});return stroke.apply(this,args);};
    const early=draw(.1),middle=draw(.6),before=draw(.6999),active=draw(.72),later=draw(.78),ended=draw(1);
    check(early.color!==middle.color,'真实预告填充颜色随进度改变');
    check(!before.strokes.some(v=>v.color==='#ff303f')&&active.strokes.filter(v=>v.color==='#ff303f').length===2,'仅最后0.3秒全部攻击格一起闪烁');
    const a=active.strokes.filter(v=>v.color==='#ff303f'),b=later.strokes.filter(v=>v.color==='#ff303f');
    check(b[0].args[2]>a[0].args[2]&&a[0].args[2]===a[1].args[2],'各格同步向外扩散');
    check(!ended.strokes.some(v=>v.color==='#ff303f'),'充能结束无闪烁残留');
    for(const mode of ['normal-yellow','break-yellow']){
     const yellow={...s.plan,attackColor:'yellow',attackMode:mode,breakCapacity:mode==='break-yellow'?6:0};
     s=rtPlanState(yellow,0,m);SINGLE_STEP.plans.set(m.id,yellow);RT.plans.set(m.id,s);
     const frames=[.1,.5,.75,.95].map(t=>draw(s.due*t));
     check(new Set(frames.map(f=>f.color)).size===4,'两类黄招随充能进度持续变色 '+mode);
     check(frames.every(f=>f.strokes.length===2&&!f.strokes.some(v=>v.color==='#ff303f')),'黄招始终只有原格框，不扩散闪烁 '+mode);
     const beforeEnd=draw(s.due-.301),warning=draw(s.due-.15),nearHit=draw(s.due-.01);
     check(beforeEnd.strokes[0].width===1.5&&warning.strokes[0].width>1.5&&nearHit.strokes[0].width>warning.strokes[0].width,'两类黄招只在最后0.3秒逐渐加粗原位边框 '+mode);
     check(nearHit.alpha>warning.alpha&&warning.alpha>beforeEnd.alpha,'临近出招填充持续增强 '+mode);
     check(JSON.stringify(beforeEnd.strokes[0].args)===JSON.stringify(nearHit.strokes[0].args),'末段强调保持原格范围，不播放扩散 '+mode);
    }
    for(const size of [1,2])for(const type of ['chase','wander','legacy-move']){
     m.size=size;const move={type,cells:[],path:[{col:7,row:3}]};s=rtPlanState(move,0,m);SINGLE_STEP.plans.set(m.id,move);RT.plans.set(m.id,s);
     const early=draw(.1),late=draw(.95);
     check(early.color!==late.color&&late.alpha>early.alpha&&late.strokes[0].width>early.strokes[0].width,'移动充能采用同样渐变与末段强调 '+type+' '+size);
     check(early.strokes.length===size*size&&late.strokes.length===size*size&&!late.strokes.some(v=>v.color==='#ff303f'),'移动预告保留完整占格，无扩散闪烁');
    }
    m.size=1;
   }finally{ctx.fill=fill;ctx.strokeRect=stroke;}
   m=scene('step_small_mobile');place(3,3);const random=monsterActionRandom;try{
    for(const value of [0,.34,.7,.99]){monsterActionRandom=()=>value;const p=stepEnemyAttackPlan(m,player);check(p?.attackColor==='yellow'&&p.type==='strike'&&p.cells.length===3,'小移动射手只有普通移动射手的黄招');}
   }finally{monsterActionRandom=random;}
   m=scene('step_fixed');m.hp=m.maxHp=MONSTER_DB.step_fixed.hp;playerInventory=['single_step_attack'];recalcAllStats();const attack=playerStats.attack;let shots=0;
   while(m.hp>0&&shots<20){RT.ammo=6;rtShoot('right');shots++;}
   check(attack>2&&shots<10&&m.hp===0,'攻击成长仍缩短普通怪实际击杀发数');
   const q=toMixedQueue(['step_fixed','step_mobile'],12);
   check(q.join(',')==='step_small_mobile,step_small,step_small_mobile,step_small,step_fixed,step_small_mobile,step_small,step_small_mobile,step_small,step_mobile,step_small_mobile,step_small','两种一枪怪交替，每4只穿插普通怪并轮换种类');
   if(!RT_IS_ARENA){
    for(const floor of Object.values(allFloors).filter(f=>f.rooms[0].type==='boss')){
     enterFloor(floor.floorNum);const state=TO.room;check(state.total===1+TO_CONFIG.stream.bossFodderTotals[floor.stage-1],'Boss有限补怪总量');
     RT.world=.6;rtRunTick();check(monsters.some(m=>m.aiType?.startsWith('boss_')),'Boss首先生成为实际实体');
     RT.world=.75;rtRunTick();RT.world=1.35;rtRunTick();RT.world=1.5;rtRunTick();RT.world=2.1;rtRunTick();
     check(monsters.some(m=>m.cfgId==='step_small_mobile')&&monsters.some(m=>m.cfgId==='step_small'),'Boss存活时两种一枪怪均实际补入');
     check(state.bossRoom&&state.remaining===null,'Boss房无倒计时');damageMonster(monsters.find(m=>m.aiType?.startsWith('boss_')),100000);toCheckClear();check(!state.ended&&!state.queue.length&&!state.pending.length,'Boss死亡停止后续补怪，保留现有小怪');for(const m of [...monsters])damageMonster(m,100000);toCheckClear();check(state.ended&&state.reason==='cleared','现有小怪清完后结算Boss房');
    }
   }else{
    arenaBossEncounter=null;arena.start={col:2,row:3};arena.placements=new Map([['8,3',{kind:'monster',id:'boss_jumper_i',col:8,row:3}]]);document.querySelector('#onslaught-stream').checked=true;document.querySelector('#onslaught-total').value=5;arenaLoad(false);
    check(TO.room.queue.join(',')==='step_small_mobile,step_small,step_small_mobile,step_small','自定义Boss场补入两种一枪怪');
    document.querySelector('#onslaught-stream').checked=false;arenaLoad(false);check(!TO.room.queue.length&&TO.room.total===1,'关闭补怪可单独测Boss');
   }
  });await page.close();console.log('PASS:',file,'红招窗口、黄招与移动渐变及末段强调、无黄色扩散、小射手、有限混编及Boss补怪');
 }
 assert.deepEqual(errors,[]);
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
