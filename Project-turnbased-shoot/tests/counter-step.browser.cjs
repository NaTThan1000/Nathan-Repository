const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('../tools/runtime-deps.cjs').runtimeDependency('playwright');

async function arenaTest(page){
 await page.waitForSelector('#arena-start:enabled');
 assert.equal(await page.locator('#arena-rules').inputValue(),'counter','自定义场默认最新单步反制版');
 assert.deepEqual(await page.evaluate(()=>[COUNTER_STEP.enabled,RT.enabled,toActive()]),[true,false,false]);
 await page.selectOption('#arena-rules','counter');
 await page.selectOption('#arena-kind','monster');
 await page.selectOption('#arena-entry','step_v5_charger');
 assert.deepEqual(await page.locator('#arena-level option').allTextContents(),['Lv.1 · 5 血','Lv.2 · 7 血','Lv.3 · 10 血']);
 await page.selectOption('#arena-level','3');
 await page.evaluate(()=>arenaPlace(3,3,false));
 await page.click('#arena-start');
 await page.click('#arena-restart');
 assert.deepEqual(await page.evaluate(()=>[monsters[0].counterLevel,monsters[0].hp]),[3,10]);
 await page.click('#arena-edit');
 await page.click('#arena-clear');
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
 assert.deepEqual(await page.evaluate(()=>[player.col,monsters[0].col,monsters[0].hp,playerStats.hp]),[4,2,2,3]);
 await page.keyboard.press('r');
 assert.equal(await page.evaluate(()=>monsters[0].hp),2);
 await page.evaluate(()=>{
  const check=(v,m)=>{if(!v)throw Error(m);};
  const scene=(...units)=>{
   arena.placements=new Map(units.map(([kind,col,row=3])=>[arenaKey(col,row),{kind:'monster',id:'step_'+kind,col,row}]));
   arenaLoad(false);
   playerStats.attack=2; // 旧敌人机制夹具使用固定伤害，新版成长另有专项。
   check(monsters.length===units.length,'怪物布置数');
   return monsters[0];
  };
  const move=d=>singleStepAct('move',d),shoot=d=>singleStepAct('shoot',d);
  const plan=m=>SINGLE_STEP.plans.get(m.id);
  for(const [x,y,d]of [[4,3,'left'],[3,3,'left'],[7,3,'right'],[5,1,'up'],[5,4,'down']]){
   const m=scene(['fighter',x,y]);
   move(d);
   check(player.col===5+Math.sign(x-5)&&player.row===3+Math.sign(y-3)&&m.col===x+Math.sign(x-5)&&m.row===y+Math.sign(y-3)&&m.hp===11&&playerStats.hp===3,'招架优先于移动和挤怪');
  }
  let m=scene(['fighter',4,2]);check(!plan(m).counter,'斜方不出斩击');
  m=scene(['fighter',3]);move('up');check(playerStats.hp===3&&m.hp===11&&!SINGLE_STEP.bonus,'可正常躲开');
  m=scene(['fighter',3]);shoot('left');check(m.hp===9&&playerStats.hp===2,'黄格射击不触发旧打断');
  m=scene(['small',4]);move('left');check(m.hp===4&&m.col===3&&player.col===4&&playerStats.hp===2,'普通近程保留挤怪');
  m=scene(['fixed',3]);move('up');check(!SINGLE_STEP.bonus&&playerStats.hp===3,'远处激光无奖励');
  m=scene(['fixed',4]);move('up');check(SINGLE_STEP.bonus===2&&playerStats.hp===3,'枪口闪避');
  m=scene(['mobile',1]);shoot('up');
  check(COUNTER_STEP.bullets[0]?.col===4&&!SINGLE_STEP.bonus,'飞弹推进三格');
  move('up');check(SINGLE_STEP.bonus===2&&COUNTER_STEP.bullets[0]?.col===7,'第一格闪避');
  move('down');shoot('left');
  check(!SINGLE_STEP.bonus&&COUNTER_STEP.bullets[0]?.col===7&&m.hp===5,'时停不推进飞弹');
  m=scene(['mobile',0]);shoot('up');move('up');check(!SINGLE_STEP.bonus&&playerStats.hp===3,'第二格闪避');
  m=scene(['mobile',1]);shoot('up');shoot('left');check(playerStats.hp===2&&m.hp===5,'射击不消弹');
  m=scene(['fighter',3]);COUNTER_STEP.bullets.push({col:5,row:2,dir:{dx:0,dy:1},id:-1});move('left');
  check(m.hp===11&&SINGLE_STEP.bonus===2&&playerStats.hp===3,'推进招架可同时避弹');
  m=scene(['fixed',4],['fixed',6]);move('up');check(SINGLE_STEP.bonus===4,'两次精准闪避叠加');
  m=scene(['charger',2]);move('up');
  check(m.col===5&&plan(m).charging&&!SINGLE_STEP.bonus,'冲锋推进');
  shoot('down');check(m.hp===9&&plan(m).remaining===2&&m.col===5,'打断当回合');
  shoot('down');check(m.hp===7&&plan(m).remaining===1,'追射一轮');
  shoot('down');check(m.hp===5,'追射两轮');
  m=scene(['charger',2]);move('up');shoot('down');shoot('up');shoot('up');
  check(plan(m).type!=='counter-stun'&&m.col===5,'两整回合后恢复');
  m=scene(['charger',3]);move('up');shoot('down');check(m.hp===11&&m.col===9,'打过的轨迹无效');
  m=scene(['charger',1]);shoot('left');shoot('left');check(m.hp===7&&plan(m).type!=='counter-stun','正面不得打断');
  m=scene(['charger',2]);COUNTER_STEP.bullets.push({col:6,row:3,dir:{dx:-1,dy:0},id:-1});
  move('up');shoot('down');shoot('down');
  check(m.hp===7&&plan(m).remaining===2&&COUNTER_STEP.bullets[0]?.col===3,'子弹时间侧击叠加');
 });
 await page.selectOption('#arena-rules','interrupt');
 assert.deepEqual(await page.evaluate(()=>[COUNTER_STEP.enabled,COUNTER_STEP.bullets.length,arena.placements.size,monsters.length]),[false,0,1,1]);
 await page.selectOption('#arena-rules','counter');
 await page.click('#arena-next-floor');
 assert.deepEqual(await page.evaluate(()=>[arena.floor,monsters[0].cfgId,monsters[0].hp]),[2,'step_charger',11]);
}

async function runTest(page){
 await page.waitForFunction(()=>rtRunState()&&MONSTER_DB.step_fixed);
 assert.equal(await page.locator('#rt-mode').inputValue(),'counter','主包默认最新单步反制版');
 assert.deepEqual(await page.evaluate(()=>[COUNTER_STEP.enabled,RT.enabled,toActive(),Object.keys(allFloors).length]),[true,false,false,24]);
 for(const [id,count]of [['counter',24],['interrupt',3],['counter',24],['realtime',25],['onslaught',18],['counter',24]]){
  await page.selectOption('#rt-mode',id);
  assert.equal(await page.evaluate(()=>Object.keys(allFloors).length),count,id);
 }
 await page.click('#btn-start-game');
 await page.keyboard.press('g');
 assert.equal(await page.evaluate(()=>currentFloor.floorNum),1);
 await page.evaluate(()=>{
  const check=(ok,msg)=>{if(!ok)throw Error(msg);};
  const s=rtRunState();
  const rooms=Object.values(allFloors).map(f=>f.rooms[0]).filter(r=>r.type==='normal');
  check(rooms.length===15&&rooms.every(r=>r.counterWaves.length>=2&&r.counterWaves.every(w=>w.length>=2&&new Set(w).size===w.length)),'每场多波混编');
  for(const r of rooms){
   const sets=r.counterWaves.map(w=>w.slice().sort().join(','));
   check(new Set(sets).size===sets.length,'同房阵容不能只是调换顺序');
  }
  check(monsters.length===2&&monsters.every(m=>m.counterLevel===1&&m.hp===COUNTER_V5_CONFIG.healthByLevel[MONSTER_DB[m.cfgId].counterKind][0]&&counterMonsterName(m).startsWith('♥')),'首波直接进场，显示等级');
  const target=monsters[0];target.hp=1;
  damageMonster(monsters[1],9999);
  Object.assign(target,{col:6,row:3});
  check(singleStepAct('shoot','up')&&!hasMonstersAlive(),'一发清掉最后一个目标');
  check(s.pending.length===2&&s.pending.every(e=>e.warning===2)&&!s.cleared&&!s.ladder&&inCombat,'击杀后等待行动的虚线预告');
  const cells=s.pending.map(e=>e.cell);
  rtRunTick();counterAfterAction(false);
  check(!singleStepAct('invalid')&&s.pending.every(e=>e.warning===2),'时钟、额外行动和无效输入不消耗预告');
  check(singleStepAct('shoot','up')&&s.pending.every((e,i)=>e.warning===1&&e.cell===cells[i])&&!hasMonstersAlive(),'再动一次出现骷髅');
  check(singleStepAct('shoot','down')&&!s.pending.length&&monsters.length===2,'再动一次落地');
  check(monsters.every(m=>cells.some(c=>stepVariantCellMatches(m,c))&&SINGLE_STEP.plans.has(m.id)),'按预告位置落地，先显示计划');
  check(stepVisualEvents.filter(e=>e.type==='counter-land').length===2&&!COUNTER_STEP.bullets.length,'入场有落地效果，无抢先攻击');
 });
 const finish=()=>page.evaluate(()=>{
  const s=rtRunState();
  for(let i=0;i<16&&!s.cleared;i++){
   if(rtRunRoom().type==='normal'){
    for(const m of monsters){
     const hp=COUNTER_V5_CONFIG.healthByLevel[MONSTER_DB[m.cfgId].counterKind]?.[m.counterLevel-1];
     if(m.maxHp!==hp||m.counterLevel>currentFloor.stage)throw Error('等级和血量异常 '+m.name);
    }
   }
   if(rtRunRoom().type==='normal'&&currentFloor.stage>1&&!s.pending.length&&monsters.length>=2){
    const stage=currentFloor.stage;
    const canSurvive=monsters.some(m=>COUNTER_V5_CONFIG.healthByLevel[MONSTER_DB[m.cfgId].counterKind][stage-1]>stage);
    if(canSurvive&&!monsters.some(m=>m.maxHp>stage))throw Error('已有成员能承接高等级时不应全波一枪');
    if(!monsters.some(m=>m.counterLevel===1))throw Error('保留低等级目标');
   }
   for(const m of [...monsters])damageMonster(m,99999);
   updateRoomCombatState();counterAfterAction();
  }
  if(!s.cleared||!s.ladder||s.nextWave!==s.waves.length)throw Error('换层条件异常 '+currentRoomId);
  return currentFloor.floorNum;
 });
 assert.equal(await finish(),1);
 await page.evaluate(()=>{SINGLE_STEP.weaponCharge=4;});
 await page.keyboard.press('g');
 if(await page.evaluate(()=>currentFloor.floorNum===1))await page.keyboard.press('g');
 await page.evaluate(()=>{
  for(const m of [...monsters])damageMonster(m,9999);
  updateRoomCombatState();counterAfterAction();counterAfterAction();
  const s=rtRunState(),blocked=s.pending[0],origin={col:player.col,row:player.row};
  Object.assign(player,blocked.cell);
  counterAfterAction();
  if(s.pending.length!==1||s.pending[0]!==blocked||monsters.length!==1||s.cleared)throw Error('被占落点单独延迟');
  Object.assign(player,origin);
  counterAfterAction();
  if(s.pending.length||!monsters.some(m=>stepVariantCellMatches(m,blocked.cell)))throw Error('让出位置按原预告落地');
 });
 assert.equal(await finish(),2);
 assert.equal(await page.evaluate(()=>SINGLE_STEP.weaponCharge),4,'主包换层保留未满蓄力');
 await page.evaluate(()=>{
  SINGLE_STEP.weaponCharge=7;
  const to=rtRunState().ladder;
  const from=STEP_CARDINAL.map(([dx,dy])=>({col:to.col-dx,row:to.row-dy,dx,dy})).find(c=>!isWall(c.col,c.row));
  player.col=from.col;player.row=from.row;
  RT_RUN.confirmRoom=currentRoomId;
  singleStepAct('move',Object.keys(DIR_VEC).find(k=>DIR_VEC[k].dx===from.dx&&DIR_VEC[k].dy===from.dy));
 });
 for(let i=3;i<=24;i++){
  assert.equal(await page.evaluate(()=>SINGLE_STEP.weaponCharge),7,'梯子及连续换层保留蓄力余量');
  assert.equal(await finish(),i);
  assert.ok(await page.evaluate(()=>rtRunAdvance()||rtRunAdvance()));
 }
 assert.equal(await page.evaluate(()=>gameOver),true);
 await page.evaluate(()=>resetGameToFloor1());
 assert.equal(await page.evaluate(()=>SINGLE_STEP.weaponCharge),0,'新局清空蓄力');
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
   if(file==='custom-arena'){
    await v5Test(page);
    await feedbackTest(page);
    await bulletOrderTest(page);
   }
   await page.close();
  }
  assert.deepEqual(errors,[]);
  console.log('PASS: 单步反制原界面、自由布置、招架、弹道、闪避、冲锋、模式回切与24房清场推进');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

async function bulletOrderTest(page){
 await page.evaluate(()=>{
  const check=(v,s)=>{if(!v)throw Error(s);};
  function scene(ownerFirst=false){
   arena.start={col:5,row:3};
   arena.placements=new Map([
    ['owner',{kind:'monster',id:'step_v5_fixed',col:0,row:0}],
    ['mover',{kind:'monster',id:'step_v5_small',col:2,row:1}],
   ]);
   arenaLoad(false);
   const owner=monsters.find(m=>m.col===0),mover=monsters.find(m=>m.col===2);
   monsters=ownerFirst?[owner,mover]:[mover,owner];
   SINGLE_STEP.plans.set(owner.id,{type:'recover',cells:[]});
   SINGLE_STEP.plans.set(mover.id,{type:'chase',cells:[],path:[{col:2,row:2}]});
   COUNTER_STEP.bullets.push({id:owner.id,col:0,row:1,dir:{dx:1,dy:0},v5:true});
   return {owner,mover};
  }
  let {owner,mover}=scene();
  singleStepAct('shoot','down');
  check(mover.hp===1&&mover.row===2,'先行动的怪物能离开旧飞弹路径 '+JSON.stringify({hp:mover.hp,row:mover.row,col:mover.col,all:monsters.map(m=>[m.id,m.cfgId,m.hp,m.col,m.row]),bullets:COUNTER_STEP.bullets}));
  check(COUNTER_STEP.bullets.length===1&&COUNTER_STEP.bullets[0].col===3,'已有飞弹仅推进一次');
  ({owner,mover}=scene(true));
  singleStepAct('shoot','down');
  check(mover.hp<=0&&mover.row===1&&!COUNTER_STEP.bullets.length,'较晚行动的怪物被飞弹击杀后取消行动');
  ({owner,mover}=scene());
  damageMonster(owner,100);
  SINGLE_STEP.bonus=1;singleStepAct('shoot','down');
  check(COUNTER_STEP.bullets[0].col===0,'子弹时间不推进无人所属的飞弹');
  arenaEffects.shootCredit=1;singleStepAct('shoot','down');
  check(COUNTER_STEP.bullets[0].col===0,'赠射不推进飞弹');
  singleStepAct('shoot','down');
  check(COUNTER_STEP.bullets[0].col===3&&mover.row===2,'发射者死亡后旧飞弹仍正常推进');
  singleStepAct('shoot','down');
  check(COUNTER_STEP.bullets[0].col===6,'持续飞弹下回合只再推进一次');
  ({owner,mover}=scene());
  SINGLE_STEP.plans.set(owner.id,{type:'shot',counter:'projectile',v5:true,dir:{dx:1,dy:0},
   cells:[{col:1,row:0},{col:2,row:0},{col:3,row:0}],origin:{col:0,row:0},attackColor:'red'});
  singleStepAct('shoot','down');
  check(COUNTER_STEP.bullets.length===2&&COUNTER_STEP.bullets.every(b=>b.col===3),'新发弹与已有飞弹各推进一段，不重复推进');
 });
 console.log('PASS: 已有飞弹与怪物同阶段、移动避弹、误伤取消行动、死亡发射者、额外行动及新旧弹单次推进');
}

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
   playerStats.attack=2;
   const m=monsters[0],fixture={small:4,small_mobile:2,fixed:7,mobile:7,charger:8};
   m.hp=m.maxHp=fixture[kind]??11; // 固定存活时间以隔离招式时序。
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
   check(monsters.length===1&&m.hp===11&&player.col===4,'招架不生成');
   m=scene('big');shoot('up');
   child=monsters.find(o=>o!==m);
   check(child&&Math.abs(child.col-5)+Math.abs(child.row-3)===1&&playerStats.hp===2,'命中后生成相邻格');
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
   m=scene('fighter');move('left');check(m.hp===11&&plan(m).type==='recover','普通近战招架');
   m=scene('fighter');playerStats.attack=3;playerStats.fireRate=9;move('left');
   check(m.hp===11&&playerStats.hp===3,'基础招架无伤害，不吃攻击或射速');
   m=scene('small_mobile',2);check(plan(m).counter==='laser'&&plan(m).cells.length===3&&m.hp===2,'普通移动射手三格激光');
   m=scene('small_mobile',1);check(!plan(m).counter,'三格外不射击');
   for(const roll of [.1,.9]){
    m=scene('mobile',3,3,roll);
    check(plan(m).shape===(roll<.5?'laser':'fan'),'高级射手权重');
    check(plan(m).cells.length===(roll<.5?3:4),'三格激光与1+3');
   }
   m=scene('fixed',0);check(plan(m).counter==='projectile','固定射手不限距离发弹');
   shoot('up');check(COUNTER_STEP.bullets[0]?.col===3,'飞弹每回合三格');
   currentRoomGrid[6][3]=TILE.ROCK;initTileData();
   move('up');check(!COUNTER_STEP.bullets.length,'飞弹碰撞障碍即终止');
   m=scene('fixed',0);currentRoomGrid[2][3]=TILE.ROCK;initTileData();SINGLE_STEP.plans.clear();singleStepPlan();
   check(!plan(m).counter,'射线被阻挡时不发射');
   for(const [kind,col,roll]of [['fixed',2,.1],['small_mobile',2,.1],['mobile',3,.1],['mobile',3,.9]]){
    m=scene(kind,col,3,roll);
    shoot('up');
    check(plan(m).type==='recover',kind+' 出招后进入恢复');
    const hp=playerStats.hp,pos={col:m.col,row:m.row},action=m._stepAction;
    shoot('up');
    check(playerStats.hp===hp&&m.col===pos.col&&m.row===pos.row&&m._stepAction.type==='recover',kind+' 恢复回合不攻击不移动');
    check(plan(m).type==='prepare'&&!singleStepAttackPreview(m),kind+' 完整恢复后仍无预告');
    shoot('up');
    check(m._stepAction.type==='prepare'&&plan(m).counter,kind+' 再推进一步才预告下一招');
   }
   m=scene('mobile',2,3,.9);
   check(plan(m).shape==='laser','扇形两格外只选三格射击');
   m=scene('fixed',4);move('up');
   check(SINGLE_STEP.bonus===2&&playerStats.hp===3,'固定射手首发第一格闪避');
   m=scene('fixed',3);move('up');
   check(!SINGLE_STEP.bonus,'固定射手首发第二格无精准奖励');
   m=scene('fixed',1);
   stepSpawnOriginal('step_v5_fighter',['地面'],null,{col:3,row:3});
   let target=monsters.at(-1);target.hp=target.maxHp=11;
   playerStats.attack=3;
   shoot('up');
   check(target.hp===8&&!COUNTER_STEP.bullets.length,'飞弹命中其他怪物按当前攻击力伤害并停止 '+JSON.stringify([target.hp,COUNTER_STEP.bullets,playerStats.hp]));
   m=scene('fixed',1);shoot('up');
   player.row=2;
   stepSpawnOriginal('step_v5_fighter',['地面'],null,{col:5,row:3});
   target=monsters.at(-1);target.hp=target.maxHp=11;
   shoot('up');
   check(target.hp===9&&!COUNTER_STEP.bullets.length,'在途飞弹也能误伤');
   m=scene('fighter',1);
   playerStats.fireRate=9;shoot('left');
   check(m.hp===9&&SINGLE_STEP.shots.filter(s=>s.player).length===1,'射速不增加普通射击发数');
   check(!ITEMS_DB.single_step_fire_rate,'反制版暂停射速升级');
   check(document.getElementById('step-fire-rate').parentElement.style.display!=='none','反制版恢复百分比射速');
   playerInventory.push('trial_weapon_heavyCharge');SINGLE_STEP.weaponCharge=4;
   shoot('up');check(SINGLE_STEP.weaponCharge===6,'蓄力速度固定，不受射速属性影响');
   arenaLoad(false,'floor');
   check(SINGLE_STEP.weaponCharge===6,'自定义场换层继承满蓄力');
   arenaLoad(false);
   check(!SINGLE_STEP.weaponCharge,'自定义重试清空蓄力');
   m=scene('charger',3);move('up');
   check(m.col===5&&plan(m).charging,'V5冲锋每回合两格');
   shoot('down');check(plan(m).remaining===2&&m.hp===6,'侧击仍眩晕两回合');
   shoot('down');shoot('down');check(m.hp===2,'Lv.1 侧击加两轮追射后剩两血');
   for(const level of [2,3]){
    m=scene('charger',3);counterSetLevel(m,level);
    move('up');shoot('down');shoot('down');shoot('down');
    check(m.hp===COUNTER_V5_CONFIG.healthByLevel.charger[level-1]-6&&plan(m).type!=='counter-stun','强化冲锋者恢复后存活 Lv.'+level);
   }
   m=scene('charger',3);shoot('up');
   check(m.col===5&&playerStats.hp===2&&plan(m).charging&&(player.col!==5||player.row!==3),'挤开玩家后继续冲锋');
   m=scene('charger',0);check(plan(m).counter==='rush','远距离同排也起冲');
   move('up');check(m.col===2,'远距冲锋速度');
   m=scene('big');move('up');
   COUNTER_STEP.bullets.push({col:1,row:1,dir:{dx:1,dy:0},id:-1,v5:true});
   arenaLoad(false);check(!COUNTER_STEP.bullets.length,'重试清理飞弹');
  }finally{monsterActionRandom=original;}
 });
 console.log('PASS: V5副本隔离、加权招式、生成与反击、三格飞弹碰撞、两格冲锋及眩晕');
}

async function feedbackTest(page){
 await page.evaluate(()=>{
  const check=(ok,msg)=>{if(!ok)throw Error(msg);};
  function scene(kind,col,row=3){
   arena.start={col:5,row:3};
   arena.placements=new Map([['m',{kind:'monster',id:'step_v5_'+kind,col,row}]]);
   arenaLoad(false);
   return monsters[0];
  }
  // 在真实画布上单独采样地面层，避免角色和弹体遮挡测试像素。
  const clock=performance.now;
  const frame=at=>{
   performance.now=()=>at;
   ctx.clearRect(0,0,GAME_W,GAME_H);
   drawDangerOverlay();
   counterDrawCues(at);
   return canvas.toDataURL();
  };
  const pixel=(col,row=3)=>{
   const q=gridToPixel(col,row),t=ctx.getTransform();
   return ctx.getImageData(q.x*t.a,q.y*t.d,1,1).data;
  };
  try{
   scene('fighter',3);
   check(frame(0)!==frame(150),'招架箭头应沿攻击方向流动');
   singleStepAct('move','left');
   check(!stepVisualEvents.some(e=>e.type==='counter-cell'),'被招架的攻击不能闪出命中反馈');
   scene('small_mobile',4);
   check(frame(0)!==frame(255)&&frame(0)===frame(850),'激光第一格循环缩放白框');
   scene('fixed',1);
   check(frame(0)!==frame(255),'飞弹首发第一格白框');
   singleStepAct('shoot','up');
   const shot=SINGLE_STEP.shots.find(s=>!s.player);
   for(let i=1;i<=3;i++){
    frame(shot.start+shot.travel*i/3);
    const lit=[2,3,4].filter(col=>pixel(col)[0]>230&&pixel(col)[3]>220);
    check(lit.length===1&&lit[0]===i+1,'飞弹中心与高亮不同步 '+i+' '+lit);
    if(i===1)check(pixel(4)[3]>0&&!pixel(5)[3],'保留未经过的预览，隐藏下一段弹道');
    if(i===3)check(pixel(2)[3]<10,'已经过的第一格应消失');
   }
   const ready=shot.start+shot.travel+300;
   check(frame(ready)!==frame(ready+250),'停弹后出现下一步闪避框');
   singleStepAct('shoot','up');
   const hit=SINGLE_STEP.shots.findLast(s=>!s.player);
   frame(hit.start+hit.travel);
   check(pixel(5)[3]>220&&!pixel(6)[3]&&!pixel(7)[3],'命中后方不得继续闪格');
   const m=scene('charger',3);
   check(!counterCanInterrupt(m),'蓄力无侧击标记');
   singleStepAct('move','up');
   check(counterCanInterrupt(m),'侧面可命中');
   SINGLE_STEP.bonus=2;
   check(counterCanInterrupt(m),'时停中也能侧击');
   player.col=4;
   check(!counterCanInterrupt(m),'斜向无标记');
   player.col=5;player.row=0;playerStats.range=2;
   check(!counterCanInterrupt(m),'超出射程');
   playerStats.range=4;
   currentRoomGrid[5][1]=TILE.ROCK;initTileData();
   check(!counterCanInterrupt(m),'岩石阻挡');
   playerInventory.push('trial_weapon_ghost');
   check(counterCanInterrupt(m)&&currentRoomGrid[5][1]===TILE.ROCK,'灵体弹预览穿墙且不破坏地形');
   playerInventory.push('trial_weapon_heavyCharge');
   check(!counterCanInterrupt(m)&&!SINGLE_STEP.weaponCharge,'蓄力未满且预览不增加蓄力');
   SINGLE_STEP.weaponCharge=STEP_CHARGE_REQUIRED;
   check(counterCanInterrupt(m),'蓄力满后可侧击');
   const next=scene('charger',3);
   singleStepAct('move','up');
   stepSpawnOriginal('step_v5_fighter',['地面'],null,{col:5,row:1});
   player.row=0;
   check(!counterCanInterrupt(next),'怪物遮挡');
   playerInventory.push('single_step_pierce');
   check(counterCanInterrupt(next),'穿透弹可命中后排');
   singleStepAct('shoot','down');
   check(SINGLE_STEP.plans.get(next.id)?.type==='counter-stun'&&!counterCanInterrupt(next),'实际打断后标记消失');
  }finally{performance.now=clock;}
 });
 console.log('PASS: 白框循环、流动箭头、飞弹逐格高亮与截断、武器侧击提示');
}
