const assert=require('node:assert/strict'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('../tools/runtime-deps.cjs').runtimeDependency('playwright');
(async()=>{const browser=await chromium.launch({headless:true,channel:'chrome'});try{
 const page=await browser.newPage({viewport:{width:1280,height:1000}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(pathToFileURL(path.resolve(__dirname,'../custom-arena.html')).href+'?rules=realtime');await page.waitForFunction(()=>!document.querySelector('#arena-start').disabled);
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
  // 普通黄招不再一击打断，整个攻击范围统一按实际蓄力时长填充。
  arena.start={col:0,row:3};arena.placements=new Map([['2,3',{kind:'monster',id:'step_fixed',col:2,row:3}]]);arenaLoad(false);const m=monsters[0];m.hp=m.maxHp=100;
  const p={type:'shot',attackColor:'yellow',breakCapacity:0,cells:[{col:3,row:3},{col:4,row:3},{col:5,row:3}],dir:{dx:1,dy:0}};
  SINGLE_STEP.plans.set(m.id,p);RT.plans.set(m.id,rtPlanState(p,0,m));const state=RT.plans.get(m.id);RT.world=.3;
  check(Math.abs(rtVisualProgress(m,p,state)-(.3/1.3))<1e-6,'三格普通黄招1.3秒，进度按实际时长');stepTestHooks.onDirectWeaponHit(m,performance.now());check(!state.until,'普通黄招一击命中不打断');
  const reverse=rtActionFill({...p,dir:{dx:-1,dy:0}},p.cells,.25);check(reverse.left===5.25&&reverse.width===.75,'反向从范围另一端推进');
  const down=rtActionFill({...p,dir:{dx:0,dy:1}},[{col:3,row:2},{col:3,row:3},{col:3,row:4}],.5);check(down.top===2&&down.height===1.5,'纵向整体推进');
  return results;
 });
 assert.deepEqual(errors,[]);console.log('PASS: 三类开局枪保留霰弹枪体、旧枪管移除、整个行动范围的进度和打断门槛',JSON.stringify(shotgun));
 await page.selectOption('#arena-rules','interrupt');assert.ok(await page.evaluate(()=>ITEMS_DB.trial_weapon_burstCharge&&ITEMS_DB.trial_weapon_heavyCharge),'旧版保留原枪管');
 }finally{await browser.close();}})().catch(error=>{console.error(error);process.exitCode=1;});
