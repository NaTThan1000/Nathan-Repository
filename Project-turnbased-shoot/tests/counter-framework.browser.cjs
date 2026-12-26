const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('../tools/runtime-deps.cjs').runtimeDependency('playwright');

(async()=>{
 const browser=await chromium.launch({headless:true,channel:'chrome'});
 try{
  for(const arenaMode of [false,true]){
   const page=await browser.newPage({viewport:{width:1280,height:940}});
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.goto(pathToFileURL(path.resolve(__dirname,'../'+(arenaMode?'custom-arena':'turnbased-shoot-demo-pack')+'.html')).href);
   if(arenaMode){
    await page.waitForSelector('#arena-start:enabled');
    await page.selectOption('#arena-rules','counter');await page.click('#arena-start');
   }else{
    await page.waitForFunction(()=>rtRunState()&&MONSTER_DB.step_v5_fighter);
    await page.click('#btn-start-game');
   }
   await page.evaluate(()=>{
    const check=(v,s)=>{if(!v)throw Error(s);};
    function scene(kind='fighter',col=3,row=3){
     monsters.length=0;COUNTER_STEP.bullets.length=0;itemsOnGround.length=0;
     playerInventory=[];arenaResetEffects();recalcAllStats();
     for(let c=0;c<COLS;c++)for(let r=0;r<ROWS;r++)currentRoomGrid[c][r]=TILE.FLOOR;
     initTileData();
     const q=gridToPixel(5,3);Object.assign(player,{col:5,row:3,px:q.x,py:q.y,targetPx:null,targetPy:null,invincibleSteps:0});
     playerStats.hp=100;
     const cfgId='step_v5_'+kind;
     stepSpawnOriginal(cfgId,MONSTER_DB[cfgId].movementTags,null,{col,row});
     singleStepReset();
     return monsters[0];
    }
    const equip=(...ids)=>ids.forEach(id=>applyItem(id.startsWith('single_')||id.startsWith('counter_')?id:'trial_weapon_'+id));
    const fire=()=>fireSingleStepWeapon({col:5,row:3},{dx:-1,dy:0},counterPrepareShot());
    check(COUNTER_STEP.enabled&&playerStats.attack===1,'默认反制版初始攻击为1');
    check(COUNTER_V5_CONFIG.progression.rewardPool.every(id=>ITEMS_DB[id]),'成长池所有道具存在');
    check(!ITEMS_DB.trial_weapon_hurtPill&&!ITEMS_DB.trial_weapon_short,'复杂计数道具退出本轮目录');
    for(const [kind,hps] of Object.entries(COUNTER_V5_CONFIG.healthByLevel)){
     const m=scene(kind);
     check(m.hp===hps[0],kind+'自定义默认生命');
     for(let i=1;i<=3;i++){counterSetLevel(m,i);check(m.hp===hps[i-1]&&Number.isInteger(m.hp),kind+'等级生命');}
    }
    scene();equip('single_step_attack','single_step_attack');
    check(playerStats.attack===3&&canPickupItem('single_step_attack'),'攻击力强化可重复叠加');
    for(const atk of [1,2,4,6]){
     for(const [item,mult] of [[null,1],['dual',2],['triple',3],['blast',2],['shotgun',1],['decay',2],['gain',1]]){
      const m=scene();m.hp=m.maxHp=1000;
      for(let n=1;n<atk;n++)equip('single_step_attack');
      if(item)equip(item);
      fire();
      const want=item==='gain'?Math.ceil(atk/2):atk*mult;
      check(m.hp===1000-want,item+'@'+atk+' 伤害应为'+want+' 实际'+(1000-m.hp));
     }
     let m=scene('fighter',4);m.hp=m.maxHp=1000;
     for(let n=1;n<atk;n++)equip('single_step_attack');
     equip('shotgun');fire();check(m.hp===1000-atk*2,'贴身霰弹随攻击成长');
     m=scene();m.hp=m.maxHp=1000;
     for(let n=1;n<atk;n++)equip('single_step_attack');
     equip('poison');fire();check(m.weaponPoison.damage===atk,'毒伤锁定整数攻击力');
     for(const effect of ['arc','splash']){
      m=scene();m.hp=m.maxHp=1000;
      stepSpawnOriginal('step_v5_fighter',['地面'],null,{col:3,row:2});
      const collateral=monsters.at(-1);collateral.hp=collateral.maxHp=1000;
      for(let n=1;n<atk;n++)equip('single_step_attack');
      equip(effect);fire();
      check(collateral.hp===1000-atk,effect+'附加目标继承攻击力 '+atk);
     }
    }
    const m=scene();counterSetLevel(m,2);updateTextOverlay();
    const label=document.querySelector('.counter-health-label');
    check(label?.querySelector('.counter-health-value')?.textContent==='♥ 3','生命徽标显示当前数字');
    check(!label.textContent.includes(m.name)&&label.title===m.name,'名称移至辅助说明');
    let bars=0;const rect=ctx.fillRect;ctx.fillRect=()=>bars++;
    try{drawStepMonsterHealth(m,performance.now());}finally{ctx.fillRect=rect;}
    check(!bars,'反制普通怪不绘制第二条比例血条');
    for(const [id,hp] of Object.entries(COUNTER_V5_CONFIG.bossHp)){
     const boss=scene(id,8,3);
     check(boss.hp===hp,'Boss测试生命 '+id);
     const key=staticWorldMonsterKey(boss);
     check(key&&scrapImages[key]?.naturalWidth>0,'Boss贴图已加载 '+id);
     const calls=[],draw=scrapDraw;
     scrapDraw=function(k,...args){calls.push(k);return draw(k,...args);};
     try{drawMonsters();}finally{scrapDraw=draw;}
     check(calls.includes(key),'Boss实际渲染使用贴图 '+id);
     drawStepBossHealth(performance.now());
     check(document.querySelector('#boss-health').textContent.includes(String(hp)),'Boss血量数字');
    }
    scene();
    if(!RT_IS_ARENA){
     const state=rtRunState(),old=RT_RUN.statRooms;
     for(let room=1;room<=15;room++){
      RT_RUN.statRooms=room;delete state.statReward;
      const reward=rtRunStatDrop();
      check(reward===null,'普通战奖励入口不再产生道具');
     }
     RT_RUN.statRooms=old;
    }
    playerInventory=[];toSetMode('interrupt');recalcAllStats();
    check(playerStats.attack===2&&ITEMS_DB.trial_weapon_short,'旧玩法恢复原基准与目录');
    toSetMode('counter');recalcAllStats();check(playerStats.attack===1,'切回反制版基准正确');
   });
   assert.deepEqual(errors,[]);
   console.log('PASS '+(arenaMode?'自定义场':'主包')+' 整数数值、成长、多发/爆炸/霰弹/毒伤、生命徽标、三种Boss实绘及玩法切换');
   await page.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
