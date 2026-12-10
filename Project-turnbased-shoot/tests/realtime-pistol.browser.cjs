const assert=require('node:assert/strict'),path=require('node:path');
const {pathToFileURL}=require('node:url'),{chromium}=require('../tools/runtime-deps.cjs').runtimeDependency('playwright');
(async()=>{const browser=await chromium.launch({headless:true,channel:'chrome'});try{
 const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(pathToFileURL(path.resolve(__dirname,'../custom-arena.html')).href+'?rules=realtime');await page.waitForFunction(()=>!document.querySelector('#arena-start').disabled);
 await page.selectOption('#arena-rules','realtime');await page.selectOption('#arena-gun','pistol');await page.clock.install({time:new Date(0)});await page.clock.pauseAt(new Date(60000));
 await page.evaluate(()=>{
  const check=(v,m)=>{if(!v)throw Error(m);},near=(a,b)=>Math.abs(a-b)<1e-7;
  function scene(){arenaBossEncounter=null;arena.start={col:2,row:3};arena.placements=new Map([['8,3',{kind:'monster',id:'step_fixed',col:8,row:3}]]);arenaLoad(false);monsters[0].hp=monsters[0].maxHp=10000;player.invincibleSteps=0;}
  scene();check(RT.gun==='pistol'&&RT.pistolCharge===1,'自定义场选新手枪，开局就绪');RT.ammo=0;
  check(rtShoot('right')&&RT.ammo===0,'零弹药也能发射，不消耗弹匣');check(!rtShoot('up')&&RT.pistolCharge===0,'换方向不能绕过间隔');check(!rtReload()&&RT.reload===0,'无需换弹');
  rtPlayerTick(.25);check(near(RT.pistolCharge,.5)&&!rtShoot('right'),'0.25秒只恢复一半');rtPlayerTick(.249);check(!rtShoot('right'),'0.499秒不可射击');rtPlayerTick(.001);check(rtShoot('right'),'0.5秒边界可射击');
  for(let i=0;i<12;i++){rtPlayerTick(.5);check(rtShoot('right'),'持续无限弹药 '+i);}check(RT.ammo===0&&RT.reload===0,'连续射击不产生弹匣和换弹');
  scene();RT.ammo=0;rtShoot('right');RT.freeze=2;RT.freezeLead=0;
  rtPlayerTick(.124);check(!rtShoot('right'),'子弹时间0.124秒仍未恢复');rtPlayerTick(.126);check(rtShoot('right'),'子弹时间0.25秒就绪');check(RT.world===0,'射击冷却恢复时世界保持冻结');
  RT.freeze=.1;RT.freezeLead=0;RT.pistolCharge=0;rtPlayerTick(.2);check(near(RT.pistolCharge,.6),'跨出子弹时间只加速其中0.1秒');
  RT.freeze=2;RT.freezeLead=.06;RT.pistolCharge=0;rtPlayerTick(.1);check(near(RT.pistolCharge,.28),'攻击表现引导阶段不提前享受射速加成');
  scene();rtShoot('right');rtPlayerTick(.1);const enemy=monsters[0],red={type:'shot',attackColor:'red',origin:{col:enemy.col,row:enemy.row},dir:{dx:-1,dy:0},cells:[{col:2,row:3}]};
  SINGLE_STEP.plans.set(enemy.id,red);RT.plans.set(enemy.id,rtPlanState(red,RT.world));Object.assign(player,{col:2,row:4});RT.world=RT.plans.get(enemy.id).due-.3;rtDodge({col:2,row:3});check(RT.freeze>0,'实际闪避触发子弹时间');
  const lead=RT.freezeLead;rtPlayerTick(lead);const afterLead=RT.pistolCharge;rtPlayerTick(.1);check(near(RT.pistolCharge,Math.min(1,afterLead+.4)),'实际闪避触发后恢复速度翻倍');
  scene();rtShoot('right');rtPlayerTick(.2);RT.freeze=2;RT.freezeLead=0;rtPlayerTick(.1);check(near(RT.pistolCharge,.8),'中途触发子弹时间保留已恢复进度');rtEndFreeze();rtPlayerTick(.1);check(near(RT.pistolCharge,1),'结束后按正常速度完成剩余进度');
  rtShoot('right');rtPlayerTick(.2);const progress=RT.pistolCharge;rtNewRoom();check(RT.pistolCharge===progress,'换房保留射击冷却进度');
  playerInventory=['single_step_fire_rate','realtime_magazine'];recalcAllStats();RT.pistolCharge=0;rtPlayerTick(.25);check(near(RT.pistolCharge,.5),'装填与容量不影响手枪首测间隔');
  const rect=ctx.rect,strokes=ctx.stroke,draws=[];let ammoRects=0;
  try{ctx.rect=function(...a){ammoRects++;return rect.apply(this,a);};ctx.stroke=function(...a){draws.push(ctx.strokeStyle);return strokes.apply(this,a);};rtDrawAmmo();check(ammoRects===0&&draws.includes('#70d8ed'),'角色仅显示循环小充能条，不显示弹匣');}finally{ctx.rect=rect;ctx.stroke=strokes;}
  rtUpdateHUD();check(!document.querySelector('#rt-gun').classList.contains('ready'),'HUD同步未就绪');RT.pistolCharge=1;rtUpdateHUD();check(document.querySelector('#rt-gun').classList.contains('ready'),'HUD同步就绪');
  scene();RT.ammo=0;RT.freeze=0;rtKey('ArrowRight',true);const shots=totalShots;rtPlayerTick(.499);check(totalShots===shots,'长按期间遵守射击间隔');rtPlayerTick(.001);check(totalShots===shots+1,'长按在0.5秒后自动连射');rtPlayerTick(.5);check(totalShots===shots+2,'持续长按继续射击');rtKey('ArrowRight',false);rtPlayerTick(.5);check(totalShots===shots+2,'松开后停止连射');
  rtKey('ArrowUp',true);RT.freeze=2;RT.freezeLead=0;const frozenShots=totalShots;rtPlayerTick(.25);check(totalShots===frozenShots+1,'子弹时间长按每0.25秒连射');rtClearHeld();rtPlayerTick(.5);check(totalShots===frozenShots+1,'暂停或失焦清除长按后不再自动射击');
  scene();RT.freeze=0;rtKey('ArrowRight',true);rtKey('ArrowUp',true);rtPlayerTick(.5);check(player.facing==='up','多方向按住使用最后按下方向');rtKey('ArrowUp',false);rtPlayerTick(.5);check(player.facing==='right','松开最后方向恢复仍按住方向');rtKey('ArrowRight',false);
 });assert.deepEqual(errors,[]);
 const main=await browser.newPage();main.on('pageerror',e=>errors.push(e.message));await main.goto(pathToFileURL(path.resolve(__dirname,'../turnbased-shoot-demo-pack.html')).href+'?rules=realtime');await main.waitForFunction(()=>document.querySelector('#btn-start-game')&&!document.querySelector('#btn-start-game').disabled);
 await main.selectOption('#rt-weapon','pistol');await main.evaluate(()=>startGameFromMenu());assert.deepEqual(await main.evaluate(()=>[RT.enabled,RT.gun,RT.pistolCharge]),[true,'pistol',1]);
 assert.deepEqual(errors,[]);console.log('PASS: 无限弹药手枪、0.5/0.25秒间隔、子弹时间跨界、换房保留、循环条、长按连射／松开停止及双入口选择');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
