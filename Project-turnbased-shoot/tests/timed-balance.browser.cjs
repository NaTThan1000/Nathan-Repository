const assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
const {chromium}=require('../tools/runtime-deps.cjs').runtimeDependency('playwright');
(async()=>{const browser=await chromium.launch({headless:true,channel:'chrome'});try{
 const errors=[],arena=await browser.newPage();arena.on('pageerror',e=>errors.push(e.message));
 await arena.goto(pathToFileURL(path.resolve(__dirname,'../custom-arena.html')).href+'?rules=onslaught');await arena.waitForFunction(()=>!document.querySelector('#arena-start').disabled);await arena.selectOption('#arena-rules','onslaught');await arena.clock.install({time:new Date(0)});await arena.clock.pauseAt(new Date(60000));
 const shots=await arena.evaluate(()=>{
  const check=(v,m)=>{if(!v)throw Error(m);},near=(a,b)=>Math.abs(a-b)<1e-6;
  // 隔离每发伤害和奖励；实际储弹及回弹在timed-ammo专项通过时钟验证。
  const shoot=dir=>{RT.ammo=Math.max(1,RT.ammo);return rtShoot(dir);};
  function scene(id){arenaBossEncounter=null;document.querySelector('#onslaught-stream').checked=false;arena.start={col:2,row:3};arena.placements=new Map([['6,3',{kind:'monster',id,col:6,row:3}]]);arenaLoad(false);playerInventory=[];recalcAllStats();playerStats.hp=playerStats.maxHp=100;return monsters[0];}
  const result=[];
  for(const [id,hp,hits,reward]of [['step_fixed',20,10,.4],['step_mobile',24,12,.4],['step_fighter',30,15,.6],['step_big',40,20,.6],['step_small',2,1,.15],['step_small_mobile',2,1,.4]]){
   const m=scene(id);check(playerStats.attack===2&&m.hp===hp&&m.maxHp===hp,id+'出生生命及开局攻击');const before=TO.room.remaining;let count=0;
   while(m.hp>0&&count<20){check(shoot('right'),'实际射击有效');count++;}
   check(count===hits&&m.hp===0,id+'实际发数 '+count);check(near(TO.room.remaining,before+reward),id+'射击不扣时，击杀返时只结算一次');result.push([id,count]);
   if(id==='step_big')check(monsters.filter(c=>c.cfgId==='step_small').length===2&&monsters.filter(c=>c.cfgId==='step_small').every(c=>c.hp===2),'分裂小史莱姆也使用新生命值');
  }
  const trial=scene('step_fixed');TO.room.remaining=.01;rtPlayerTick(.02);const ended=TO.room,shotsBefore=totalShots,kills=ended.kills;check(ended.ended&&toHUD.hidden,'时间到即隐藏倒计时区域');
  currentRoomGrid[4][3]=TILE.POOP;initTileData();check(shoot('right')&&shoot('up')&&shoot('left'),'倒计时归零后仍可试射');check(totalShots===shotsBefore+3&&ended.remaining===0&&ended.kills===kills&&ended.combo===0&&currentRoomGrid[4][3]===TILE.FLOOR,'免费试射真实命中木箱，不消费时间或重开战斗');
  for(const [id,hp]of [['boss_jumper_i',180],['boss_jumper_ii',260],['boss_jumper_iii',500],['duke_fly',320]]){const m=scene(id);check(m.hp===hp&&m.maxHp===hp,id+'实际生成使用强化生命');}
  const bossHp=MONSTER_DB.boss_jumper_i.hp;
  toSetMode('realtime');check(MONSTER_DB.step_fixed.hp===18&&MONSTER_DB.step_mobile.hp===18&&MONSTER_DB.step_fighter.hp===24&&MONSTER_DB.step_big.hp===20&&MONSTER_DB.step_small.hp===6,'原即时版恢复原生命值');
  check(MONSTER_DB.boss_jumper_i.hp===60&&MONSTER_DB.boss_jumper_ii.hp===80&&MONSTER_DB.boss_jumper_iii.hp===105&&MONSTER_DB.duke_fly.hp===100,'原即时版恢复原Boss生命');
  toSetMode('interrupt');check(MONSTER_DB.step_fixed.hp===7,'旧单步生命值恢复');
  toSetMode('onslaught');check(MONSTER_DB.step_fixed.hp===20&&MONSTER_DB.boss_jumper_i.hp===bossHp,'切回限时版重新应用普通怪和Boss生命');
  const m=scene('step_fixed');m.hp=100;TO.room.elapsed=50;const before=TO.room.remaining;shoot('right');damageMonster(m,100);check(near(TO.room.remaining,before+.2),'压力中点返时减半，射击不扣时');
  check(TO_CONFIG.killSeconds.boss===3&&TO_CONFIG.breakSeconds===4,'Boss击杀返时减少，打断返时不变');
  return result;
 });
 const page=await browser.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto(pathToFileURL(path.resolve(__dirname,'../turnbased-shoot-demo-pack.html')).href+'?rules=onslaught');await page.waitForFunction(()=>currentFloor&&!document.querySelector('#btn-start-game').disabled);await page.click('#btn-start-game');await page.clock.install({time:new Date(0)});await page.clock.pauseAt(new Date(60000));
 await page.evaluate(()=>{
  const check=(v,m)=>{if(!v)throw Error(m);},near=(a,b)=>Math.abs(a-b)<1e-6;enterFloor(1);check(TO.room.pending.length===1,'开场逐只预告');RT.world=.6;rtRunTick();check(monsters.length===1,'第一只实际出现');
  RT.world=.74;rtRunTick();check(TO.room.pending.length===0,'未到0.75秒不补怪');RT.world=.75;rtRunTick();check(TO.room.pending.length===1,'0.75秒时补入1只');RT.world=1.35;rtRunTick();check(monsters.length===2,'原怪未死也继续补入');
  RT.world=1.5;rtRunTick();RT.world=2.1;rtRunTick();check(monsters.length===3&&TO.room.spawnInterval===1.5&&near(TO.room.nextSpawn,2.4),'恰好3只切慢档，保留已完成进度');RT.world=2.39;rtRunTick();check(TO.room.pending.length===0,'慢档未到时间不补怪');RT.world=2.4;rtRunTick();check(TO.room.pending.length===1,'慢档逐只预告');RT.world=3;rtRunTick();check(monsters.length===4,'第4只出现');
  for(const m of monsters.slice(0,2))damageMonster(m,1000);RT.world=3.3;rtRunTick();check(monsters.length===2&&TO.room.spawnInterval===.75&&near(TO.room.nextSpawn,3.6),'降到2只立即按快档换算剩余生成时间');
  check(TO.room.total===48&&TO_CONFIG.stream.aliveLimit===12&&TO_CONFIG.stream.lateAliveLimit===16,'有限总量及上限保留');
  const mixed=toMakeState(['step_fixed','step_fighter','step_fighter'],6);check(mixed.queue.join(',')==='step_fixed,step_fighter,step_fixed,step_fighter,step_fixed,step_fighter','混编列表按怪种轮换，不再同帧成批生成');
  TO.room.remaining=.01;rtPlayerTick(.02);const ended=TO.room;check(ended.ended&&toHUD.hidden,'正式版结算隐藏倒计时');
  for(let i=0;i<15;i++)rtPlayerTick(.1);if(toEventDialog.open){TO.room.eventDone=true;toCloseEvent();}
  const balance=ended.remaining;currentRoomGrid[player.col][Math.max(0,player.row-1)]=TILE.POOP;initTileData();check(rtShoot('up'),'战后事件关闭后可继续免费射击');check(ended.remaining===balance&&!inCombat,'试射不扣时、不启动新战斗');
  rtRunDropCoin(1,player.col,player.row);check(!rtRunAdvance()&&TO.room===ended,'试射产生的金币未收完时不丢弃进入下一层');
 });assert.deepEqual(errors,[]);console.log('PASS: 实射击杀发数、新版生命与分裂继承、旧模式生命恢复、按人数0.75/1.5秒补怪、射击不扣时与击杀返时',JSON.stringify(shots));
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
