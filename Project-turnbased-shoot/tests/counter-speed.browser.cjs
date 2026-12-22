const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('../tools/runtime-deps.cjs').runtimeDependency('playwright');
(async()=>{
 const browser=await chromium.launch({headless:true,channel:'chrome'});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:980}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(pathToFileURL(path.resolve(__dirname,'../custom-arena.html')).href);
  await page.waitForSelector('#arena-start:enabled');
  await page.selectOption('#arena-rules','counter');await page.click('#arena-start');
  await page.evaluate(()=>{
   const check=(v,s)=>{if(!v)throw Error(s);};
   const equip=n=>applyItem(n.startsWith('counter_')?n:'trial_weapon_'+n);
   function scene(){
    arena.start={col:5,row:3};
    arena.placements=new Map([['m',{kind:'monster',id:'step_v5_fixed',col:0,row:0}]]);
    arenaLoad(false);monsters[0].hp=monsters[0].maxHp=1000;
    return monsters[0];
   }
   const act=(type,dir)=>check(singleStepAct(type,dir),'有效行动被拒绝');
   const clock=Math.random;
   try{
    scene();
    for(const [rate,roll,count] of [[125,.1,2],[125,.3,1],[150,.49,2],[175,.8,1],[200,.99,2],[225,.1,3],[300,.99,3]]){
     Math.random=()=>roll;
     check(counterSpeedRoll(rate)===count,'预抽次数 '+rate);
    }
    for(let upgrades=0;upgrades<=7;upgrades++){
     scene();equip('heavyCharge');
     for(let i=0;i<upgrades;i++)equip('counter_shoot_speed');
     const rate=25+25*upgrades,charge=Math.max(0,4-upgrades);
     check(counterRate('shoot')===rate,'武器加减法');
     for(let i=1;i<charge;i++){act('shoot','up');check(!SINGLE_STEP.shots.some(s=>s.player),'提前发射 '+rate);}
     act('shoot','up');
     check(SINGLE_STEP.shots.filter(s=>s.player).length===1&&!SINGLE_STEP.weaponCharge,'发射档位 '+rate);
    }
    scene();Math.random=()=>.1;
    equip('counter_shoot_speed');equip('counter_move_speed');counterSpeedSync();
    check(counterSpeed.shoot===2&&counterSpeed.move===2,'提前锁定独立次数');
    const moveOffer=counterSpeed.move;
    act('shoot','up');
    check(arenaEffects.shootCredit===1&&counterSpeed.move===moveOffer&&arenaEffects.turn===1,'普通行动结算后赠射');
    const nextShot=counterSpeed.shoot;
    act('shoot','down');
    check(!arenaEffects.shootCredit&&arenaEffects.turn===1&&counterSpeed.shoot===nextShot,'赠射不推进世界且不重抽');
    act('move','right');
    check(player.col===6&&arenaEffects.moveCredit===1&&arenaEffects.turn===2,'移动奖励');
    act('move','up');
    check(player.row===2&&!arenaEffects.moveCredit&&arenaEffects.turn===2,'赠步可以转向');
    const before=[counterSpeed.shoot,counterSpeed.move,arenaEffects.turn];
    check(!singleStepAct('invalid'),'无效指令');
    check(JSON.stringify(before)===JSON.stringify([counterSpeed.shoot,counterSpeed.move,arenaEffects.turn]),'无效指令不刷新');
    SINGLE_STEP.bonus=2;
    act('shoot','up');act('move','left');
    check(arenaEffects.turn===2&&!arenaEffects.moveCredit&&!arenaEffects.shootCredit,'时停不重复奖励速度');
    scene();equip('heavyCharge');act('shoot','up');act('shoot','up');
    check(SINGLE_STEP.weaponCharge===4,'完成两次蓄力');
    equip('counter_shoot_speed');counterSpeedSync();act('shoot','up');
    check(SINGLE_STEP.shots.some(s=>s.player),'射速提升后按已完成的蓄力发射');
    scene();equip('heavyCharge');act('shoot','up');arenaLoad(false,'floor');
    check(SINGLE_STEP.weaponCharge===2,'跨层保留蓄力');
    act('move','up');check(SINGLE_STEP.weaponCharge===2,'移动保留蓄力');
    equip('burstCharge');check(SINGLE_STEP.weaponCharge===2,'更换蓄力武器保留已蓄回合');
    arenaLoad(false);check(!SINGLE_STEP.weaponCharge&&counterRate('shoot')===100,'重试恢复');
   }finally{Math.random=clock;}
  });
  await page.waitForTimeout(150);
  assert.deepEqual(errors,[]);
  console.log('PASS: 百分比速度、预抽保留、奖励顺序、赠送行动、蓄力档位和跨层');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
