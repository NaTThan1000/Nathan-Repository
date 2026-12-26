const assert=require('node:assert/strict'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('../tools/runtime-deps.cjs').runtimeDependency('playwright');
(async()=>{const browser=await chromium.launch({headless:true,channel:'chrome'});try{
 const page=await browser.newPage({viewport:{width:1280,height:1000}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(pathToFileURL(path.resolve(__dirname,'../turnbased-shoot-demo-pack.html')).href+'?rules=realtime');await page.waitForFunction(()=>currentFloor&&ITEMS_DB.single_step_fire_rate);
 const result=await page.evaluate(()=>{
  const check=(v,s)=>{if(!v)throw Error(s);};startGameFromMenu();const results=[];
  for(const floor of Object.values(allFloors)){
   enterFloor(floor.floorNum);
   for(const room of floor.rooms.filter(r=>r.type==='normal')){
    const original=JSON.stringify(room.fixedMonsters),expected=RT_ENCOUNTERS.rooms[room.id];check(expected,'缺少普通房阵容 '+room.id);
    for(const direction of Object.keys(room.doors).filter(d=>room.doors[d])){
     currentRoomId=room.id;currentRoomGrid=room.grid;const cell=DOOR_POS[direction],q=gridToPixel(cell.col,cell.row);Object.assign(player,{...cell,px:q.x,py:q.y,targetPx:null,targetPy:null});initTileData();
     spawnRoomMonsters();
     check(monsters.length===expected.length,'出生数量 '+room.id+' / '+direction);
     check(monsters.map(m=>m.cfgId).sort().join()===expected.map(([id])=>'step_'+id).sort().join(),'出生种类 '+room.id);
     check(monsters.every(m=>m.hp===RT_ENCOUNTERS.hp[m.cfgId.replace('step_','')]),'出生血量 '+room.id);
     check(monsters.every(m=>Math.abs(m.col-player.col)+Math.abs(m.row-player.row)>4),'入口安全距离 '+room.id);
     check(new Set(monsters.map(m=>m.col+','+m.row)).size===monsters.length,'出生不重叠 '+room.id);
     check(new Set(monsters.map(m=>m.cfgId)).size<=2&&monsters.length<=3,'人数和种类限制 '+room.id);
     const reward=room._rtEncounterReward;
     for(const [key,value]of Object.entries(reward.baseline))check((reward.actual[key]||0)+(reward.deficit[key]||0)+1e-9>=value,'奖励期望补齐 '+room.id+' / '+key);
    }
    check(JSON.stringify(room.fixedMonsters)===original,'未改写旧版房间阵容 '+room.id);
    results.push({room:room.id,roster:expected.map(([id])=>id),reward:room._rtEncounterReward.deficit});
   }
  }
  enterFloor(3);const slimeRoom=currentFloor.rooms.find(r=>r.id==='f3_r10');currentRoomId=slimeRoom.id;currentRoomGrid=slimeRoom.grid;Object.assign(player,{col:12,row:3});initTileData();spawnRoomMonsters();
  check(monsters.length===1&&monsters[0].cfgId==='step_big','第三层首次大史莱姆单独出现');
  damageMonster(monsters[0],999);check(monsters.length===2&&monsters.every(m=>m.cfgId==='step_small'&&m.hp===6),'分裂后仅两只6血小史莱姆');
  enterFloor(2);monsters=[];const bossId=Object.keys(MONSTER_DB).find(id=>MONSTER_DB[id].aiType==='boss_duke');
  stepSpawnOriginal(bossId,['飞行'],null,{col:9,row:2});const boss=monsters[0];check(boss,'Boss生成');
  for(let i=0;i<10;i++)stepBossSummon(boss);check(stepBossSummonCount()===2,'Boss实际召唤不超过2只');
  enterFloor(1);const room=currentFloor.rooms.find(r=>r.id==='f1_r3');currentRoomId=room.id;currentRoomGrid=room.grid;Object.assign(player,{col:12,row:3});initTileData();spawnRoomMonsters();
  const reward=room._rtEncounterReward;reward.drops=[{type:'resource',id:'coin_gold'},{type:'item',quality:'common',cfgId:'single_step_fire_rate'}];
  const clear=room.roomClearDrop;room.roomClearDrop={};resourcesOnGround=[];itemsOnGround=[];
  for(const m of monsters)m._killLoot=[];
  damageMonster(monsters[0],999);check(reward.paid,'真实清房发放补偿');
  check(resourcesOnGround.filter(r=>r.cfgId==='coin_gold').length===1&&itemsOnGround.filter(i=>i.cfgId==='single_step_fire_rate').length===1,'补偿资源与道具均实际落地');
  rollRoomClearDrop();check(resourcesOnGround.length===1&&itemsOnGround.length===1,'重复结算不重复发补偿');room.roomClearDrop=clear;
  rtSetMode(false);check(MONSTER_DB.step_fixed.hp===7&&MONSTER_DB.step_fighter.hp===11&&STEP_BOSSES.fly.summonLimit===6,'旧版血量和召唤上限恢复');
  enterFloor(2);const legacy=currentFloor.rooms.find(r=>r.id==='f2_r0');currentRoomId=legacy.id;currentRoomGrid=legacy.grid;Object.assign(player,{col:6,row:6});initTileData();spawnRoomMonsters();check(monsters.length===5&&new Set(monsters.map(m=>m.cfgId)).size===5,'旧版固定混编房未改');
  resetGameToFloor1();check(Object.values(allFloors).every(f=>f.rooms.every(r=>!r._rtEncounterReward)),'新局不沿用已领取的奖励状态');return results;
 });
 assert.equal(result.length,17);assert.deepEqual(errors,[]);console.log('PASS: 17个普通房各入口阵容/血量/安全距离、分裂、2只召唤上限、奖励预算/落地/防重复与旧版隔离');
 }finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
