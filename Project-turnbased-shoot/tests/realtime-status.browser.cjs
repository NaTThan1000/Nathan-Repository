const assert=require('node:assert/strict'),path=require('node:path');const {pathToFileURL}=require('node:url');
const {chromium}=require('../tools/runtime-deps.cjs').runtimeDependency('playwright');
(async()=>{const browser=await chromium.launch({headless:true,channel:'chrome'});try{
 const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(pathToFileURL(path.resolve(__dirname,'../custom-arena.html')).href+'?rules=realtime');await page.waitForFunction(()=>!document.querySelector('#arena-start').disabled);await page.selectOption('#arena-rules','realtime');await page.clock.install({time:new Date(0)});await page.clock.pauseAt(new Date(60000));
 await page.evaluate(()=>{
  const check=(v,m)=>{if(!v)throw Error(m);};
  const scene=()=>{arenaBossEncounter=null;arena.start={col:2,row:3};arena.placements=new Map([['6,3',{kind:'monster',id:'step_fighter',col:6,row:3}]]);arenaLoad(false);return monsters[0];};
  let m=scene();arenaStatusUntil(m,'fear',2);rtSyncPlans();let state=RT.plans.get(m.id),p=state.plan;
  check(p._rtFear&&p.path.length,'恐惧产生逃跑预告');const to={...p.path[0]};
  check(Math.abs(to.col-player.col)+Math.abs(to.row-player.row)>Math.abs(m.col-player.col)+Math.abs(m.row-player.row),'预告远离玩家');
  for(let i=0;i<20;i++){rtSyncPlans();check(JSON.stringify(RT.plans.get(m.id).plan.path[0])===JSON.stringify(to),'预告不被追击补位或每帧随机改变');}
  const text=ctx.fillText,labels=[];try{ctx.fillText=(s,...args)=>{labels.push(String(s));return text.call(ctx,s,...args);};drawMonsters();}finally{ctx.fillText=text;}
  check(labels.includes('恐惧'),'恐惧持续显示状态提示');
  RT.world=state.due;rtEnemyTick();rtPlayerTick(.11);check(m.col===to.col&&m.row===to.row,'恐惧按黄色预告落位');
  delete m.arenaStatuses.fear;rtSyncPlans();check(!RT.plans.get(m.id).plan._rtFear,'恐惧解除恢复普通预告');
  m=scene();const blocked={type:'chase',cells:[],path:[{col:5,row:3}]};SINGLE_STEP.plans.set(m.id,blocked);RT.plans.set(m.id,{plan:blocked,start:0,due:1});
  // 已预告之后落点被另一只怪物占住。
  stepSpawnOriginal('step_fixed',['地面'],null,{col:5,row:3});rtSyncPlans();p=RT.plans.get(m.id).plan;
  check(!p.path?.some(c=>c.col===5&&c.row===3),'被占住的旧落点不再显示黄色预告');
  check(p.path?.length,'有绕路空间时重新寻路');const alternate={...p.path.at(-1)};RT.world=RT.plans.get(m.id).due;rtEnemyTick();rtPlayerTick(.11);
  check(m.col===alternate.col&&m.row===alternate.row,'重新规划后确实移动');
  m=scene();arenaStatusUntil(m,'rooted',2);const move={type:'chase',cells:[],path:[{col:5,row:3}]};SINGLE_STEP.plans.set(m.id,move);RT.plans.set(m.id,{plan:move,start:0,due:1});
  check(singleStepResolvePlan(m,move,{preview:true,turn:arenaEffects.turn}).type==='wait','束缚时预告显示等待而非移动');
  let movement=false;const stroke=ctx.strokeRect;try{ctx.strokeRect=function(...args){movement=true;return stroke.apply(this,args);};drawDangerOverlay();}finally{ctx.strokeRect=stroke;}check(!movement,'不能行动时不显示虚假移动预告');
  m=scene();const yellow={type:'shot',breakCapacity:0,attackColor:'yellow',dir:{dx:-1,dy:0},cells:[{col:5,row:3},{col:4,row:3},{col:3,row:3}],origin:{col:6,row:3}};
  SINGLE_STEP.plans.set(m.id,yellow);RT.plans.set(m.id,{plan:yellow,start:0,due:1});
  const outlines=[],originalStroke=ctx.strokeRect;
  try{ctx.strokeRect=function(...args){outlines.push({color:ctx.strokeStyle,width:ctx.lineWidth,args});return originalStroke.apply(this,args);};
   for(const time of [0,.1,.3,.599,.6,.9]){RT.world=time;drawDangerOverlay();}
   check(outlines.length===18&&new Set(outlines.map(o=>o.color)).size>1&&outlines.every((o,i)=>o.color.startsWith('#ff')&&o.width>=1.5&&o.width<=3&&JSON.stringify(o.args)===JSON.stringify(outlines[i%3].args)),'黄招渐变并加粗原位外框，没有白格闪光、扩散或灰色残留');
   RT.world=.2;stepTestHooks.onDirectWeaponHit(m,performance.now());check(!RT.plans.get(m.id).until,'普通黄招不再一击打断');
  }finally{ctx.strokeRect=originalStroke;}
  // 冻结只暂停世界和进度，不隐藏其他怪物锁定的攻击范围。
  m=scene();SINGLE_STEP.plans.set(m.id,yellow);RT.plans.set(m.id,rtPlanState(yellow,0));RT.world=.7;RT.freeze=2;RT.freezeLead=0;
  const frozenOutlines=[],frozenStroke=ctx.strokeRect,progress=rtVisualProgress(m,yellow,RT.plans.get(m.id));
  try{ctx.strokeRect=function(...a){frozenOutlines.push([ctx.strokeStyle,ctx.lineWidth]);return frozenStroke.apply(this,a);};drawDangerOverlay();rtPlayerTick(.2);drawDangerOverlay();}finally{ctx.strokeRect=frozenStroke;}
  check(frozenOutlines.length===6&&JSON.stringify(frozenOutlines.slice(0,3))===JSON.stringify(frozenOutlines.slice(3))&&rtVisualProgress(m,yellow,RT.plans.get(m.id))===progress,'冻结中红黄地格保留，充能进度和渐变强调不变');rtEndFreeze();
  // 无状态道具的普通命中，窗口外不能悄悄取消已经锁定的攻击。
  m=scene();playerInventory=[];recalcAllStats();m.hp=m.maxHp=100;const lock={type:'shot',breakCapacity:0,attackColor:'yellow',origin:{col:6,row:3},dir:{dx:-1,dy:0},cells:[{col:5,row:3},{col:4,row:3},{col:3,row:3},{col:2,row:3}]};
  SINGLE_STEP.plans.set(m.id,lock);RT.plans.set(m.id,rtPlanState(lock,0));RT.world=.7;const due=RT.plans.get(m.id).due;
  rtShoot('right');check(m.hp<100&&!RT.plans.get(m.id).until&&RT.plans.get(m.id).due===due,'普通受击不打断、不重计前摇');
  let executed=0;const apply=singleStepApplyPlan;try{singleStepApplyPlan=function(enemy,p){if(enemy===m&&p.type==='shot')executed++;return apply(enemy,p);};RT.world=due;rtEnemyTick();}finally{singleStepApplyPlan=apply;}
  check(executed===1,'窗口外受击后仍在原定时刻攻击');
  // 真实短路子弹会停攻，但要清楚显示原因，并在状态结束后恢复攻击。
  m=scene();m.hp=m.maxHp=100;playerInventory=['trial_weapon_short'];recalcAllStats();SINGLE_STEP.plans.set(m.id,lock);RT.plans.set(m.id,rtPlanState(lock,0));RT.world=.7;
  const random=Math.random;try{Math.random=()=>.1;rtShoot('right');}finally{Math.random=random;}
  check(arenaStatusActive(m,'short')&&!RT.plans.get(m.id).until,'窗口外命中触发短路而非黄招打断');
  const fillText=ctx.fillText,statusLabels=[];try{ctx.fillText=function(t,...a){statusLabels.push(String(t));return fillText.call(this,t,...a);};drawMonsters();}finally{ctx.fillText=fillText;}
  check(statusLabels.includes('短路：停攻'),'停攻状态有明确提示');check(singleStepResolvePlan(m,lock,{preview:true,turn:arenaEffects.turn}).type==='wait','状态期间预告与实际停攻一致');
  let resumed=0;try{singleStepApplyPlan=function(enemy,p){if(enemy===m&&singleStepIsAttackPlan(p))resumed++;return apply(enemy,p);};for(let i=0;i<100;i++)rtPlayerTick(.1);}finally{singleStepApplyPlan=apply;}
  check(!arenaStatusActive(m,'short')&&resumed>0,'短路过期后自动恢复攻击，不永久停攻');

 });assert.deepEqual(errors,[]);console.log('PASS: 逃跑／受阻预告、冻结保留攻击范围、窗口外命中照常出招、短路提示及过期恢复、黄招异位打断与延迟移动清理');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
