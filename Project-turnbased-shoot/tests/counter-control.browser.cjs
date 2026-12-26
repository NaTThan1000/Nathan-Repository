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
   check(player.col===4&&m.col===3&&m.hp===2&&arenaEffects.turn===1&&plan(m).type==='recover','推进无伤害、消耗正常回合');
   act('shoot','up');check(plan(m).type==='prepare'&&!singleStepAttackPreview(m),'完整休息结束仍无预告');
   act('shoot','up');check(plan(m).counter==='parry'&&m._stepAction.type==='prepare','下一回合只预告，不出招');
   m=scene(['fighter',3]);currentRoomGrid[2][3]=TILE.ROCK;initTileData();act('move','left');
   check(m.col===3&&player.col===4&&plan(m).type==='recover'&&playerStats.hp===3,'隔格击退受阻仍可推进空格');
   m=scene(['fighter',4]);currentRoomGrid[3][3]=TILE.ROCK;initTileData();act('move','left');
   check(m.col===4&&player.col===5&&playerStats.hp===3&&arenaEffects.turn===1,'贴身受阻取消攻击、不重叠、不附加碰撞伤害');
   m=scene(['fighter',4],['fixed',5,4]);act('move','left');
   check(player.col===4&&SINGLE_STEP.bonus===2&&playerStats.hp===3&&plan(m).type==='recover','招架推进可同时精准闪避');
   m=scene(['fighter',4]);applyItem('counter_move_speed');counterSpeedSync();
   const offer=counterSpeed.move;act('move','left');
   check(counterSpeed.move===offer&&!arenaEffects.moveCredit,'招架专用位移不消耗或续返移速预抽');
   m=scene(['fighter',4],['fighter',6,3]);act('move','left');
   check(playerStats.hp===2&&monsters[1].col===6,'一次输入只招架一个方向，其他攻击正常结算');
   m=scene(['charger',2]);act('shoot','left');
   check(m.col===3&&m.hp===4&&plan(m).charging&&plan(m).cells.length===2&&!plan(m).slow,'迎射少走一格、继续冲锋并恢复两格预告');
   act('move','up');check(m.col===5&&counterCanInterrupt(m),'恢复两格并产生侧击位置');
   act('shoot','down');check(m.hp===3&&plan(m).remaining===2,'侧击立即停止');
   act('shoot','down');act('shoot','down');check(m.hp===1,'初始伤害1，迎射加侧击和两轮追射后剩1血');
   act('shoot','down');check(!hasMonstersAlive(),'追加一枪击杀5血冲锋者');
   m=scene(['charger',2]);m.hp=m.maxHp=100;SINGLE_STEP.bonus=3;
   act('shoot','left');act('shoot','left');act('shoot','left');
   check(m.col===2&&plan(m).slow&&plan(m).cells.length===1,'时停多次迎射只减少一格，实时预告一致');
   act('move','up');check(m.col===3&&plan(m).cells.length===2,'延迟到下一普通回合生效且只生效一次');
   m=scene(['charger',2]);m.hp=m.maxHp=100;applyItem('trial_weapon_triple');
   act('shoot','left');check(m.col===3&&plan(m).cells.length===2,'多发子弹不重复减速');
   m=scene(['charger',2]);act('move','up');
   const charging=plan(m);counterSideHit(m,0,{dx:1,dy:0});
   check(plan(m)===charging&&!plan(m).slow,'背面命中无减速或打断');
  });
  assert.deepEqual(errors,[]);
  console.log('PASS: 推进招架、受阻、独立休息与预告、同时闪避、移速隔离、迎射减速及恢复、多发与背面');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
