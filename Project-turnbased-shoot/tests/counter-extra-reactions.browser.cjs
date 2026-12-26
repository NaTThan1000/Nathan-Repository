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
    for(const source of ['speed','item','time']){
     let m=scene('fighter',3,3);offer(source);
     check(singleStepAttackPreview(m)?.counter==='parry',source+' 冻结期间招架预告可见');
     act('left');
     check(arenaEffects.turn===0&&player.col===4&&m.col===2&&SINGLE_STEP.plans.get(m.id).type==='recover',source+' 免费招架取消攻击且不推进敌方');
     check(source==='time'?SINGLE_STEP.bonus===2:source==='item'?arenaEffects.moveCredit===0:counterSpeed.move===1,source+' 招架消耗一次免费行动');
     m=scene();offer(source);act('left');
     check(arenaEffects.turn===0&&SINGLE_STEP.bonus===(source==='time'?4:2)&&SINGLE_STEP.counterDodgeTriggered,source+' 额外移动触发精准闪避');
     check(stepTimeFx.active&&stepTimeFx.enter.durationMs===240,source+' 重播白色入场');
     check(SINGLE_STEP.plans.get(m.id)._counterDodgeClaimed,source+' 攻击标记已奖励');
     act('right');act('left');check(!SINGLE_STEP.counterDodgeTriggered,source+' 同一道攻击往返不重复奖励');
     m=scene('fixed',5,4);offer(source);act('left');
     check(SINGLE_STEP.bonus===(source==='time'?4:2)&&!COUNTER_STEP.bullets.length,source+' 首发飞弹预告可触发，但敌人不发弹');
     scene('fixed',0,0);offer(source);
     COUNTER_STEP.bullets.push({id:monsters[0].id,v5:true,col:5,row:4,dir:{dx:0,dy:-1}});
     act('left');check(SINGLE_STEP.counterDodgeTriggered&&COUNTER_STEP.bullets[0].row===4,source+' 在途飞弹可闪避，弹体不推进');
     act('right');act('left');check(!SINGLE_STEP.counterDodgeTriggered,source+' 同颗飞弹往返不刷奖励');
    }
    // 白色时间里避开不同攻击可以续接，旧攻击不能重复续接。
    scene();SINGLE_STEP.bonus=3;act('left');
    const old=monsters[0];
    stepSpawnOriginal('step_v5_small_mobile',['地面'],null,{col:4,row:4});singleStepPlan();
    act('left');check(SINGLE_STEP.counterDodgeTriggered&&SINGLE_STEP.bonus===5,'不同攻击可继续衔接子弹时间');
    check(SINGLE_STEP.plans.get(old.id)._counterDodgeClaimed,'旧攻击仍保持已奖励');
    // 免费强化招架的击杀不能被当作普通行动返还免费步。
    const victim=scene('fighter',3,3);victim.hp=1;
    stepSpawnOriginal('step_v5_fixed',['地面'],null,{col:0,row:0});singleStepPlan();
    applyItem('trial_weapon_parryPower');applyItem('trial_weapon_killMove');offer('speed');act('left');
    check(victim.hp===0&&!arenaEffects.moveCredit&&arenaEffects.turn===0,'免费招架击杀不续返赠步');
    // 地刺预警也遵循同一规则。
    scene('fixed',0,0);currentRoomGrid[5][3]=TILE.SPIKE;SINGLE_STEP.spikeTurn=4;offer('item');act('left');
    check(SINGLE_STEP.bonus===2&&arenaEffects.turn===0,'额外移动可闪避地刺预警');
    act('right');act('left');check(!SINGLE_STEP.counterDodgeTriggered,'同一地刺预警不重复续时');
    scene('fixed',0,0);applyItem('trial_weapon_deflect');offer('item');
    COUNTER_STEP.bullets.push({id:monsters[0].id,v5:true,col:5,row:4,dir:{dx:0,dy:-1}});
    act('left');check(COUNTER_STEP.bullets[0]._counterPendingDeflection&&COUNTER_STEP.bullets[0].row===4,'额外闪避记录偏转但不推进飞弹');
    SINGLE_STEP.bonus=0;singleStepAct('shoot','up');
    check(COUNTER_STEP.bullets[0].dir.dx===1&&COUNTER_STEP.bullets[0].row===3&&COUNTER_STEP.bullets[0]._counterDodgeClaimed,'下一正常行动偏转生效且保留防重复标记');
    const shooter=scene('fixed',5,4);applyItem('trial_weapon_deflect');offer('item');act('left');
    check(SINGLE_STEP.plans.get(shooter.id)._counterPendingDeflection&&!COUNTER_STEP.bullets.length,'首发预告闪避记录偏转');
    SINGLE_STEP.bonus=0;singleStepAct('shoot','up');
    check(COUNTER_STEP.bullets[0].dir.dx===1&&COUNTER_STEP.bullets[0]._counterDodgeClaimed,'新发射飞弹继承偏转及防重复标记');
    scene('fixed',0,0);offer('item');
    COUNTER_STEP.bullets.push({id:monsters[0].id,v5:true,col:5,row:4,dir:{dx:0,dy:-1}});
    act('down');check(!SINGLE_STEP.bonus,'走到飞弹本体上不算成功闪避');
   });
   assert.deepEqual(errors,[]);await page.close();console.log('PASS '+file+' 三种免费步招架与精准闪避、不同威胁续接、同一威胁防重复、免费招架消耗及地刺');
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
