const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('../tools/runtime-deps.cjs').runtimeDependency('playwright');

async function verify(page){
 await page.evaluate(()=>{
  const check=(ok,message)=>{if(!ok)throw Error(message);};
  const random=monsterActionRandom;
  function scene(kind='fighter',col=3,row=3,roll=.1){
   monsters.length=0;COUNTER_STEP.bullets.length=0;bombs.length=0;itemsOnGround.length=0;
   playerInventory=[];arenaResetEffects();recalcAllStats();
   for(let c=0;c<COLS;c++)for(let r=0;r<ROWS;r++)currentRoomGrid[c][r]=TILE.FLOOR;
   initTileData();
   const p=gridToPixel(5,3);
   Object.assign(player,{col:5,row:3,px:p.x,py:p.y,targetPx:null,targetPy:null,invincibleSteps:0});
   playerStats.hp=1000;
   stepSpawnOriginal('step_v5_'+kind,MONSTER_DB['step_v5_'+kind].movementTags,null,{col,row});
   const m=monsters[0];m.hp=m.maxHp=1000;
   monsterActionRandom=()=>roll;
   singleStepReset();
   return m;
  }
  const act=()=>check(singleStepAct('shoot','up'),'普通行动应当执行');
  const plan=m=>SINGLE_STEP.plans.get(m.id);
  try{
   for(const [kind,roll]of [['fighter',.1],['elite_fighter',.1],['elite_fighter',.9],
    ['fixed',.1],['small_mobile',.1],['mobile',.1],['mobile',.9],['big',.9]]){
    const m=scene(kind,3,3,roll),attack=plan(m).type;
    act();check(plan(m).type==='recover'&&!singleStepAttackPreview(m),kind+' 出招后进入休息');
    const pos={col:m.col,row:m.row};
    act();check(m._stepAction.type==='recover'&&plan(m).type==='prepare'&&
     !singleStepAttackPreview(m)&&m.col===pos.col&&m.row===pos.row,kind+' 完整休息结束仍不预告、不移动');
    act();check(m._stepAction.type==='prepare'&&singleStepAttackPreview(m),kind+' 独立一步只生成预告');
    act();check(m._stepAction.type===attack&&plan(m).type==='recover',kind+' 再下一步才结算攻击');
   }
   let m=scene();act();
   SINGLE_STEP.bonus=1;act();check(plan(m).type==='recover','子弹时间不消耗休息');
   arenaEffects.shootCredit=1;act();check(plan(m).type==='recover','赠射不消耗休息');
   act();check(plan(m).type==='prepare','恢复普通行动后才消耗休息');
   SINGLE_STEP.bonus=1;act();check(plan(m).type==='prepare','子弹时间不消耗独立准备步');
   act();check(singleStepAttackPreview(m),'准备步在普通行动后才显示预告');

   // Boss 自己的恢复阶段也要与下一招的预告分开。
   for(const [kind,action,turns]of [['boss_jumper_i','move',1],['boss_jumper_i','slam',4],['duke_fly','shot',1]]){
    m=scene(kind,1,1);
    SINGLE_STEP.plans.set(m.id,stepBossSequence(m,action));
    for(let i=0;i<turns;i++)act();
    check(plan(m).stage==='recover',kind+' '+action+' 行动结束进入恢复');
    act();check(plan(m).stage==='prepare'&&!singleStepAttackPreview(m),kind+' 恢复后仍无新预告');
    act();check(plan(m).stage!=='prepare'&&plan(m).stage!=='recover',kind+' 下一步才规划下一招');
   }

   // 实弹破箱并继续飞行；瞄准查询必须保持只读。
   for(const pierce of [false,true]){
    m=scene('fighter',2);
    stepSpawnOriginal('step_v5_fighter',['地面'],null,{col:1,row:3});
    const rear=monsters.at(-1);rear.hp=rear.maxHp=1000;
    applyItem('trial_weapon_ghost');
    if(pierce)applyItem('single_step_pierce');
    for(const c of [4,3,1])currentRoomGrid[c][3]=TILE.POOP;
    currentRoomGrid[2][3]=TILE.ROCK;initTileData();
    const terrain=JSON.stringify(tileData),grid=JSON.stringify(currentRoomGrid),hp=m.hp;
    const options={shells:equippedBulletEffects('shell'),start:0,previewHit:target=>target===m};
    check(weaponShootRay(player,-1,0,0,4,options),'灵体弹预览能穿过箱子和岩石命中首怪');
    check(JSON.stringify(tileData)===terrain&&JSON.stringify(currentRoomGrid)===grid&&m.hp===hp,
     '预览不破箱、不伤怪');
    check(singleStepAct('shoot','left'),'灵体弹实际射击');
    check([4,3].every(c=>currentRoomGrid[c][3]===TILE.FLOOR&&!tileData[c+',3']),
     '灵体弹经过的连续木箱全部打碎');
    check(currentRoomGrid[2][3]===TILE.ROCK&&m.hp===hp-playerStats.attack,'穿过岩石命中同格怪物，岩石保留');
    check(rear.hp===1000-(pierce?playerStats.attack:0),'是否穿怪仍由穿透子弹决定');
    check(currentRoomGrid[1][3]===(pierce?TILE.FLOOR:TILE.POOP),'首怪后方的木箱只在子弹继续穿怪时破坏');
   }
  }finally{monsterActionRandom=random;}
 });
}

(async()=>{
 const browser=await chromium.launch({headless:true,channel:'chrome'});
 try{
  const errors=[];
  for(const arena of [true,false]){
   const page=await browser.newPage();page.on('pageerror',e=>errors.push(e.message));
   const file=arena?'custom-arena':'turnbased-shoot-demo-pack';
   await page.goto(pathToFileURL(path.resolve(__dirname,'../'+file+'.html')).href+'?rules=counter');
   if(arena){
    await page.waitForSelector('#arena-start:enabled');
    await page.selectOption('#arena-rules','counter');await page.click('#arena-start');
   }else{
    await page.waitForFunction(()=>rtRunState()&&MONSTER_DB.step_v5_fighter);
    await page.click('#btn-start-game');
   }
   await verify(page);
   console.log('PASS: '+file+' 普通怪及Boss独立休息/预告、时停与赠射暂停、灵体弹破箱穿岩及只读预览');
   await page.close();
  }
  assert.deepEqual(errors,[]);
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
