const assert=require('node:assert/strict'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('../tools/runtime-deps.cjs').runtimeDependency('playwright');
(async()=>{const browser=await chromium.launch({headless:true,channel:'chrome'});try{
 const page=await browser.newPage({viewport:{width:1280,height:1000}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(pathToFileURL(path.resolve(__dirname,'../custom-arena.html')).href);await page.waitForFunction(()=>!document.querySelector('#arena-start').disabled);
 await page.selectOption('#arena-rules','realtime');await page.clock.install();await page.clock.pauseAt(new Date());
 const shotgun=await page.evaluate(()=>{
  const check=(v,message)=>{if(!v)throw Error(message);},results=[];
  check(!ITEMS_DB.trial_weapon_burstCharge&&!ITEMS_DB.trial_weapon_heavyCharge,'新版移出两种旧蓄力枪管');
  check(!ITEM_POOL_ALL.some(id=>/burstCharge|heavyCharge/.test(id)),'正式抽取池也排除旧蓄力枪管');
  for(const gun of ['magazine','recharge','charge']){
   RT.gun=gun;arena.start={col:2,row:3};arena.placements=new Map([2,3,4].map(row=>['4,'+row,{kind:'monster',id:'step_fixed',col:4,row}]));arenaLoad(false);
   for(const m of monsters)m.hp=m.maxHp=100;playerInventory=['trial_weapon_shotgun'];recalcAllStats();
   const previous=Math.random;let roll=0;
   try{Math.random=()=>[.1,.5,.9][roll++%3];
    if(gun==='charge'){rtKey('ArrowRight',true);rtPlayerTick(RT_CONFIG.chargeSeconds);rtKey('ArrowRight',false);}else rtShoot('right');
   }finally{Math.random=previous;}
   const hit=monsters.filter(m=>m.hp<100).map(m=>m.row).sort();check(hit.join(',')==='2,3,4','开局枪械类型不应禁用霰弹：'+gun);
   check(RT.traces.length>=20,'每次发射实际产生霰弹弹体：'+gun);results.push({gun,hit,pellets:RT.traces.length});
  }
  // 三格范围整体推进；未走到远端打断格时，站对位置也不能提前打断。
  arena.start={col:0,row:3};arena.placements=new Map([['2,3',{kind:'monster',id:'step_fixed',col:2,row:3}]]);arenaLoad(false);const m=monsters[0];m.hp=m.maxHp=100;
  Object.assign(player,{col:5,row:3});const p={type:'shot',attackColor:'yellow',cells:[{col:3,row:3},{col:4,row:3},{col:5,row:3}],dir:{dx:1,dy:0}};
  SINGLE_STEP.plans.set(m.id,p);RT.plans.set(m.id,{plan:p,start:0,due:1,early:false});RT.world=.25;
  const previousInterrupt=stepInterruptCells;stepInterruptCells=()=>[{col:5,row:3}];
  try{
   const fill=rtActionFill(p,p.cells,.25);check(fill.left===3&&fill.width===.75,'四分之一进度只能覆盖第一格的一部分');
   const drawFill=ctx.fill;let fills=0;
   try{ctx.fill=function(...args){if(ctx.fillStyle==='#ffcd48')fills++;return drawFill.apply(this,args);};drawDangerOverlay();}finally{ctx.fill=drawFill;}
   check(fills===1,'实际绘制对整个三格范围只填充一次进度，不再逐格重复');
   check(!rtReadyInterruptCells(m,p).length,'远端白格尚未被进度触及');stepTestHooks.onDirectWeaponHit(m,performance.now());check(!RT.plans.get(m.id).until,'进度未到时射击不打断');
   RT.world=.75;check(rtReadyInterruptCells(m,p).length===1,'进度到达远端格后才可打断');stepTestHooks.onDirectWeaponHit(m,performance.now());check(RT.plans.get(m.id).until===2,'进度到达后射击可打断');
   const reverse=rtActionFill({...p,dir:{dx:-1,dy:0}},p.cells,.25);check(reverse.left===5.25&&reverse.width===.75,'反向进度从整个范围另一端推进');
   const down=rtActionFill({...p,dir:{dx:0,dy:1}},[{col:3,row:2},{col:3,row:3},{col:3,row:4}],.5);check(down.top===2&&down.height===1.5,'纵向同样对整体范围推进');
  }finally{stepInterruptCells=previousInterrupt;}
  return results;
 });
 assert.deepEqual(errors,[]);console.log('PASS: 三类开局枪保留霰弹枪体、旧枪管移除、整个行动范围的进度和打断门槛',JSON.stringify(shotgun));
 await page.selectOption('#arena-rules','interrupt');assert.ok(await page.evaluate(()=>ITEMS_DB.trial_weapon_burstCharge&&ITEMS_DB.trial_weapon_heavyCharge),'旧版保留原枪管');
 }finally{await browser.close();}})().catch(error=>{console.error(error);process.exitCode=1;});
