const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('../tools/runtime-deps.cjs').runtimeDependency('playwright');

async function arenaTest(page){
 await page.waitForSelector('#arena-start:enabled');
 await page.selectOption('#arena-rules','counter');
 await page.selectOption('#arena-kind','monster');
 await page.selectOption('#arena-entry','step_v5_fighter');
 // 从原布置面板摆怪和开测。不要使用单独的战斗界面。
 await page.evaluate(()=>{
  arena.start={col:5,row:3};
  arenaPlace(3,3,false);
 });
 await page.click('#arena-start');
 assert.equal(await page.locator('#counter-launch, #counter-practice').count(),0);
 await page.keyboard.press('a');
 await page.waitForFunction(()=>SINGLE_STEP.step===1,null,{timeout:2500});
 assert.deepEqual(await page.evaluate(()=>[player.col,monsters[0].col,monsters[0].hp,playerStats.hp]),[5,3,7,10]);
 await page.keyboard.press('r');
 assert.equal(await page.evaluate(()=>monsters[0].hp),11);
 await page.evaluate(()=>{
  const check=(v,m)=>{if(!v)throw Error(m);};
  const scene=(...units)=>{
   arena.placements=new Map(units.map(([kind,col,row=3])=>[arenaKey(col,row),{kind:'monster',id:'step_'+kind,col,row}]));
   arenaLoad(false);
   check(monsters.length===units.length,'怪物布置数');
   return monsters[0];
  };
  const move=d=>singleStepAct('move',d),shoot=d=>singleStepAct('shoot',d);
  const plan=m=>SINGLE_STEP.plans.get(m.id);
  for(const [x,y,d]of [[4,3,'left'],[3,3,'left'],[7,3,'right'],[5,1,'up'],[5,4,'down']]){
   const m=scene(['fighter',x,y]);
   move(d);
   check(player.col===5&&player.row===3&&m.col===x&&m.row===y&&m.hp===7&&playerStats.hp===10,'招架优先于移动和挤怪');
  }
  let m=scene(['fighter',4,2]);check(!plan(m).counter,'斜方不出斩击');
  m=scene(['fighter',3]);move('up');check(playerStats.hp===10&&m.hp===11&&!SINGLE_STEP.bonus,'可正常躲开');
  m=scene(['fighter',3]);shoot('left');check(m.hp===7&&playerStats.hp===9,'黄格射击不触发旧打断');
  m=scene(['small',4]);move('left');check(m.hp===4&&m.col===3&&player.col===4&&playerStats.hp===9,'普通近程保留挤怪');
  m=scene(['fixed',3]);move('up');check(!SINGLE_STEP.bonus&&playerStats.hp===10,'远处激光无奖励');
  m=scene(['fixed',4]);move('up');check(SINGLE_STEP.bonus===2&&playerStats.hp===10,'枪口闪避');
  m=scene(['mobile',1]);shoot('up');
  check(COUNTER_STEP.bullets[0]?.col===4&&!SINGLE_STEP.bonus,'飞弹推进三格');
  move('up');check(SINGLE_STEP.bonus===2&&COUNTER_STEP.bullets[0]?.col===7,'第一格闪避');
  move('down');shoot('left');
  check(!SINGLE_STEP.bonus&&COUNTER_STEP.bullets[0]?.col===7&&m.hp===3,'时停不推进飞弹');
  m=scene(['mobile',0]);shoot('up');move('up');check(!SINGLE_STEP.bonus&&playerStats.hp===10,'第二格闪避');
  m=scene(['mobile',1]);shoot('up');shoot('left');check(playerStats.hp===9&&m.hp===3,'射击不消弹');
  m=scene(['fighter',3]);COUNTER_STEP.bullets.push({col:5,row:2,dir:{dx:0,dy:1},id:-1});move('left');
  check(m.hp===7&&!SINGLE_STEP.bonus&&playerStats.hp===9,'原地招架不避弹');
  m=scene(['fixed',4],['fixed',6]);move('up');check(SINGLE_STEP.bonus===4,'两次精准闪避叠加');
  m=scene(['charger',2]);move('up');
  check(m.col===5&&plan(m).charging&&!SINGLE_STEP.bonus,'冲锋推进');
  shoot('down');check(m.hp===7&&plan(m).remaining===2&&m.col===5,'打断当回合');
  shoot('down');check(m.hp===3&&plan(m).remaining===1,'追射一轮');
  shoot('down');check(m.hp===0,'追射两轮');
  m=scene(['charger',2]);move('up');shoot('down');shoot('up');shoot('up');
  check(plan(m).type!=='counter-stun'&&m.col===5,'两整回合后恢复');
  m=scene(['charger',3]);move('up');shoot('down');check(m.hp===11&&m.col===9,'打过的轨迹无效');
  m=scene(['charger',1]);shoot('left');shoot('left');check(m.hp===3&&plan(m).type!=='counter-stun','正面不得打断');
  m=scene(['charger',2]);COUNTER_STEP.bullets.push({col:6,row:3,dir:{dx:-1,dy:0},id:-1});
  move('up');shoot('down');shoot('down');
  check(m.hp===3&&plan(m).remaining===2&&COUNTER_STEP.bullets[0]?.col===3,'子弹时间侧击叠加');
 });
 await page.selectOption('#arena-rules','interrupt');
 assert.deepEqual(await page.evaluate(()=>[COUNTER_STEP.enabled,COUNTER_STEP.bullets.length,arena.placements.size,monsters.length]),[false,0,1,1]);
 await page.selectOption('#arena-rules','counter');
 await page.click('#arena-next-floor');
 assert.deepEqual(await page.evaluate(()=>[arena.floor,monsters[0].cfgId,monsters[0].hp]),[2,'step_charger',11]);
}

async function runTest(page){
 await page.waitForFunction(()=>rtRunState()&&MONSTER_DB.step_fixed);
 for(const [id,count]of [['counter',25],['interrupt',3],['counter',25],['realtime',25],['onslaught',18],['counter',25]]){
  await page.selectOption('#rt-mode',id);
  assert.equal(await page.evaluate(()=>Object.keys(allFloors).length),count,id);
 }
 await page.click('#btn-start-game');
 await page.keyboard.press('g');
 assert.equal(await page.evaluate(()=>currentFloor.floorNum),1);
 const finish=()=>page.evaluate(()=>{
  const s=rtRunState();
  for(let i=0;i<16&&!s.cleared;i++){
   for(const m of [...monsters])damageMonster(m,99999);
   updateRoomCombatState();counterAfterAction();
  }
  if(!s.cleared||!s.ladder||s.nextWave!==s.waves.length)throw Error('换层条件异常 '+currentRoomId);
  return currentFloor.floorNum;
 });
 assert.equal(await finish(),1);
 await page.keyboard.press('g');
 if(await page.evaluate(()=>currentFloor.floorNum===1))await page.keyboard.press('g');
 assert.equal(await finish(),2);
 await page.evaluate(()=>{
  const to=rtRunState().ladder;
  const from=STEP_CARDINAL.map(([dx,dy])=>({col:to.col-dx,row:to.row-dy,dx,dy})).find(c=>!isWall(c.col,c.row));
  player.col=from.col;player.row=from.row;
  RT_RUN.confirmRoom=currentRoomId;
  singleStepAct('move',Object.keys(DIR_VEC).find(k=>DIR_VEC[k].dx===from.dx&&DIR_VEC[k].dy===from.dy));
 });
 for(let i=3;i<=25;i++){
  assert.equal(await finish(),i);
  assert.ok(await page.evaluate(()=>rtRunAdvance()||rtRunAdvance()));
 }
 assert.equal(await page.evaluate(()=>gameOver),true);
}

(async()=>{
 const browser=await chromium.launch({headless:true,channel:'chrome'});
 try{
  const errors=[];
  for(const [file,test]of [['custom-arena',arenaTest],['turnbased-shoot-demo-pack',runTest]]){
   const page=await browser.newPage({viewport:{width:1280,height:980}});
   page.on('pageerror',e=>errors.push(e.message));
   await page.goto(pathToFileURL(path.resolve(__dirname,'../'+file+'.html')).href);
   await test(page);
  if(file==='custom-arena')await v5Test(page);
   await page.close();
  }
  assert.deepEqual(errors,[]);
  console.log('PASS: 单步反制原界面、自由布置、招架、弹道、闪避、冲锋、模式回切与25房清场推进');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

async function v5Test(page){
 await page.click('#arena-edit');
 await page.selectOption('#arena-rules','counter');
 await page.selectOption('#arena-kind','monster');
 const names=await page.locator('#arena-entry option').allTextContents();
 assert.equal(names.length,12);
 assert.ok(names.every(n=>n.startsWith('V5-')));
 await page.evaluate(()=>{
  const check=(v,m)=>{if(!v)throw Error(m);};
  const move=d=>singleStepAct('move',d),shoot=d=>singleStepAct('shoot',d);
  const plan=m=>SINGLE_STEP.plans.get(m.id);
  const original=monsterActionRandom;
  function scene(kind,col=3,row=3,roll=.1){
   monsterActionRandom=original;
   arena.start={col:5,row:3};
   arena.placements=new Map([['m',{kind:'monster',id:'step_v5_'+kind,col,row}]]);
   arenaLoad(false);
   monsterActionRandom=()=>roll;
   SINGLE_STEP.plans.clear();singleStepPlan();
   monsterActionRandom=original;
   return monsters[0];
  }
  try{
   check(MONSTER_DB.step_v5_big!==MONSTER_DB.step_big&&STEP_ENEMIES.v5_big!==STEP_ENEMIES.big,'独立副本');
   let m=scene('small',4);move('up');check(m.hp===4&&!SINGLE_STEP.bonus,'小史莱姆原规则');
   m=scene('big');check(plan(m).shape==='split','两格仅可用分裂攻击');
   move('up');
   let child=monsters.find(o=>o!==m);
   check(child?.cfgId==='step_v5_small'&&child.col===5&&child.row===3&&plan(m).type==='recover','落空最远格生成并休息');
   check(!child._stepAction,'新生不在当回合执行');
   m=scene('big');move('left');
   check(monsters.length===1&&m.hp===7&&player.col===5,'招架不生成');
   m=scene('big');shoot('up');
   child=monsters.find(o=>o!==m);
   check(child&&Math.abs(child.col-5)+Math.abs(child.row-3)===1&&playerStats.hp===9,'命中后生成相邻格');
   m=scene('big',4,3,.9);check(plan(m).shape==='split','贴身抽选分裂攻击');
   m=scene('big',4,3,.1);check(plan(m).shape==='melee','贴身抽选普通近战');
   move('up');check(monsters.length===1&&plan(m).type!=='recover','普通近战无额外休息');
   m=scene('big');damageMonster(m,9999);
   check(monsters.length===2&&monsters.every(o=>o.cfgId==='step_v5_small'),'死亡仍分裂V5小怪');
   for(const roll of [.1,.9]){
    m=scene('elite_fighter',3,3,roll);
    check(plan(m).shape===(roll<.5?'parry':'wide'),'高级近战两种权重');
    check(plan(m).cells.length===(roll<.5?2:6),'两格与3+3');
   }
   m=scene('elite_fighter',4,3,.9);move('left');
   check(player.col===4&&playerStats.hp<10,'重击不能招架');
   m=scene('fighter');move('left');check(m.hp===7&&plan(m).type==='recover','普通近战招架');
   m=scene('small_mobile',2);check(plan(m).counter==='laser'&&plan(m).cells.length===3&&m.hp===2,'普通移动射手三格激光');
   m=scene('small_mobile',1);check(!plan(m).counter,'三格外不射击');
   for(const roll of [.1,.9]){
    m=scene('mobile',2,3,roll);
    check(plan(m).shape===(roll<.5?'laser':'fan'),'高级射手权重');
    check(plan(m).cells.length===(roll<.5?3:6),'三格激光与1+2+3');
   }
   m=scene('fixed',0);check(plan(m).counter==='projectile','固定射手不限距离发弹');
   shoot('up');check(COUNTER_STEP.bullets[0]?.col===3,'飞弹每回合三格');
   currentRoomGrid[6][3]=TILE.ROCK;initTileData();
   move('up');check(!COUNTER_STEP.bullets.length,'飞弹碰撞障碍即终止');
   m=scene('fixed',0);currentRoomGrid[2][3]=TILE.ROCK;initTileData();SINGLE_STEP.plans.clear();singleStepPlan();
   check(!plan(m).counter,'射线被阻挡时不发射');
   m=scene('charger',3);move('up');
   check(m.col===5&&plan(m).charging,'V5冲锋每回合两格');
   shoot('down');check(plan(m).remaining===2&&m.hp===7,'侧击仍眩晕两回合');
   shoot('down');shoot('down');check(m.hp===0,'侧击两次追射可击杀');
   m=scene('charger',3);shoot('up');
   check(m.col===5&&playerStats.hp===9&&plan(m).charging&&(player.col!==5||player.row!==3),'挤开玩家后继续冲锋');
   m=scene('charger',0);check(plan(m).counter==='rush','远距离同排也起冲');
   move('up');check(m.col===2,'远距冲锋速度');
   m=scene('big');move('up');
   COUNTER_STEP.bullets.push({col:1,row:1,dir:{dx:1,dy:0},id:-1,v5:true});
   arenaLoad(false);check(!COUNTER_STEP.bullets.length,'重试清理飞弹');
  }finally{monsterActionRandom=original;}
 });
 console.log('PASS: V5副本隔离、加权招式、生成与反击、三格飞弹碰撞、两格冲锋及眩晕');
}
