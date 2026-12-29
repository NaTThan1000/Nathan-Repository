const assert=require('node:assert/strict'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('../tools/runtime-deps.cjs').runtimeDependency('playwright');
(async()=>{
 const browser=await chromium.launch({headless:true,channel:'chrome'});
 try{
  for(const file of ['turnbased-shoot-demo-pack','custom-arena']){
   const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.goto(pathToFileURL(path.resolve(__dirname,'../'+file+'.html')).href);
   await page.waitForFunction(()=>MONSTER_DB.step_v5_fixed);
   await page.click(file==='custom-arena'?'#arena-start':'#btn-start-game');
   await page.evaluate(()=>{
    const check=(v,m)=>{if(!v)throw Error(m);};
    function scene(kind='small_mobile',col=5,row=4){
     monsters=[];itemsOnGround=[];resourcesOnGround=[];bombs=[];playerInventory=[];
     arenaResetEffects();recalcAllStats();playerStats.hp=3;gameOver=false;
     for(let c=0;c<COLS;c++)for(let r=0;r<ROWS;r++)currentRoomGrid[c][r]=TILE.FLOOR;
     initTileData();Object.assign(player,{col:5,row:3,...gridToPixel(5,3),targetPx:null,targetPy:null,invincibleSteps:0});
     stepSpawnOriginal('step_v5_'+kind,['地面'],null,{col,row});
     const target=monsters[0];target.hp=target.maxHp=100;
     singleStepReset();return target;
    }
    function offer(source){
     if(source==='speed'){
      for(let i=0;i<4;i++)applyItem('counter_move_speed');
      counterSpeed.move=2;counterSpeedCue('move');
     }else if(source==='item')arenaEffects.moveCredit=1;
     else SINGLE_STEP.bonus=3;
    }
    const act=dir=>check(singleStepAct('move',dir),'移动应执行');
    const fire=()=>check(singleStepAct('shoot','up'),'射击应执行');
    for(const source of ['speed','item']){
     let m=scene('fighter',3,3);offer(source);
     check(singleStepAttackPreview(m)?.counter==='parry',source+' 有额外移动时招架预告可见');
     act('left');
     check(arenaEffects.turn===1&&player.col===4&&m.col===3&&m.hp===99&&COUNTER_STEP.parryWait===4&&SINGLE_STEP.plans.get(m.id).type==='recover',source+' 招架消耗一次普通回合');
     check(counterExtraCount('move')===1,source+' 招架保留额外步');
     act('up');check(!counterExtraCount('move')&&arenaEffects.turn===1&&COUNTER_STEP.parryWait===4,source+' 额外步不恢复招架');

     m=scene();offer(source);act('left');
     check(arenaEffects.turn===1&&SINGLE_STEP.bonus===2&&SINGLE_STEP.counterDodgeTriggered,source+' 先推进敌方再进入子弹时间');
     check(counterExtraCount('move')===1&&stepTimeFx.active&&stepTimeFx.enter.durationMs===240,source+' 闪避不花额外步');
     act('up');fire();
     check(!SINGLE_STEP.bonus&&arenaEffects.turn===1&&counterExtraCount('move')===1,source+' 白色行动优先');
     act('left');
     check(arenaEffects.turn===1&&counterExtraCount('move')===0,source+' 白色时间后下一步使用已存次数');
     fire();check(arenaEffects.turn===2,source+' 再行动恢复正常回合');

     scene('fixed',5,4);offer(source);act('left');
     check(SINGLE_STEP.bonus===2&&COUNTER_STEP.bullets[0]?.row===1&&counterExtraCount('move')===1,source+' 首发随敌人前进三格后进入白场');
     scene('fixed',0,0);offer(source);
     COUNTER_STEP.bullets.push({id:monsters[0].id,v5:true,col:5,row:4,dir:{dx:0,dy:-1}});
     act('left');check(SINGLE_STEP.counterDodgeTriggered&&COUNTER_STEP.bullets[0]?.row===1&&counterExtraCount('move')===1,source+' 在途飞弹只推进一段');
     scene('charger',2,3);offer(source);act('up');
     check(SINGLE_STEP.bonus===2&&monsters[0].col===5&&counterExtraCount('move')===1,source+' 冲锋真实推进后进入白场');
    }
    // 从 (5,3) 的白框往左走，(4,3) 处于另一颗飞弹的第二格，自身没有白框。
    function crossing(source='item'){
     const m=scene();offer(source);
     const b={id:-9,v5:true,col:4,row:5,dir:{dx:0,dy:-1}};
     COUNTER_STEP.bullets.push(b);
     const preview=SINGLE_STEP.plans.get(m.id);
     act('left');
     check(player.col===4&&playerStats.hp===3&&!arenaEffects.turn&&!SINGLE_STEP.bonus&&!counterExtraCount('move'),source+' 落入另一道攻击先花额外步');
     check(COUNTER_STEP.bullets[0]===b&&b.row===5&&SINGLE_STEP.plans.get(m.id)===preview,'中间格不推进怪物和飞弹');
    }
    for(const source of ['speed','item']){
     crossing(source);fire();
     check(arenaEffects.turn===1&&playerStats.hp===2&&!SINGLE_STEP.bonus,source+' 停在中间格射击，飞弹命中且不发奖');
     crossing(source);act('left');
     check(arenaEffects.turn===1&&playerStats.hp===3&&SINGLE_STEP.bonus===2&&COUNTER_STEP.bullets[0]?.row===2,source+' 连续移动到安全格，从最初白框判定');
     crossing(source);act('up');
     check(arenaEffects.turn===1&&playerStats.hp===2&&!SINGLE_STEP.bonus,source+' 继续移动仍在弹道，正常命中');
    }
    crossing();currentRoomGrid[3][3]=TILE.ROCK;
    check(!singleStepAct('move','left'),'撞墙拒绝移动');
    currentRoomGrid[3][3]=TILE.FLOOR;act('left');
    check(SINGLE_STEP.bonus===2,'无效输入不打断连续移动');
    crossing();arenaEffects.shootCredit=1;fire();act('left');
    check(!SINGLE_STEP.bonus&&arenaEffects.turn===1&&playerStats.hp===3,'额外射击也结束之前的移动，之后离开非首格不领奖');
    scene();offer('item');act('up');act('left');
    check(SINGLE_STEP.bonus===2&&arenaEffects.turn===1,'第一步仍在同一条激光上，第二步脱离可闪避');
    for(const kind of ['fixed','inFlight']){
     const m=kind==='inFlight'?scene('fixed',0,0):scene(kind,4,3);
     if(kind==='inFlight')COUNTER_STEP.bullets.push({id:m.id,v5:true,col:4,row:3,dir:{dx:1,dy:0}});
     offer('item');act('right');
     check(!arenaEffects.turn&&player.col===6&&!SINGLE_STEP.bonus,kind+' 沿攻击方向额外走到第二格');
     act('up');
     check(arenaEffects.turn===1&&playerStats.hp===3&&SINGLE_STEP.bonus===2,kind+' 从第二格离开仍按首格判定');
    }
    scene();offer('speed');offer('item');act('up');act('up');
    check(!arenaEffects.turn&&!counterExtraCount('move')&&!SINGLE_STEP.bonus,'两次额外步都在危险范围内，敌方始终未动');
    act('left');check(arenaEffects.turn===1&&SINGLE_STEP.bonus===2,'第三步安全离开仍可触发');
    scene();offer('speed');offer('item');act('up');act('left');
    check(arenaEffects.turn===1&&SINGLE_STEP.bonus===2&&counterExtraCount('move')===1,'完成闪避的最后一步保留剩余次数');
    scene('small_mobile',5,5);offer('item');act('up');act('left');
    check(arenaEffects.turn===1&&!SINGLE_STEP.bonus,'从第二格起步，连续走出不能凭空获得白框资格');
    crossing();singleStepReset();
    check(!COUNTER_STEP.dodgeStart,'重试清空未完成的闪避');
    scene();offer('speed');SINGLE_STEP.bonus=1;act('left');
    check(!arenaEffects.turn&&!SINGLE_STEP.bonus&&counterExtraCount('move')===1,'白色行动离开首格不续时也不花额外步');
    const before=scene('fighter',3,3);offer('item');SINGLE_STEP.bonus=1;act('left');
    check(!arenaEffects.turn&&!COUNTER_STEP.parryWait&&before.hp===100&&counterExtraCount('move')===1,'白色行动逆向移动不招架');
    scene('fixed',0,0);currentRoomGrid[5][3]=TILE.SPIKE;SINGLE_STEP.spikeTurn=4;offer('item');act('left');
    check(SINGLE_STEP.bonus===2&&arenaEffects.turn===1&&arenaEffects.moveCredit===1,'地刺闪避也先结算敌方');
    for(const launch of [false,true]){
     scene('fixed',launch?5:0,launch?4:0);applyItem('trial_weapon_deflect');offer('item');
     if(!launch)COUNTER_STEP.bullets.push({id:monsters[0].id,v5:true,col:5,row:4,dir:{dx:0,dy:-1}});
     act('left');
     const bullet=COUNTER_STEP.bullets[0];
     check(bullet?.dir.dx===1&&bullet.col===7&&bullet.row===3&&bullet._counterDodgeClaimed&&arenaEffects.turn===1,'敌方当回合完成偏转');
    }
    scene('fixed',0,0);offer('item');
    COUNTER_STEP.bullets.push({id:monsters[0].id,v5:true,col:5,row:4,dir:{dx:0,dy:-1}});
    COUNTER_STEP.parryWait=2;
    act('down');check(!SINGLE_STEP.bonus&&!arenaEffects.moveCredit&&arenaEffects.turn===0,'走到飞弹本体上不算成功闪避');
   });
   assert.deepEqual(errors,[]);await page.close();console.log('PASS '+file+' 连续走位、交叉攻击、射击中断、首格资格、招架、地刺、冲锋、偏转与白场结束后消费');
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
