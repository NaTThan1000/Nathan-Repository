const assert=require('node:assert/strict'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('../tools/runtime-deps.cjs').runtimeDependency('playwright');
(async()=>{
 const browser=await chromium.launch({headless:true,channel:'chrome'});
 try{
  for(const file of ['turnbased-shoot-demo-pack','custom-arena']){
   const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.goto(pathToFileURL(path.resolve(__dirname,'../'+file+'.html')).href);
   await page.waitForFunction(()=>MONSTER_DB.step_v5_fixed&&scrapImages['time-freeze-board']?.naturalWidth);
   await page.click(file==='custom-arena'?'#arena-start':'#btn-start-game');
   await page.evaluate(()=>{
    const check=(v,m)=>{if(!v)throw Error(m);};
    check(playerStats.hp===3&&playerStats.maxHp===3,'开局3血');
    if(!RT_IS_ARENA){
     toSetMode('interrupt');check(playerStats.maxHp===10,'切换旧版保留十血基准');
     toSetMode('counter');resetGameToFloor1();check(playerStats.hp===3&&playerStats.maxHp===3,'切回反制重开恢复三血');
    }
    for(let i=0;i<20;i++)applyItem('single_step_health');
    check(playerStats.maxHp===12&&playerStats.hp<=12&&heartCapacity()===12,'生命成长硬上限12');
    recalcAllStats();check(playerStats.maxHp===12,'重算属性仍为12');
    playerInventory=[];arenaBaseMaxHp=3;recalcAllStats();playerStats.hp=3;
    monsters=[];bombs=[];itemsOnGround=[];resourcesOnGround=[];arenaResetEffects();
    for(let c=0;c<COLS;c++)for(let r=0;r<ROWS;r++)currentRoomGrid[c][r]=TILE.FLOOR;
    initTileData();
    Object.assign(player,{col:5,row:3,...gridToPixel(5,3),targetPx:null,targetPy:null,invincibleSteps:0});
    stepSpawnOriginal('step_v5_fixed',['地面'],null,{col:0,row:0});
    monsters[0].hp=monsters[0].maxHp=1000;
    const clock=performance.now;let now=1000;performance.now=()=>now;
    const settle=()=>{stepInputUntil=0;player.targetPx=player.targetPy=null;for(const m of monsters){m._visualPath=[];delete m._stepJump;}};
    const state=()=>JSON.stringify([SINGLE_STEP.step,arenaEffects.turn,player.col,player.row,counterSpeed.shoot,counterSpeed.move,playerResources.bombs]);
    try{
     for(const kind of ['shoot','move']){
      singleStepReset();settle();now+=2000;
      for(let i=0;i<4;i++)applyItem('counter_'+kind+'_speed');
      check(singleStepAct(kind,kind==='shoot'?'up':'right'),'触发速度奖励');
      const fx=kind==='shoot'?counterShotFx:counterMoveFx;
      check(fx.active&&counterCueInputLocked(),'首帧绘制前也锁输入');
      render();settle();check(fx.enter.durationMs===240,'入场时长翻倍');
      const start=fx.enter.at,saved=state();now=start+239;
      for(const type of ['move','shoot','bomb'])check(!singleStepInputAction(type,'up'),'入场锁定 '+type);
      check(state()===saved,'被忽略输入不消费次数或推进回合');
      now=start+240;check(!counterCueInputLocked(),'240毫秒时解锁');
      check(singleStepInputAction(kind,kind==='shoot'?'up':'left'),'动画结束后可执行免费行动');
      check(!fx.active,'免费次数用完立即退场');
      const step=SINGLE_STEP.step;now+=2000;render();check(SINGLE_STEP.step===step,'忽略输入不延迟补执行');
     }
     singleStepReset();settle();now+=2000;
     SINGLE_STEP.bonus=2;stepBeginPreciseDodge(player,player);stepSetTimeEffect(true,now);
     check(stepTimeFx.enter.durationMs===240,'白色入场时长翻倍');
     now+=239;check(!singleStepInputAction('shoot','up'),'白色入场锁定');
     now++;check(singleStepInputAction('shoot','up')&&SINGLE_STEP.bonus===1,'白色入场结束恢复操作');
     singleStepReset();check(!counterCueInputLocked(),'重开清理入场锁');
     check(COUNTER_POPUP_MS===1400,'额外行动提示时长翻倍');
    }finally{performance.now=clock;}
   });
   assert.deepEqual(errors,[]);await page.close();console.log('PASS '+file+' 开局3血、12血封顶、三种入场240ms锁输入及解锁、无输入排队');
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
