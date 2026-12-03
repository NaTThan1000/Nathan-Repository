const assert=require('node:assert/strict'),path=require('node:path');const {pathToFileURL}=require('node:url');
const {chromium}=require('../tools/runtime-deps.cjs').runtimeDependency('playwright');
(async()=>{const browser=await chromium.launch({headless:true,channel:'chrome'});try{
 const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(pathToFileURL(path.resolve(__dirname,'../custom-arena.html')).href);await page.waitForFunction(()=>!document.querySelector('#arena-start').disabled);await page.selectOption('#arena-rules','realtime');await page.clock.install({time:new Date(0)});await page.clock.pauseAt(new Date(60000));
 await page.evaluate(()=>{
  const check=(v,m)=>{if(!v)throw Error(m);};
  const scene=()=>{arenaBossEncounter=null;arena.start={col:2,row:3};arena.placements=new Map([['6,3',{kind:'monster',id:'step_fighter',col:6,row:3}]]);arenaLoad(false);return monsters[0];};
  let m=scene();arenaStatusUntil(m,'fear',2);rtSyncPlans();let state=RT.plans.get(m.id),p=state.plan;
  check(p._rtFear&&p.path.length,'恐惧产生逃跑预告');const to={...p.path[0]};
  check(Math.abs(to.col-player.col)+Math.abs(to.row-player.row)>Math.abs(m.col-player.col)+Math.abs(m.row-player.row),'预告远离玩家');
  for(let i=0;i<20;i++){rtSyncPlans();check(JSON.stringify(RT.plans.get(m.id).plan.path[0])===JSON.stringify(to),'预告不被追击补位或每帧随机改变');}
  const text=ctx.fillText,labels=[];try{ctx.fillText=(s,...args)=>{labels.push(String(s));return text.call(ctx,s,...args);};drawMonsters();}finally{ctx.fillText=text;}
  check(labels.includes('恐惧'),'恐惧持续显示状态提示');
  RT.world=state.due;rtEnemyTick();rtPlayerTick(.11);check(m.col===to.col&&m.row===to.row,'恐惧按蓝色预告落位');
  delete m.arenaStatuses.fear;rtSyncPlans();check(!RT.plans.get(m.id).plan._rtFear,'恐惧解除恢复普通预告');
  m=scene();const blocked={type:'chase',cells:[],path:[{col:5,row:3}]};SINGLE_STEP.plans.set(m.id,blocked);RT.plans.set(m.id,{plan:blocked,start:0,due:1});
  // 已预告之后落点被另一只怪物占住。
  stepSpawnOriginal('step_fixed',['地面'],null,{col:5,row:3});rtSyncPlans();p=RT.plans.get(m.id).plan;
  check(!p.path?.some(c=>c.col===5&&c.row===3),'被占住的旧落点不再显示蓝色预告');
  check(p.path?.length,'有绕路空间时重新寻路');const alternate={...p.path.at(-1)};RT.world=RT.plans.get(m.id).due;rtEnemyTick();rtPlayerTick(.11);
  check(m.col===alternate.col&&m.row===alternate.row,'重新规划后确实移动');
  m=scene();arenaStatusUntil(m,'rooted',2);const move={type:'chase',cells:[],path:[{col:5,row:3}]};SINGLE_STEP.plans.set(m.id,move);RT.plans.set(m.id,{plan:move,start:0,due:1});
  check(singleStepResolvePlan(m,move,{preview:true,turn:arenaEffects.turn}).type==='wait','束缚时预告显示等待而非移动');
  let blue=false;const stroke=ctx.strokeRect;try{ctx.strokeRect=function(...args){if(ctx.strokeStyle==='#74bdff')blue=true;return stroke.apply(this,args);};drawDangerOverlay();}finally{ctx.strokeRect=stroke;}check(!blue,'不能行动时不显示虚假蓝格');
  m=scene();const yellow={type:'shot',attackColor:'yellow',dir:{dx:-1,dy:0},cells:[{col:5,row:3},{col:4,row:3},{col:3,row:3}],origin:{col:6,row:3}};
  SINGLE_STEP.plans.set(m.id,yellow);RT.plans.set(m.id,{plan:yellow,start:0,due:1});const interrupt=stepInterruptCells;stepInterruptCells=()=>[{col:5,row:3}];
  try{RT.world=.01;drawDangerOverlay();state=RT.plans.get(m.id);check(state.interruptPulses.length===1,'前沿进入白格触发扩框');
   const frames=[];const originalStroke=ctx.strokeRect;
   try{ctx.strokeRect=function(...args){if(ctx.lineWidth===2.5)frames.push(args);return originalStroke.apply(this,args);};drawDangerOverlay();const first=frames[0][2];frames.length=0;RT.world=.1;drawDangerOverlay();const peak=frames[0][2];check(peak>first,'白框快速向外扩展');
    frames.length=0;RT.world=.3;drawDangerOverlay();check(frames[0][2]<peak,'离开白格前收缩回去');
    frames.length=0;RT.world=1/3;drawDangerOverlay();check(!frames.length&&!state.interruptPulses.length,'前沿离开白格的同一时刻终止，无拖尾');
    // 改成2秒前摇后，窗口和动画都同步延长到2/3秒。
    state.due=2;RT.world=.6;frames.length=0;drawDangerOverlay();check(frames.length===1,'更长前摇按窗口长度播放');
    RT.world=2/3;frames.length=0;drawDangerOverlay();check(!frames.length,'更长窗口退出时同样立刻终止');
   }finally{ctx.strokeRect=originalStroke;}
   RT.world=1;drawDangerOverlay();check(!state.interruptKeys.size,'离开白格后关闭可打断提示');
  }finally{stepInterruptCells=interrupt;}
 });assert.deepEqual(errors,[]);console.log('PASS: 恐惧提示与稳定逃跑预告、落点阻挡重新寻路、束缚隐藏虚假蓝格、可打断扩框');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
