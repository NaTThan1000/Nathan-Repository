const assert=require('node:assert/strict'),path=require('node:path');
const {pathToFileURL}=require('node:url');const {chromium}=require('../tools/runtime-deps.cjs').runtimeDependency('playwright');
(async()=>{const browser=await chromium.launch({headless:true,channel:'chrome'});try{
 const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(pathToFileURL(path.resolve(__dirname,'../custom-arena.html')).href+'?rules=realtime');await page.waitForFunction(()=>!document.querySelector('#arena-start').disabled);await page.selectOption('#arena-rules','realtime');await page.clock.install({time:new Date(0)});await page.clock.pauseAt(new Date(60000));
 await page.evaluate(()=>{
  const check=(v,m)=>{if(!v)throw Error(m);};
  function scene(id='step_fixed'){arenaBossEncounter=null;arena.start={col:2,row:3};arena.placements=new Map([['5,3',{kind:'monster',id,col:5,row:3}]]);arenaLoad(false);player.invincibleSteps=0;playerInventory=[];recalcAllStats();monsters[0].hp=monsters[0].maxHp=100;return monsters[0];}
  // 普通怪与正式Boss攻击阶段都走实际调度，红招1秒，黄招按覆盖跨度分配1～3秒。
  for(const id of ['step_fixed','step_mobile','step_fighter','boss_jumper_i'])for(const color of ['red','yellow']){
   const enemy=scene(id),attack={type:id.startsWith('boss')?'boss-phase':'shot',stage:'lob',hit:true,breakCapacity:0,attackColor:color,origin:{col:5,row:3},dir:{dx:-1,dy:0},cells:[{col:4,row:3},{col:3,row:3},{col:2,row:3}]};
   SINGLE_STEP.plans.set(enemy.id,attack);RT.plans.delete(enemy.id);rtSyncPlans();const s=RT.plans.get(enemy.id);
   check(Math.abs(s.due-s.start-(color==='red'?1:1.3))<1e-7,'实际调度时长 '+id+' '+color);
   const arcs=[],labels=[],arc=ctx.arc,text=ctx.fillText;
   try{ctx.arc=function(...a){if(ctx.lineWidth===3)arcs.push({color:ctx.strokeStyle,r:a[2],x:a[0],y:a[1]});return arc.apply(this,a);};ctx.fillText=function(value,...a){if(value==='!')labels.push(ctx.fillStyle);return text.call(this,value,...a);};
    RT.world=s.start+.01;drawMonsters();RT.world=s.start+.15;drawMonsters();
    const colorHex=color==='red'?'#ff5353':'#ffcd48',rings=arcs.filter(a=>a.color===colorHex);check(labels.includes(colorHex),'感叹号匹配招式颜色');
    if(color==='red'){
     check(rings.length===2&&rings[1].r>rings[0].r,'红招从怪物位置快速扩散');const origin=project(enemy.px+CELL*((enemy.size||1)-1)/2,enemy.py+CELL*((enemy.size||1)-1)/2);check(Math.abs(rings[0].x-origin.x)<1e-6&&Math.abs(rings[0].y-origin.y)<1e-6,'扩散中心为怪物位置');
     arcs.length=0;RT.world=s.start+.3;drawMonsters();const peak=arcs[0].r;arcs.length=0;RT.world=s.start+.5;drawMonsters();check(arcs[0].r<peak,'后半段收束');arcs.length=0;RT.world=s.start+.6;drawMonsters();check(!arcs.length,'0.6秒结束');
    }else check(rings.length===0,'黄招保留静态提示，不播放扩散特效');
   }finally{ctx.arc=arc;ctx.fillText=text;}
  }
  for(const [span,seconds]of [[1,1],[2,1.15],[5,1.6],[9,1.8],[13,1.8]])check(rtPlanDuration({type:'shot',attackColor:'yellow',cells:Array.from({length:span},(_,col)=>({col,row:3}))})===seconds,'黄招覆盖跨度 '+span);
  let mover=scene('step_fighter');const movePlan={type:'chase',cells:[],path:[{col:6,row:3}]};SINGLE_STEP.plans.set(mover.id,movePlan);RT.plans.set(mover.id,rtPlanState(movePlan,0));RT.world=.1;
  const colors=[],outline=ctx.strokeRect;try{ctx.strokeRect=function(...a){colors.push(ctx.strokeStyle);return outline.apply(this,a);};drawDangerOverlay();}finally{ctx.strokeRect=outline;}
  ctx.save();ctx.strokeStyle=rtYellowChargeColor(.1);const moveColor=ctx.strokeStyle;ctx.restore();
  check(colors.includes(moveColor)&&!colors.includes('#74bdff'),'普通移动预告统一使用黄色充能渐变');
  let m=scene();const p={type:'shot',attackColor:'yellow',breakCapacity:0,origin:{col:5,row:3},dir:{dx:-1,dy:0},cells:[{col:4,row:3},{col:3,row:3},{col:2,row:3}]};
  SINGLE_STEP.plans.set(m.id,p);RT.plans.set(m.id,rtPlanState(p,0,m));RT.world=.2;stepTestHooks.onDirectWeaponHit(m,performance.now());check(!RT.plans.get(m.id).until,'普通黄招开始命中也不会打断');
  m=scene('step_mobile');Object.assign(player,{col:0,row:3});const long=stepVariantSpecial(m,{dx:-1,dy:0},'long-shot','shot');
  SINGLE_STEP.plans.set(m.id,long);RT.plans.set(m.id,{plan:long,start:0,due:1});const length=long.cells.length;
  singleStepDisplaceMonster(m,6,3);const changed=RT.plans.get(m.id).plan;
  check(changed.cells.length===length+1&&changed.cells.some(c=>c.col===0),'击退后长射线延长，保留原远端覆盖');check(RT.plans.get(m.id).due===1&&changed.dir.dx===-1,'方向和进度不重计');
  m=scene();const red={type:'shot',attackColor:'red',cells:[{col:2,row:3},{col:3,row:3},{col:4,row:3}],dir:{dx:-1,dy:0},origin:{col:5,row:3}};
  SINGLE_STEP.plans.set(m.id,red);RT.plans.set(m.id,{plan:red,start:0,due:1});RT.world=.7;Object.assign(player,{col:2,row:4});rtDodge({col:2,row:3});
  const shot=SINGLE_STEP.shots.find(s=>s._rtDodgeVisual);check(shot,'提前执行的攻击生成弹道');check(!stepTimeFx.active&&RT.freezeLead>0,'先播放攻击，冻结覆盖层稍后进入');
  const start=shot.start;rtPlayerTick(.03);check(shot.start===start&&!stepTimeFx.active,'触发弹道继续播放且未提前覆盖');
  rtPlayerTick(.04);check(shot.start===start&&stepTimeFx.active,'弹道完成后进入冻结');
  damageMonster(m,99999);check(RT.freeze===0&&!stepTimeFx.active,'直接击杀最后一只立即解冻');
  const boss=scene('boss_jumper_i');boss.hp=1;playerStats.attack=10;playerInventory=['trial_weapon_counterTime'];
  const attack={type:'boss-phase',stage:'lob',attackColor:'red',hit:true,cells:[{col:2,row:3}],dir:{dx:-1,dy:0}};
  SINGLE_STEP.plans.set(boss.id,attack);RT.plans.set(boss.id,{plan:attack,start:0,due:1});RT.world=.7;Object.assign(player,{col:2,row:4});rtDodge({col:2,row:3});
  check(!hasMonstersAlive()&&RT.freeze===0&&RT.freezeLead===0&&!stepTimeFx.active,'反杀时间击杀最后Boss后不能重新打开冻结层');
  rtPlayerTick(.5);check(!stepTimeFx.active&&RT.freeze===0,'后续帧不复活冻结');
 });assert.deepEqual(errors,[]);console.log('PASS: 打断窗口离开失效、清房解冻与反杀Boss、触发弹道先播、强制位移重算长射线');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
