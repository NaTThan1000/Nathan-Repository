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
   function hud(){
    const labels=[],boxes=[],drawText=ctx.fillText,drawRect=ctx.fillRect;
    ctx.fillText=function(text,...args){labels.push({text,color:this.fillStyle});return drawText.call(this,text,...args);};
    ctx.fillRect=function(...args){boxes.push(args);return drawRect.apply(this,args);};
    try{counterDrawActions(0);}finally{ctx.fillText=drawText;ctx.fillRect=drawRect;}
    return {labels,boxes};
   }
   const clock=Math.random;
   try{
    scene();
    check(!hud().labels.length&&!hud().boxes.length,'没有额外次数时不绘制提示或底板');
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
    equip('counter_shoot_speed');equip('counter_move_speed');
    check(counterSpeed.shoot===1&&counterSpeed.move===1,'装备不预抽速度');
    act('shoot','up');
    check(arenaEffects.turn===1&&counterSpeed.shoot===2&&counterSpeed.move===1&&counterShotFx.active,'首枪结算后只判定射速');
    act('shoot','up');
    check(counterSpeed.shoot===1&&arenaEffects.turn===1&&!counterShotFx.active,'免费枪结束退出黄场');
    act('shoot','down');
    check(arenaEffects.turn===2&&counterSpeed.shoot===2,'普通枪推进并重抽');
    act('move','right');
    check(player.col===6&&counterSpeed.move===2&&arenaEffects.turn===3&&counterSpeed.shoot===2&&counterShotFx.active&&counterMoveFx.active,'普通移动保留赠射，再触发额外步');
    check(hud().labels.map(x=>x.text).join(',')==='×1,×1','同时显示两种已存次数，不计普通行动');
    const before=[counterSpeed.move,arenaEffects.turn];
    check(!singleStepAct('invalid')&&JSON.stringify(before)===JSON.stringify([counterSpeed.move,arenaEffects.turn]),'无效动作保留蓝场预算');
    act('move','up');
    check(player.row===2&&arenaEffects.turn===3&&counterSpeed.move===1&&!counterMoveFx.active&&!arenaEffects.moveCredit,'免费移动先用，结束立即退出蓝场');
    act('move','down');
    check(arenaEffects.turn===4&&counterSpeed.move===2&&counterMoveFx.active,'普通移动推进敌方并重抽');
    act('shoot','up');
    check(arenaEffects.turn===4&&counterSpeed.move===2&&counterMoveFx.active&&!counterShotFx.active,'优先用掉前面保留的射击，移动机会仍在');
    act('shoot','up');
    check(arenaEffects.turn===5&&counterSpeed.move===2&&counterSpeed.shoot===2,'下一枪正常推进、重抽射击，保留移动');
    SINGLE_STEP.bonus=2;
    act('shoot','up');act('move','left');
    check(arenaEffects.turn===5&&counterSpeed.move===2&&counterSpeed.shoot===2&&!arenaEffects.moveCredit&&!arenaEffects.shootCredit,'子弹时间隔离速度预算');
    scene();Math.random=()=>.1;equip('counter_move_speed');
    for(let i=0;i<3;i++)act('shoot','up');
    check(counterSpeed.move===1&&!counterMoveFx.active&&!hud().labels.length,'一直射击不判定移速');
    Math.random=()=>.9;act('move','right');
    check(counterSpeed.move===1&&!hud().labels.length,'移速未触发时隐藏');
    scene();for(let i=0;i<4;i++)equip('counter_move_speed');
    act('move','right');
    const startTurn=arenaEffects.turn;
    const pending=SINGLE_STEP.plans.get(monsters[0].id);
    check(pending&&counterExtraCount('move')===1,'额外步可用时已有怪物预告');
    for(let i=1;i<=3;i++){
     act('shoot','up');
     check(arenaEffects.turn===startTurn+i&&counterExtraCount('move')===1,'连续射击保留移动 '+i);
    }
    const lastPlan=SINGLE_STEP.plans.get(monsters[0].id);
    act('move','left');
    check(!counterExtraCount('move')&&arenaEffects.turn===startTurn+3&&lastPlan===SINGLE_STEP.plans.get(monsters[0].id),'首次移动消费额外步，预告不刷新');
    act('move','up');check(arenaEffects.turn===startTurn+4,'第二次移动正常推进');
    scene();for(let i=0;i<8;i++)equip('counter_move_speed');
    act('move','right');check(arenaEffects.turn===1&&counterSpeed.move===3&&counterMoveFx.active,'300%移动触发两次免费移动');
    const savedMove=counterSpeed.move;SINGLE_STEP.bonus=1;act('move','up');
    check(counterSpeed.move===savedMove&&arenaEffects.turn===1,'白色时停移动不消耗移速预算');
    act('move','left');check(counterSpeed.move===2&&counterMoveFx.active&&arenaEffects.turn===1,'免费步可换向');
    act('move','right');check(counterSpeed.move===1&&!counterMoveFx.active&&arenaEffects.turn===1,'最后免费步结束立即关闭蓝场');
    act('move','down');check(counterSpeed.move===3&&arenaEffects.turn===2,'普通步推进一次并重抽');
    currentRoomGrid[player.col+1][player.row]=TILE.ROCK;
    check(!singleStepAct('move','right')&&counterSpeed.move===3&&counterMoveFx.active,'撞墙不消耗免费移动');
    singleStepReset();check(counterSpeed.move===1&&!counterMoveFx.active&&!counterMoveFx.popup,'重开不留蓝场');
    scene();Math.random=()=>.1;equip('counter_shoot_speed');
    const roll=counterSpeedRoll;let rolls=0;
    counterSpeedRoll=rate=>{if(rate===125)rolls++;return roll(rate);};
    try{
     singleStepReset();act('move','right');act('move','left');
     check(!hud().labels.length&&!rolls&&!counterShotFx.active,'重置与连续移动不判定射速');
     act('shoot','up');
     check(rolls===1&&counterShotFx.active&&counterSpeed.shoot===2,'普通射击只抽一次');
     check(!singleStepAct('invalid')&&counterShotFx.active&&rolls===1,'无效操作保留射击奖励');
     act('move','right');
     check(counterShotFx.active&&counterSpeed.shoot===2&&rolls===1&&arenaEffects.turn===4,'移动照常推进，留存射击不重抽');
     act('shoot','up');act('shoot','down');act('move','left');
     check(rolls===2&&arenaEffects.turn===6&&counterShotFx.active,'走路后保留新抽到的射击机会');
     act('shoot','up');check(rolls===2&&arenaEffects.turn===6&&!counterShotFx.active,'保留的子弹只用一次');
     Math.random=()=>.9;act('shoot','up');
     check(rolls===3&&!hud().labels.length,'射速未命中隐藏');
    }finally{counterSpeedRoll=roll;}
    scene();for(let i=0;i<8;i++)equip('counter_shoot_speed');
    check(counterSpeed.shoot===1,'300%开场仍为普通射击');
    act('shoot','up');check(counterSpeed.shoot===3&&counterShotFx.active,'300%普通射击后获得三枪');
    act('shoot','up');check(counterSpeed.shoot===2&&counterShotFx.active&&!counterShotFx.popup,'尚有免费枪时维持黄场');
    act('shoot','down');check(arenaEffects.turn===1&&counterSpeed.shoot===1&&!counterShotFx.active,'两次免费枪结束即退出黄场');
    act('shoot','left');check(arenaEffects.turn===2&&counterSpeed.shoot===3,'第三枪推进一次且重新获得三枪');
    const saved=counterSpeed.shoot;SINGLE_STEP.bonus=2;act('shoot','up');act('shoot','up');
    check(arenaEffects.turn===2&&counterSpeed.shoot===saved,'子弹时间不消耗或重抽普通回合射击');
    scene();for(let i=0;i<4;i++)equip('counter_shoot_speed');
    act('shoot','up');act('move','right');act('move','left');
    check(counterExtraCount('shoot')===1&&arenaEffects.turn===3,'连续移动不清除射击机会');
    act('shoot','down');check(!counterExtraCount('shoot')&&arenaEffects.turn===3,'首次开枪使用储备');
    scene();equip('heavyCharge');arenaEffects.shootCredit=1;
    for(let i=0;i<3;i++)act('shoot','up');
    check(arenaEffects.turn===3&&counterExtraCount('shoot')===1,'纯蓄力保留赠射');
    act('shoot','up');
    check(arenaEffects.turn===3&&counterExtraCount('shoot')===0&&SINGLE_STEP.shots.some(s=>s.player),'实际开火才使用赠射');
    scene();arenaEffects.moveCredit=1;arenaEffects.shootCredit=1;
    act('move','left');
    check(!counterExtraCount('move')&&counterExtraCount('shoot')===1&&!arenaEffects.turn,'同时拥有赠步与赠射，移动只扣赠步');
    act('shoot','up');check(!counterExtraCount('shoot')&&!arenaEffects.turn,'再用赠射不推进敌方');
    scene();equip('heavyCharge');act('shoot','up');act('shoot','up');
    check(SINGLE_STEP.weaponCharge===4,'完成两次蓄力');
    check(hud().labels[0]?.text==='蓄1','紧凑显示保留剩余蓄力');
    equip('counter_shoot_speed');act('shoot','up');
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
  console.log('PASS: 普通射击后判定、最后一枪结算、连续移动不抽取、三枪预算、时停隔离、移速与蓄力');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
