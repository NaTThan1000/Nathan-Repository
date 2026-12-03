const assert=require('node:assert/strict'),path=require('node:path');
const {pathToFileURL}=require('node:url');const {chromium}=require('../tools/runtime-deps.cjs').runtimeDependency('playwright');
(async()=>{const browser=await chromium.launch({headless:true,channel:'chrome'});try{
 const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(pathToFileURL(path.resolve(__dirname,'../custom-arena.html')).href);await page.waitForFunction(()=>!document.querySelector('#arena-start').disabled);await page.selectOption('#arena-rules','realtime');await page.clock.install({time:new Date(0)});await page.clock.pauseAt(new Date(60000));
 await page.evaluate(()=>{
  const check=(v,m)=>{if(!v)throw Error(m);};
  function scene(id='step_fixed'){arenaBossEncounter=null;arena.start={col:2,row:3};arena.placements=new Map([['5,3',{kind:'monster',id,col:5,row:3}]]);arenaLoad(false);player.invincibleSteps=0;playerInventory=[];recalcAllStats();monsters[0].hp=monsters[0].maxHp=100;return monsters[0];}
  let m=scene();const p={type:'shot',attackColor:'yellow',origin:{col:5,row:3},dir:{dx:-1,dy:0},cells:[{col:4,row:3},{col:3,row:3},{col:2,row:3}]};
  SINGLE_STEP.plans.set(m.id,p);RT.plans.set(m.id,{plan:p,start:0,due:1});const original=stepInterruptCells;stepInterruptCells=()=>[{col:4,row:3}];
  try{
   RT.world=.2;check(rtReadyInterruptCells(m,p).length===1,'进度前沿在白格内可打断');
   RT.world=.4;check(!rtReadyInterruptCells(m,p).length,'前沿已离开白格，不因已填充而保持有效');
   Object.assign(player,{col:4,row:3});stepTestHooks.onDirectWeaponHit(m,performance.now());check(!RT.plans.get(m.id).until,'过窗口命中不能打断');
  }finally{stepInterruptCells=original;}
  m=scene('step_mobile');Object.assign(player,{col:0,row:3});const long=stepVariantSpecial(m,{dx:-1,dy:0},'long-shot','shot');
  SINGLE_STEP.plans.set(m.id,long);RT.plans.set(m.id,{plan:long,start:0,due:1});const length=long.cells.length;
  singleStepDisplaceMonster(m,6,3);const changed=RT.plans.get(m.id).plan;
  check(changed.cells.length===length+1&&changed.cells.some(c=>c.col===0),'击退后长射线延长，保留原远端覆盖');check(RT.plans.get(m.id).due===1&&changed.dir.dx===-1,'方向和进度不重计');
  m=scene();const red={type:'shot',attackColor:'red',cells:[{col:2,row:3},{col:3,row:3},{col:4,row:3}],dir:{dx:-1,dy:0},origin:{col:5,row:3}};
  SINGLE_STEP.plans.set(m.id,red);RT.plans.set(m.id,{plan:red,start:0,due:1});Object.assign(player,{col:2,row:4});rtDodge({col:2,row:3});
  const shot=SINGLE_STEP.shots.find(s=>s._rtDodgeVisual);check(shot,'提前执行的攻击生成弹道');check(!stepTimeFx.active&&RT.freezeLead>0,'先播放攻击，冻结覆盖层稍后进入');
  const start=shot.start;rtPlayerTick(.03);check(shot.start===start&&!stepTimeFx.active,'触发弹道继续播放且未提前覆盖');
  rtPlayerTick(.04);check(shot.start===start&&stepTimeFx.active,'弹道完成后进入冻结');
  damageMonster(m,99999);check(RT.freeze===0&&!stepTimeFx.active,'直接击杀最后一只立即解冻');
  const boss=scene('boss_jumper_i');boss.hp=1;playerStats.attack=10;playerInventory=['trial_weapon_counterTime'];
  const attack={type:'boss-phase',stage:'lob',attackColor:'red',hit:true,cells:[{col:2,row:3}],dir:{dx:-1,dy:0}};
  SINGLE_STEP.plans.set(boss.id,attack);RT.plans.set(boss.id,{plan:attack,start:0,due:1});Object.assign(player,{col:2,row:4});rtDodge({col:2,row:3});
  check(!hasMonstersAlive()&&RT.freeze===0&&RT.freezeLead===0&&!stepTimeFx.active,'反杀时间击杀最后Boss后不能重新打开冻结层');
  rtPlayerTick(.5);check(!stepTimeFx.active&&RT.freeze===0,'后续帧不复活冻结');
 });assert.deepEqual(errors,[]);console.log('PASS: 打断窗口离开失效、清房解冻与反杀Boss、触发弹道先播、强制位移重算长射线');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
