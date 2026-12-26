const assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
const {chromium}=require('../tools/runtime-deps.cjs').runtimeDependency('playwright');
(async()=>{const browser=await chromium.launch({headless:true,channel:'chrome'});try{
 const errors=[];
 for(const file of ['turnbased-shoot-demo-pack.html','custom-arena.html']){
  const page=await browser.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto(pathToFileURL(path.resolve(__dirname,'..',file)).href+'?rules=onslaught');
  if(file==='custom-arena.html'){await page.waitForFunction(()=>!document.querySelector('#arena-start').disabled);await page.selectOption('#arena-rules','onslaught');await page.click('#arena-start');}
  else{await page.waitForFunction(()=>!document.querySelector('#btn-start-game').disabled);await page.click('#btn-start-game');}
  await page.clock.install({time:new Date(0)});await page.clock.pauseAt(new Date(60000));
  await page.evaluate(()=>{
   const check=(v,m)=>{if(!v)throw Error(m);};
   const floors=RT_IS_ARENA?[null]:Object.values(allFloors).filter(f=>f.rooms[0].type==='boss').map(f=>f.floorNum);
   for(const floor of floors){
    if(RT_IS_ARENA){arenaBossEncounter=null;arena.start={col:2,row:3};arena.placements=new Map([['8,3',{kind:'monster',id:'boss_jumper_i',col:8,row:3}]]);document.querySelector('#onslaught-stream').checked=true;document.querySelector('#onslaught-total').value=20;arenaLoad(false);}
    else{toCloseEvent();enterFloor(floor);check(!TO.room.bossSeen&&TO.room.pending.length===1,'Boss出生前保留队列，不能误判为死亡');}
    playerStats.hp=playerStats.maxHp=10000;RT.world=.6;rtRunTick();const s=TO.room;
    check(s.bossRoom&&s.remaining===null&&!s.ended,'Boss房无倒计时状态');
    stepTestHooks.beforeRealtimeWorld(120);toUpdateHUD();check(s.remaining===null&&!s.ended&&s.elapsed>=120,'超过普通房时间仍继续Boss战');
    check(document.querySelector('#onslaught-timer').hidden&&!document.querySelector('#onslaught-pressure').textContent.includes('返时'),'隐藏Boss房倒计时和时间奖励提示');
    RT.world=.75;rtRunTick();RT.world=1.35;rtRunTick();RT.world=1.5;rtRunTick();RT.world=2.1;rtRunTick();RT.world=2.4;rtRunTick();
    const boss=monsters.find(m=>m.hp>0&&m.aiType?.startsWith('boss_')),adds=monsters.filter(m=>m.hp>0&&!m.aiType?.startsWith('boss_'));
    check(boss&&adds.length>0&&s.queue.length>0,'Boss存活时实际补怪');
    RT.enemySpawns.push({id:'step_mobile',cell:{col:5,row:5},start:RT.world,due:RT.world+1});RT_RUN.deferred.push({kind:'monster',id:'step_small'});
    damageMonster(boss,100000);check(s.bossDefeated&&!s.queue.length&&!s.pending.length&&!RT.enemySpawns.length&&!RT_RUN.deferred.some(d=>d.kind==='monster'),'击杀Boss立即取消队列、出生预告及延迟召唤');
    check(!s.ended&&adds.every(m=>monsters.includes(m)&&m.hp>0),'现有小怪保留，不能直接清场');
    const spawned=s.spawned,count=monsters.length;toQueue(1);check(rtSpawnActor(adds[0],'step_small',{col:5,row:5})===null,'Boss死亡后阻止新召唤实体');
    check(rtRunSpawn({id:'step_small',cell:{col:5,row:5},start:RT.world,due:RT.world})===false,'旧预告即使再次提交也不能生成');
    RT.world+=10;rtRunTick();check(s.spawned===spawned&&monsters.length===count&&!s.pending.length,'Boss死后经过生成周期不再补怪');
    for(const m of [...monsters])damageMonster(m,100000);toCheckClear();check(s.ended&&s.reason==='cleared'&&!monsters.length,'清完残留小怪正常结算');
    check(s.kills===adds.length+1&&s.coinDrops.length>=adds.length+1,'击杀统计与金币保留');
   }
   if(RT_IS_ARENA){document.querySelector('#onslaught-stream').checked=false;arenaLoad(false);const s=TO.room;damageMonster(monsters.find(m=>m.aiType?.startsWith('boss_')),100000);check(s.ended&&s.reason==='cleared','单独Boss击杀直接结算');arenaLoad(false);check(!TO.room.bossDefeated&&TO.room.remaining===null,'Boss重试恢复无倒计时状态');}
   else{toCloseEvent();enterFloor(1);toUpdateHUD();check(!TO.room.bossRoom&&TO.room.remaining===20&&!document.querySelector('#onslaught-timer').hidden,'返回普通场恢复20秒倒计时');TO.room.remaining=.01;rtPlayerTick(.02);check(TO.room.ended&&TO.room.reason==='timeout','普通场超时机制保持');}
  });await page.close();console.log('PASS:',file,'Boss无倒计时、出生保护、死亡停止补怪与召唤、保留小怪、结算奖励及普通房／重试恢复');
 }
 assert.deepEqual(errors,[]);
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
