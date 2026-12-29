const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
const {chromium}=require('../tools/runtime-deps.cjs').runtimeDependency('playwright');
(async()=>{
 const browser=await chromium.launch({headless:true,channel:'chrome'});
 try{
  const page=await browser.newPage();const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(pathToFileURL(path.resolve(__dirname,'../custom-arena.html')).href);
  await page.selectOption('#arena-rules','counter');await page.click('#arena-start');
  await page.evaluate(()=>{
   const check=(v,m)=>{if(!v)throw Error(m);};
   function scene(...units){
    arena.start={col:5,row:3};
    arena.placements=new Map(units.map(([kind,col,row=3])=>[arenaKey(col,row),{kind:'monster',id:'step_v5_'+kind,col,row,level:1}]));
    arenaLoad(false);return monsters[0];
   }
   const act=(type,dir)=>check(singleStepAct(type,dir),'输入失败');
   const plan=m=>SINGLE_STEP.plans.get(m.id);
   let m=scene(['fighter',4]);act('move','left');
   check(player.col===4&&m.col===3&&m.hp===1&&COUNTER_STEP.parryWait===4&&arenaEffects.turn===1&&plan(m).type==='recover','推进反伤、消耗正常回合');
   act('shoot','up');check(plan(m).type==='prepare'&&!singleStepAttackPreview(m),'完整休息结束仍无预告');
   act('shoot','up');check(plan(m).counter==='parry'&&m._stepAction.type==='prepare','下一回合只预告，不出招');
   m=scene(['fighter',3]);currentRoomGrid[2][3]=TILE.ROCK;initTileData();act('move','left');
   check(m.col===3&&player.col===4&&plan(m).type==='recover'&&playerStats.hp===3,'隔格击退受阻仍可推进空格');
   m=scene(['fighter',4]);currentRoomGrid[3][3]=TILE.ROCK;initTileData();act('move','left');
   check(m.col===4&&player.col===5&&playerStats.hp===3&&arenaEffects.turn===1,'贴身受阻取消攻击、不重叠、不附加碰撞伤害');
   m=scene(['fighter',4],['fixed',5,4]);act('move','left');
   check(player.col===4&&SINGLE_STEP.bonus===2&&playerStats.hp===3&&plan(m).type==='recover','招架推进可同时精准闪避');
   for(const threat of [['fixed',5,4],['small_mobile',5,4],['charger',5,0],['duke_fly',5,4]]){
    for(const reverse of [false,true]){
     const units=[['fighter',4],threat];
     scene(...(reverse?units.reverse():units));
     const fighter=monsters.find(o=>o.cfgId==='step_v5_fighter');
     const other=monsters.find(o=>o!==fighter);
     if(threat[0]==='duke_fly')SINGLE_STEP.plans.set(other.id,stepBossSequence(other,'shot'));
     act('move','left');
     check(playerStats.hp===3&&SINGLE_STEP.bonus===2&&COUNTER_STEP.parryWait===4&&plan(fighter).type==='recover',
      threat[0]+' 同时招架和精准闪避，顺序 '+reverse);
    }
   }
   m=scene(['fighter',4],['fixed',0,0]);
   COUNTER_STEP.bullets.push({id:monsters[1].id,v5:true,col:5,row:4,dir:{dx:0,dy:-1}});
   act('move','left');
   check(SINGLE_STEP.bonus===2&&COUNTER_STEP.parryWait===4&&playerStats.hp===3,'招架同时闪避已有飞弹');
   m=scene(['fighter',4],['fixed',5,4]);
   currentRoomGrid[3][3]=TILE.ROCK;initTileData();
   act('move','left');
   check(player.col===5&&COUNTER_STEP.parryWait===4&&!SINGLE_STEP.bonus&&playerStats.hp===2,'招架推进受阻未离开白框，不发闪避奖励');
   for(const kind of ['fighter','elite_fighter','big','small_mobile','mobile','charger']){
    m=scene([kind,2],['small',4]);
    check(!singleStepAttackPreview(m)&&plan(m).type==='chase'&&plan(m).path.length===1,kind+' 同伴挡住时绕路寻找攻击角度');
    let detoured=false;
    for(let i=0;i<12&&!counterV5CanAttack(m,player);i++){
     const next=stepEnemyChase(m);
     check(next&&!(next.col===4&&next.row===3),kind+' 路径不会穿过同伴');
     detoured=detoured||next.row!==3;
     m.col=next.col;m.row=next.row;
    }
    check(detoured&&counterV5CanAttack(m,player),kind+' 绕路后找到无遮挡攻击角度');
   }
   m=scene(['fixed',2],['small',4]);
   check(!singleStepAttackPreview(m)&&!plan(m).path.length,'固定射手同伴阻挡时原地等待');
   m=scene(['fighter',3],['small',4]);
   check(!singleStepAttackPreview(m),'两格近战不能越过同伴发动攻击');
   monsters[1].hp=0;
   SINGLE_STEP.plans.delete(m.id);singleStepPlan();
   check(!!singleStepAttackPreview(m),'中间怪物死亡后可重新选招');
   m=scene(['fighter',4]);applyItem('counter_move_speed');
   const offer=counterSpeed.move;act('move','left');
   check(counterSpeed.move===offer&&!arenaEffects.moveCredit,'招架专用位移不消耗或续返移速预抽');
   m=scene(['fighter',4],['fighter',6,3]);act('move','left');
   check(playerStats.hp===2&&monsters[1].col===6,'一次输入只招架一个方向，其他攻击正常结算');
   m=scene(['charger',2]);act('shoot','left');
   check(m.col===4&&m.hp===4&&plan(m).charging&&plan(m).cells.length===3&&!plan(m).slow,'迎射少走一格、恢复三格预告');
   act('move','up');check(m.col===7&&!SINGLE_STEP.bonus,'迎射后从最近格侧闪不领奖，继续冲锋');
   m=scene(['charger',2]);m.hp=m.maxHp=100;SINGLE_STEP.bonus=3;
   act('shoot','left');act('shoot','left');act('shoot','left');
   check(m.col===2&&plan(m).slow&&plan(m).cells.length===2,'时停多次迎射只减少一格，实时预告一致');
   act('move','up');check(m.col===4&&plan(m).cells.length===3,'延迟到下一普通回合生效且只生效一次');
   m=scene(['charger',2]);m.hp=m.maxHp=100;applyItem('trial_weapon_triple');
   act('shoot','left');check(m.col===4&&plan(m).cells.length===3,'多发子弹不重复减速');
   const charging=plan(m);counterFrontalHit(m,{dx:1,dy:0});
   check(plan(m)===charging&&!plan(m).slow,'背面命中无减速或打断');
  });
  assert.deepEqual(errors,[]);
  console.log('PASS: 推进招架、受阻、独立休息与预告、同时闪避、移速隔离、迎射减速及恢复、多发与背面');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
