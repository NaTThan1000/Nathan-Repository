// 新版单线单局。旧版楼层对象保持原引用，切换规则时完整恢复。
const RT_RUN={legacyFloors:null,linearFloors:null,initializing:false,flights:[],deferred:[],leaving:false,confirmRoom:null,oldCoinLimit:99,oldLocks:new Map()};
function rtRunActive(){return (RT.enabled||COUNTER_STEP.enabled)&&!RT_IS_ARENA&&!RT_RUN.initializing;}
function rtRunRoom(){return currentFloor?.rooms.find(r=>r.id===currentRoomId);}
function rtRunState(){return rtRunRoom()?._rtRun;}
function rtRunRoomCount(){return Object.keys(allFloors).length;}
function rtRunRandom(min,max){return min+Math.floor(Math.random()*(max-min+1));}
TILE.BOUNDARY=6;TILE_WALKABLE[6]=false;TILE_BLOCKS_BULLET[6]=true;
function rtRunGrid(template){return Array.from({length:COLS},(_,c)=>Array.from({length:ROWS},(_,r)=>template.tiles[r][c]==='X'?TILE.BOUNDARY:TILE_CHAR[template.tiles[r][c]]??TILE.FLOOR));}
function rtRunBuild(){
 RT_RUN.statRooms=0;
 const floors={};let index=0;
 for(const [stageIndex,stage]of RT_RUN_CONFIG.stages.entries()){
  let encounter=0;
  const order=COUNTER_STEP.enabled?COUNTER_V5_CONFIG.economy.order:stage.order;
  for(const [within,type]of order.entries()){
   const number=++index;
   if(type==='normal')encounter++;
   const counterWaves=COUNTER_STEP.enabled&&type==='normal'?counterBuildWaves(stageIndex,encounter):null;
   const roster=counterWaves?counterWaves.flat().map(id=>id.slice('step_'.length)):type==='normal'?stage.rosters[encounter-1].slice():[];
   // 模板与遭遇一起选：教学和2×2 Boss使用宽场地，混编才启用掩体和不规则轮廓。
   const choices=type!=='normal'||encounter===1?[RT_RUN_CONFIG.templates[1]]:RT_RUN_CONFIG.templates;
   const template=choices[rtRunRandom(0,choices.length-1)],grid=rtRunGrid(template);
   // 整顿房保持空地，商品与固定价格格不能被战斗模板的木箱遮住。
   if(type==='shop'||type==='treasure')for(const column of grid)for(let r=0;r<column.length;r++)column[r]=TILE.FLOOR;
   const room={id:'rt_room_'+number,type,tplKey:'rt_'+template.id,grid,doors:{up:null,down:null,left:null,right:null},locked:false,
    stage:stageIndex+1,within:within+1,roster,counterWaves,boss:COUNTER_STEP.enabled?counterV5Id(stage.boss):stage.boss,_groundItems:[],_groundResources:[],
    roomClearDrop:{resourceDropTable:type==='normal'?'resource_drop_room_clear_default':'resource_drop_room_clear_boss',itemDropTable:'item_drop_boss_room'}};
   floors[number]={floorNum:number,name:'第'+(stageIndex+1)+'大层',startRoomId:room.id,rooms:[room],shopRoomIds:type==='shop'?[room.id]:[],
    stage:stageIndex+1,shopModifier:COUNTER_STEP.enabled?{type:'none'}:{type:'multiply',value:stage.shopMultiplier},layout:{[room.id]:{gx:0,gy:0}}};
  }
 }
 RT_RUN.linearFloors=floors;allFloors=floors;
}
function rtRunCatalog(){
 for(const [id,item]of Object.entries(ITEMS_DB)){
  if(RT.enabled&&(['runGun','supplyDrone','killMove','killShot','bombBaby','bombDecoy','claymore','remoteBomb'].includes(item.weaponTrial?.effect)||item.weaponTrial?.bonusBombs)){
   rtRemovedPipes.set(id,cloneHistoryValue(item));delete ITEMS_DB[id];
  }
 }
 if(!RT.enabled)for(const [id,item]of rtRemovedPipes)if(!ITEMS_DB[id])ITEMS_DB[id]=cloneHistoryValue(item);
 _rebuildItemPools();
 if(RESOURCE_DB.coin_gold){
  for(let amount=1;amount<=80;amount++)RESOURCE_DB['rt_coin_'+amount]={...RESOURCE_DB.coin_gold,id:'rt_coin_'+amount,name:'金币 ×'+amount,value:amount};
  RES_LIMITS.coinMax=RT.enabled?RT_RUN_CONFIG.coinLimit:RT_RUN.oldCoinLimit;
  for(const [id,cfg]of Object.entries(RESOURCE_DB))if(cfg.type==='chest'&&cfg.locked!==undefined){
   if(!RT_RUN.oldLocks.has(id))RT_RUN.oldLocks.set(id,cfg.locked);cfg.locked=RT.enabled?false:RT_RUN.oldLocks.get(id);
  }
 }
 document.getElementById('rt-move').style.display=RT.enabled?'none':'';
 for(const id of ['ui-res-bombs','ui-res-keys'])document.getElementById(id)?.parentElement.classList.toggle('rt-resource-hidden',RT.enabled);
 document.body.classList.toggle('realtime-run',rtRunActive());
 if(typeof rtCombatTop!=='undefined')rtFixLayout();
 if(RT.enabled){
  const text='WASD 每次按下一格 · 方向键射击 · R换弹 · G前进／手柄B · 蓄力枪按住方向蓄力';
  document.getElementById('start-menu-controls').textContent=text;document.getElementById('help-details').textContent=text+'。清完全部波次可按G前进，梯子2秒后出现。';
 }
}
const rtRunItemLoad=loadItemDB;
loadItemDB=async function(...args){const result=await rtRunItemLoad(...args);rtRunCatalog();return result;};
const rtRunResourceLoad=loadResourceDB;
loadResourceDB=async function(...args){const result=await rtRunResourceLoad(...args);RT_RUN.oldCoinLimit=RES_LIMITS.coinMax;rtRunCatalog();return result;};
const rtRunMode=rtSetMode;
rtSetMode=function(enabled){
 const wasLinear=!!currentFloor?.rooms[0]?._rtRun;
 scrapHudKey='';
 rtRunMode(enabled);rtRunCatalog();
 if(!RT_IS_ARENA&&RT_RUN.legacyFloors){
  if(rtRunActive()&&(!wasLinear||!!rtRunState()?.counter!==COUNTER_STEP.enabled)){rtRunBuild();enterFloor(1);}
  else if(!rtRunActive()&&wasLinear){allFloors=RT_RUN.legacyFloors;currentFloor=null;enterFloor(1);}
 }
};
const rtRunFloorLoad=loadOrGenerateFloors;
loadOrGenerateFloors=async function(force){
 // 编辑器热更新只属于旧版；新版在本局内保留已生成的模板与波次。
 if(rtRunActive()&&RT_RUN.linearFloors)return false;
 const changed=await rtRunFloorLoad(force);
 if(changed){RT_RUN.legacyFloors={...allFloors};if(rtRunActive())rtRunBuild();}
 return changed;
};
const rtRunReset=resetGameToFloor1;
resetGameToFloor1=function(...args){
 if(!rtRunActive()||!RT_RUN.legacyFloors)return rtRunReset(...args);
 RT_RUN.initializing=true;allFloors=RT_RUN.legacyFloors;
 try{rtRunReset(...args);}finally{RT_RUN.initializing=false;}
 RT_RUN.flights=[];RT_RUN.leaving=false;RT_RUN.confirmRoom=null;rtRunBuild();
 RT.ammo=rtCapacity();RT.reload=RT.recharge=RT.charge=RT.moveReady=0;RT.healthUntil=0;enterFloor(1);
};
function rtRunWaves(roster){
 const count=rtRunRandom(Math.max(2,Math.ceil(roster.length/3)),Math.min(4,roster.length));
 const waves=Array.from({length:count},()=>[]);
 // 同一房间总量固定，只随机分为2～4波；每波最多3个主体、每房最多两种。
 roster.forEach((id,i)=>waves[i%count].push('step_'+id));return waves;
}
const rtRunEnter=enterFloor;
enterFloor=function(number){
 if(!rtRunActive()||!allFloors[number]?.rooms[0]?.roster)return rtRunEnter(number);
 const counterCharge=COUNTER_STEP.enabled?SINGLE_STEP.weaponCharge:0;
 const floor=allFloors[number],room=floor.rooms[0],oldStage=currentFloor?.stage;
 if(oldStage&&oldStage!==floor.stage){counterResetPills();recalcAllStats();}
 currentFloor=floor;currentRoomId=room.id;currentRoomGrid=room.grid;
 monsters=[];bombs=[];bullets=[];RT_RUN.deferred=[];transition=null;SINGLE_STEP.shots=[];SINGLE_STEP.plans.clear();SINGLE_STEP.legacy.clear();SINGLE_STEP.room=null;
 resourcesOnGround=room._groundResources;itemsOnGround=room._groundItems;
 const entry={col:6,row:5},p=gridToPixel(entry.col,entry.row);Object.assign(player,entry,{px:p.x,py:p.y,targetPx:null,targetPy:null,invincibleSteps:0});
 const waves=room.type==='normal'?(room.counterWaves??rtRunWaves(room.roster)):room.type==='boss'?[[room.boss]]:[];
 room._rtRun={waves,nextWave:0,pending:[],gapUntil:0,cleared:false,stairsAt:null,ladder:null,coins:[],enteredAt:RT.clock};
 room._rtRun.counter=COUNTER_STEP.enabled;
 inCombat=waves.length>0;visitedRooms.add(room.id);initTileData();resetTurnAP();
 if(COUNTER_STEP.enabled)singleStepReset();else rtNewRoom();
 rtClearHeld();RT.motion=null;RT.healthUntil=0;resetItemRoomEffects();arenaEffects.roomHadEnemies=waves.length>0;
 if(room.type==='treasure')spawnTreasureRoomItem();
 if(room.type==='shop'){rollShopSlots(room,number);spawnShopGoods(room);}
 if(waves.length)rtRunQueueWave();else rtRunClear();
 if(COUNTER_STEP.enabled)counterAfterAction();
 if(COUNTER_STEP.enabled)SINGLE_STEP.weaponCharge=counterCharge;
 updateFloorUI();updateResourceUI();updateUI();if(gameStarted){showFloorBanner('第'+room.stage+'大层 · '+number+'/'+rtRunRoomCount());SFX.floor();}
};
function rtRunSpawnCells(id,reserved=[],ignoreEntry=null){
 const cfg=MONSTER_DB[id],size=cfg?.size||1,cells=[];
 for(let col=0;col<=COLS-size;col++)for(let row=0;row<=ROWS-size;row++){
  const footprint=Array.from({length:size*size},(_,i)=>({col:col+i%size,row:row+Math.floor(i/size)}));
  if(!rtCellAvailable(col,row,{size,ignoreEntry,allowResources:true}))continue;
  if(footprint.some(p=>currentRoomGrid[p.col][p.row]===TILE.BOUNDARY||currentRoomGrid[p.col][p.row]===TILE.SPIKE||
   !TILE_WALKABLE[currentRoomGrid[p.col][p.row]]||Math.abs(p.col-player.col)+Math.abs(p.row-player.row)<=4||
   monsters.some(m=>m.hp>0&&isInMonsterFootprint(m,p.col,p.row))||reserved.some(x=>x.col===p.col&&x.row===p.row)))continue;
  cells.push({col,row});
 }return cells;
}
function rtRunChooseSpawn(id,reserved=[],ignoreEntry=null){const cells=rtRunSpawnCells(id,reserved,ignoreEntry);return cells.length?cells[rtRunRandom(0,cells.length-1)]:null;}
function rtRunQueueWave(){
 const state=rtRunState(),wave=state.waves[state.nextWave++],reserved=[];
 if(state.counter&&rtRunRoom().type==='normal'){
  state.pending=counterQueueGroup(wave,state.nextWave);
  state.gapUntil=null;
  return;
 }
 state.pending=wave.map((id,index)=>{
  const cell=rtRunChooseSpawn(id,reserved);if(cell)reserved.push(...singleStepFootprint({size:MONSTER_DB[id].size||1},cell.col,cell.row));
  return {id,cell,start:RT.world+index*RT_RUN_CONFIG.spawnStaggerSeconds,due:RT.world+index*RT_RUN_CONFIG.spawnStaggerSeconds+RT_RUN_CONFIG.spawnWarningSeconds};
 });state.gapUntil=null;
}
function rtRunCoinAmount(kind,stage=1){
 if(COUNTER_STEP.enabled){
  const rules=COUNTER_V5_CONFIG.economy;
  if(kind==='boss')return rules.bossCoins;
  if(kind!=='crate')return rules.monsterCoins;
  return Math.random()<rules.crateCoins.chance?rtRunRandom(rules.crateCoins.min,rules.crateCoins.max):0;
 }
 const c=RT_RUN_CONFIG.coins[kind];return Math.random()<c.chance?rtRunRandom(c.min,c.max)+(kind==='boss'?(stage-1)*6:0):0;
}
function rtRunMonsterCoin(m){const id=counterSourceId(m);return rtRunCoinAmount(m.aiType?.startsWith('boss_')?'boss':id==='step_small'?'small':['step_big','step_fighter'].includes(id)?'heavy':'normal',currentFloor?.stage||1);}
function rtRunSpawn(entry){
 const cfg=MONSTER_DB[entry.id];
 // 安全距离只用于第一次选点。预告后玩家靠近不构成占格冲突，不能因此取消或延期。
 const valid=entry.cell&&rtCellAvailable(entry.cell.col,entry.cell.row,{size:cfg.size||1,ignoreEntry:entry,allowResources:true});
 if(!valid){entry.cell=rtRunChooseSpawn(entry.id,[],entry);entry.start=RT.world;entry.due=RT.world+RT_RUN_CONFIG.spawnWarningSeconds;return false;}
 // 预告格已完成实体占格校验；不要让公共生成器再按首次进房的距离规则拒绝它。
 const tags=cfg.movementTags||(cfg.aiType==='boss_duke'?['飞行']:['地面']),before=new Set(monsters.map(m=>m.id));
 const created=stepSpawnOriginal(entry.id,tags,null,entry.cell,{roomSpawn:false});
 const m=created&&monsters.find(m=>!before.has(m.id)&&m.cfgId===entry.id&&m.col===entry.cell.col&&m.row===entry.cell.row);
 if(!m){entry.start=RT.world;entry.due=RT.world+RT_RUN_CONFIG.spawnWarningSeconds;return false;}
 entry.spawnedId=m.id;m._rtCoin=rtRunMonsterCoin(m);if(!COUNTER_STEP.enabled)rtSyncPlans();return true;
}
function rtRunTick(){
 if(!rtRunActive())return;const state=rtRunState();if(!state)return;rtFlushDeferred();
 if(!state.cleared){
  if(state.counter)return;
  if(RT.freeze<=0){
   for(const entry of [...state.pending])if(entry.due<=RT.world&&rtRunSpawn(entry))state.pending.splice(state.pending.indexOf(entry),1);
   if(!state.pending.length&&!hasMonstersAlive()&&!RT_RUN.deferred.some(d=>d.kind==='monster')){
    if(state.nextWave<state.waves.length){if(state.gapUntil===null)state.gapUntil=RT.world+RT_RUN_CONFIG.waveGapSeconds;if(RT.world>=state.gapUntil)rtRunQueueWave();}
    else rtRunClear();
   }
  }
 }else if(!state.ladder&&(COUNTER_STEP.enabled||RT.clock>=state.stairsAt)){
  const candidates=rtRunFloorCells().filter(c=>!(c.col===player.col&&c.row===player.row)&&!itemsOnGround.some(i=>i.col===c.col&&i.row===c.row)&&!resourcesOnGround.some(i=>i.col===c.col&&i.row===c.row));
  candidates.sort((a,b)=>Math.abs(a.col-6)+Math.abs(a.row-1)-Math.abs(b.col-6)-Math.abs(b.row-1));
  if(candidates.length){state.ladder=candidates[0];currentRoomGrid[state.ladder.col][state.ladder.row]=TILE.LADDER;}
 }
}
function rtRunFloorCells(){const cells=[];for(let col=0;col<COLS;col++)for(let row=0;row<ROWS;row++)if(currentRoomGrid[col][row]===TILE.FLOOR)cells.push({col,row});return cells;}
function rtRunBankCoins(){
 const state=rtRunState();if(!state)return;rtFlushDeferred();
 for(const drop of RT_RUN.deferred.filter(d=>d.kind==='resource'&&RESOURCE_DB[d.cfgId]?.type==='coin')){
  const p=gridToPixel(drop.col,drop.row),coin={...drop,px:p.x,py:p.y};handleResourcePickup(coin);state.coins.push(coin);
 }
 RT_RUN.deferred=RT_RUN.deferred.filter(d=>!(d.kind==='resource'&&RESOURCE_DB[d.cfgId]?.type==='coin'));
 for(const coin of resourcesOnGround.filter(r=>RESOURCE_DB[r.cfgId]?.type==='coin'&&!r._rtBanked&&!isShopSlotCell(r.col,r.row))){
  handleResourcePickup(coin);coin._rtBanked=true;state.coins.push({...coin});
 }
 resourcesOnGround=resourcesOnGround.filter(r=>!r._rtBanked);rtRunRoom()._groundResources=resourcesOnGround;
}
function rtRunStatDrop(){
 if(COUNTER_STEP.enabled)return null;
 const weights=RT_RUN_CONFIG.statDrops.weights,entries=Object.entries(weights).filter(([id,w])=>w>0&&ITEMS_DB[id]&&isEligibleItemDrop(id)&&!(RT.gun==='pistol'&&['single_step_fire_rate','realtime_magazine'].includes(id)));
 if(!entries.length)return null;let roll=Math.random()*entries.reduce((n,[,w])=>n+w,0);const id=(entries.find(([,w])=>(roll-=w)<0)||entries.at(-1))[0];
 spawnItemOnGrid(player.col,player.row,id);const state=rtRunState();if(state)state.statReward=id;return id;
}
function rtRunClear(){
 const room=rtRunRoom(),state=room?._rtRun;if(!state||state.cleared||stepSplitting)return;
 state.cleared=true;state.stairsAt=RT.clock+RT_RUN_CONFIG.stairsDelaySeconds;inCombat=false;rtEndFreeze();stepClearedRooms.add(room);
 turnState.phase='player_select';
 if(!COUNTER_STEP.enabled||['normal','boss'].includes(room.type))rollRoomClearDrop();
 if(room.type==='boss')spawnBossRoomItem();
 if(room.type==='normal'){RT_RUN.statRooms=(RT_RUN.statRooms||0)+1;if(!COUNTER_STEP.enabled&&RT_RUN.statRooms%RT_RUN_CONFIG.statDrops.everyNormalRooms===0)rtRunStatDrop();}
 if(COUNTER_STEP.enabled&&room.type==='normal')rtRunDropCoin(COUNTER_V5_CONFIG.economy.normalRoomCoins,player.col,player.row);
 arenaRoomCleared();updateUI();updateFloorUI();SFX.door();
}
const rtRunCombat=updateRoomCombatState;
updateRoomCombatState=function(){
 if(!rtRunActive()||!rtRunState())return rtRunCombat();
 if(stepSplitting)return;
 const state=rtRunState();inCombat=!state.cleared;
 if(!state.cleared&&!hasMonstersAlive()&&!state.pending.length&&!RT_RUN.deferred.some(d=>d.kind==='monster')&&state.nextWave>=state.waves.length)rtRunClear();
};
const rtRunPlayerTick=rtPlayerTick;
rtPlayerTick=function(dt){rtRunPlayerTick(dt);rtRunTick();};
function rtRunAdvance(){
 if(!rtRunActive()||rtPaused()||RT_RUN.leaving||!rtRunState()?.cleared)return false;
 const room=rtRunRoom(),unclaimed=[...itemsOnGround.filter(i=>!isShopSlotCell(i.col,i.row)),...RT_RUN.deferred.filter(d=>d.kind==='item')];
 if(unclaimed.length&&RT_RUN.confirmRoom!==room.id){RT_RUN.confirmRoom=room.id;damageNumbers.push({x:player.px,y:player.py-16,text:'有未领取道具，再按G确认离开',life:2,maxLife:2,vx:0,vy:0,color:'#ffe08a'});return false;}
 rtRunBankCoins();RT_RUN.leaving=true;
 const target=project(player.px,player.py),now=performance.now();
 if(!COUNTER_STEP.enabled)RT_RUN.flights.push(...rtRunState().coins.map(c=>({...c,to:target,start:now,duration:220})));
 const next=currentFloor.floorNum+1;RT_RUN.confirmRoom=null;
 if(next>rtRunRoomCount())triggerVictoryScreen();else enterFloor(next);
 RT_RUN.leaving=false;return true;
}
// 禁止新模式经旧门或小地图回访；每间房间只由G或梯子推进。
const rtRunWalkDoor=tryWalkIntoDoor,rtRunTravel=stepFastTravel;
tryWalkIntoDoor=function(...args){return rtRunActive()?false:rtRunWalkDoor(...args);};
stepFastTravel=function(...args){return rtRunActive()?false:rtRunTravel(...args);};
const rtRunKey=rtKey;
rtKey=function(code,down){if(RT.enabled&&code==='KeyE')return;return rtRunKey(code,down);};
const rtRunInput=singleStepInputAction;
singleStepInputAction=function(type,dir){if(RT.enabled&&type==='bomb')return false;return rtRunInput(type,dir);};
const rtRunLegal=singleStepLegal;
singleStepLegal=function(m,col,row){return singleStepFootprint(m,col,row).every(c=>currentRoomGrid?.[c.col]?.[c.row]!==TILE.BOUNDARY)&&rtRunLegal(m,col,row);};
function rtGroundObjectAt(col,row){return currentRoomGrid?.[col]?.[row]===TILE.LADDER||itemsOnGround.some(o=>o.col===col&&o.row===row)||resourcesOnGround.some(o=>o.col===col&&o.row===row);}
const rtSafeBossPlace=stepBossPlace,rtSafeBossLanding=stepBossLandingLegal;
stepBossLandingLegal=function(m,to){return (!RT.enabled||singleStepFootprint(m,to.col,to.row).every(c=>currentRoomGrid?.[c.col]?.[c.row]!==TILE.BOUNDARY))&&rtSafeBossLanding(m,to);};
stepBossPlace=function(m,to,stomp){
 if(!RT.enabled)return rtSafeBossPlace(...arguments);
 const cells=singleStepFootprint(m,to.col,to.row);if(cells.some(c=>currentRoomGrid?.[c.col]?.[c.row]===TILE.BOUNDARY))return false;
 const previous=RT_RUN.placementReserve;RT_RUN.placementReserve=new Set(cells.map(c=>c.col+','+c.row));
 try{const result=rtSafeBossPlace(m,to,stomp);if(result)rtRehomeGroundObjects(m);return result;}finally{RT_RUN.placementReserve=previous;}
};
const rtRunResourceRoll=rollResourceDrop;
rollResourceDrop=function(table){
 const drops=rtRunResourceRoll(table);
 if(COUNTER_STEP.enabled&&rtRunActive())return drops.filter(id=>!['coin','chest'].includes(RESOURCE_DB[id]?.type));
 if(!RT.enabled)return drops;
 return drops.filter(id=>!['bomb','key'].includes(RESOURCE_DB[id]?.type)&&(!rtRunActive()||table==='resource_drop_shop_stock'||RESOURCE_DB[id]?.type!=='coin'));
};
const rtRunResourceSpawn=spawnResourceOnGrid;
function rtCellAvailable(col,row,{size=1,ignoreEntry=null,ignoreMonster=null,allowResources=false}={}){
 for(let dc=0;dc<size;dc++)for(let dr=0;dr<size;dr++){
  const c=col+dc,r=row+dr;if(currentRoomGrid?.[c]?.[r]!==TILE.FLOOR||player.col===c&&player.row===r)return false;
  if(RT_RUN.placementReserve?.has(c+','+r)||RT.enemyMotions.some(x=>x.m.hp>0&&singleStepFootprint(x.m,x.to.col,x.to.row).some(p=>p.col===c&&p.row===r)))return false;
  if(itemsOnGround.some(o=>o.col===c&&o.row===r)||!allowResources&&resourcesOnGround.some(o=>o.col===c&&o.row===r)||monsters.some(o=>o!==ignoreMonster&&o.hp>0&&isInMonsterFootprint(o,c,r)))return false;
  if((rtRunState()?.pending||[]).some(e=>e!==ignoreEntry&&e.cell&&singleStepFootprint({size:MONSTER_DB[e.id]?.size||1},e.cell.col,e.cell.row).some(p=>p.col===c&&p.row===r)))return false;
 }return true;
}
function rtFindSpawnCell(col,row,options){const choices=[];for(let c=0;c<COLS;c++)for(let r=0;r<ROWS;r++)if(rtCellAvailable(c,r,options))choices.push({col:c,row:r});choices.sort((a,b)=>Math.abs(a.col-col)+Math.abs(a.row-row)-Math.abs(b.col-col)-Math.abs(b.row-row));return choices[0]||null;}
// 怪物可踩在金币／补给上；道具仍避让，资源不再被移动中的怪物挤走。
function rtRehomeGroundObjects(m){
 if(!RT.enabled||m.jumperVanished)return;
 for(const [kind,list]of [['item',itemsOnGround]])for(const object of [...list]){
  if(!isInMonsterFootprint(m,object.col,object.row))continue;
  const cell=rtFindSpawnCell(object.col,object.row);
  if(cell){const p=gridToPixel(cell.col,cell.row);Object.assign(object,cell,{px:p.x,py:p.y});}
  else{list.splice(list.indexOf(object),1);RT_RUN.deferred.push({kind,cfgId:object.cfgId,col:object.col,row:object.row});}
 }
}
spawnResourceOnGrid=function(col,row,id){
 if(!RT.enabled&&!(COUNTER_STEP.enabled&&rtRunActive()))return rtRunResourceSpawn(col,row,id);
 if(!RESOURCE_DB[id]||RT.enabled&&['bomb','key'].includes(RESOURCE_DB[id].type))return null;
 const cell=rtFindSpawnCell(col,row);if(!cell){RT_RUN.deferred.push({kind:'resource',cfgId:id,col,row});return null;}
 return rtRunResourceSpawn(cell.col,cell.row,id);
};
const rtRunItemSpawn=spawnItemOnGrid;
spawnItemOnGrid=function(col,row,id){
 if(!RT.enabled&&!(COUNTER_STEP.enabled&&rtRunActive()))return rtRunItemSpawn(col,row,id);if(!ITEMS_DB[id])return null;
 const cell=rtFindSpawnCell(col,row);if(!cell){RT_RUN.deferred.push({kind:'item',cfgId:id,col,row});return null;}
 rtRunItemSpawn(cell.col,cell.row,id);return itemsOnGround.at(-1);
};
function rtFlushDeferred(){
 if(!RT.enabled&&!(COUNTER_STEP.enabled&&rtRunActive()))return;
 for(const drop of [...RT_RUN.deferred]){
  const cell=rtFindSpawnCell(drop.col,drop.row,{size:drop.entity?.size||1,allowResources:drop.kind==='monster'});if(!cell)continue;
  RT_RUN.deferred.splice(RT_RUN.deferred.indexOf(drop),1);
  if(drop.kind==='monster'){Object.assign(drop.entity,cell);rtAlignMonster(drop.entity);monsters.push(drop.entity);}
  else if(drop.kind==='item')rtRunItemSpawn(cell.col,cell.row,drop.cfgId);
  else rtRunResourceSpawn(cell.col,cell.row,drop.cfgId);
 }
}
const rtSafeChildSpawn=stepSpawnChild;
stepSpawnChild=function(parent,col,row){
 if(!RT.enabled)return rtSafeChildSpawn(parent,col,row);
 const cell=rtFindSpawnCell(col,row,{allowResources:true}),child=rtSafeChildSpawn(parent,cell?.col??col,cell?.row??row);rtAlignMonster(child);
 if(!cell){monsters.splice(monsters.indexOf(child),1);RT_RUN.deferred.push({kind:'monster',entity:child,col,row});}
 return child;
};
const rtSafeMonsterSpawn=spawnMonsterAtRandomPos;
spawnMonsterAtRandomPos=function(id,tags,anchor,exact){
 if(!RT.enabled)return rtSafeMonsterSpawn(id,tags,anchor,exact);
 const mapped=stepEnemyAlias(id),size=MONSTER_DB[mapped]?.size||1;
 if(exact&&!rtCellAvailable(exact.col,exact.row,{size,allowResources:true}))return false;
 if(exact)return rtSafeMonsterSpawn(id,tags,anchor,exact);
 const cells=[];for(let c=0;c<COLS;c++)for(let r=0;r<ROWS;r++)if(rtCellAvailable(c,r,{size,allowResources:true})&&Math.abs(c-player.col)+Math.abs(r-player.row)>4&&(!anchor||Math.abs(c-anchor.col)+Math.abs(r-anchor.row)===1))cells.push({col:c,row:r});
 return cells.length?rtSafeMonsterSpawn(id,tags,null,cells[rtRunRandom(0,cells.length-1)]):false;
};
const rtShopRoll=rollShopSlots;
rollShopSlots=function(room,...args){
 if(COUNTER_STEP.enabled){if(room?.type==='shop')counterBuildShop(room);return;}
 const result=rtShopRoll(room,...args);
 if(RT.enabled&&room?._shopSlots)room._shopSlots=room._shopSlots.filter(s=>s.cfgId&&(s.type==='item'?ITEMS_DB[s.cfgId]:RESOURCE_DB[s.cfgId])&&Number.isFinite(s.price));
 return result;
};
function rtRunDropCoin(amount,col,row){
 if(!Number.isFinite(amount)||amount<=0)return;amount=Math.floor(amount);const id='rt_coin_'+amount;
 if(!RESOURCE_DB[id])RESOURCE_DB[id]={...RESOURCE_DB.coin_gold,id,name:'金币 ×'+amount,value:amount};
 return spawnResourceOnGrid(col,row,id);
}
const rtRunKillDrop=rollMonsterKillDrop;
rollMonsterKillDrop=function(m){
 if(COUNTER_STEP.enabled&&rtRunActive()){
  if(m._rtCoinDropped)return;
  m._rtCoinDropped=true;
  // 只给波次主体支付金币和补给，分裂与召唤不用于刷钱。
  if(m._rtCoin!==undefined){
   for(const id of rollResourceDrop('resource_drop_monster_default'))spawnResourceOnGrid(m.col,m.row,id);
   rtRunDropCoin(m._rtCoin,m.col,m.row);
  }
  return;
 }
 const result=rtRunKillDrop(m);
 if(rtRunActive()&&!m._rtCoinDropped){m._rtCoinDropped=true;rtRunDropCoin(m._rtCoin??rtRunMonsterCoin(m),m.col,m.row);}
 return result;
};
const rtRunTerrainDrop=rollTerrainDestroyDrop;
rollTerrainDestroyDrop=function(col,row,type,...args){
 if(COUNTER_STEP.enabled&&rtRunActive()){if(type==='poop')rtRunDropCoin(rtRunCoinAmount('crate'),col,row);return;}
 const result=rtRunTerrainDrop(col,row,type,...args);
 if(rtRunActive()&&type==='poop')rtRunDropCoin(rtRunCoinAmount('crate'),col,row);
 return result;
};
const rtRunPickup=handleResourcePickup;
handleResourcePickup=function(res){if(RT.enabled&&['bomb','key'].includes(RESOURCE_DB[res.cfgId]?.type))return false;return rtRunPickup(res);};
const rtRunSupply=arenaRoomCleared;
arenaRoomCleared=function(){
 if(!RT.enabled)return rtRunSupply();
 if(!arenaEffects.roomHadEnemies||arenaEffects.roomClearRecorded)return;arenaEffects.roomClearRecorded=true;
 if(trialPassive('supplyDrone')&&++arenaEffects.roomsCleared>=3){arenaEffects.roomsCleared=0;handleResourcePickup({cfgId:'coin_gold',col:player.col,row:player.row});arenaEffectNotice('补给无人机送来金币');}
};
// 提示与展示随规则切换；场地轮廓不改变单格大小和镜头比例。
const rtRunFloorUI=updateFloorUI;
updateFloorUI=function(){if(!rtRunActive()||!rtRunRoom())return rtRunFloorUI();{
 const room=rtRunRoom(),state=room._rtRun,phase=state?.cleared?'已清空 · G前进':room.type==='normal'?'波次 '+(state?.nextWave||0)+'/'+(state?.waves.length||0):'Boss战';
 const element=document.getElementById('ui-floor-info'),text='第'+room.stage+'大层 · 房间 '+currentFloor.floorNum+'/'+rtRunRoomCount()+' · '+({normal:'战斗',treasure:'宝箱',shop:'商店',boss:'Boss'}[room.type])+' · '+phase+(COUNTER_STEP.enabled&&room.type==='treasure'?' · 道具二选一':COUNTER_STEP.enabled&&room.type==='shop'?' · 强化限购一件，补给另算':'');
 if(element.textContent!==text)element.textContent=text;
 }};
const rtRunHUD=rtUpdateHUD;
rtUpdateHUD=function(){rtRunHUD();if(RT.enabled){
 const max=RT.freezeMax||RT_CONFIG.bulletTimeSeconds,ratio=Math.min(1,Math.max(0,RT.freeze/max));
 rtBulletTime.querySelector('i').style.width=ratio*100+'%';rtBulletTime.classList.toggle('active',RT.freeze>0);
 rtBulletTime.querySelector('span').textContent=RT.freeze>0?'子弹时间 '+RT.freeze.toFixed(1)+'s':'子弹时间';rtBulletTime.setAttribute('aria-valuenow',RT.freeze.toFixed(2));rtBulletTime.setAttribute('aria-valuemax',String(max));
 }if(rtRunActive()){updateFloorUI();const s=rtRunState();document.getElementById('rt-state').textContent=RT.freeze>0?'子弹时间':s?.cleared?'G 前进／手柄 B':s?.pending.length?'敌人正在出现':s?.gapUntil!==null?'下一波即将出现':'战斗中';}};
const rtRunTiles=drawTiles;
drawTiles=function(){rtRunTiles();if(!rtRunActive())return;for(let c=0;c<COLS;c++)for(let r=0;r<ROWS;r++)if(currentRoomGrid?.[c]?.[r]===TILE.BOUNDARY){const q=cellRect(c,r);scrapDraw('facility',q.xL,q.yT,q.w,q.h);}};
const rtRunCoinArt=resourceWorldArt;
resourceWorldArt=function(res){const cfg=RESOURCE_DB[res.cfgId];if(RT.enabled&&cfg?.type==='coin')return cfg.value>=10?'coin-silver':cfg.value>=5?'coin-black':'coin';return rtRunCoinArt(res);};
const rtRunResourcesDraw=drawResourcesOnGround;
function rtRunDrawCoin(coin,p,alpha=1){const icon=scrapWorldIcon(resourceWorldArt(coin));ctx.save();ctx.globalAlpha=alpha;if(icon)ctx.drawImage(icon,p.x-9,p.y-9,18,18);ctx.font='bold 8px Microsoft YaHei UI';ctx.textAlign='center';ctx.textBaseline='middle';ctx.lineWidth=2;ctx.strokeStyle='#18232b';ctx.fillStyle='#fff7cf';const amount=String(RESOURCE_DB[coin.cfgId]?.value||0);ctx.strokeText(amount,p.x,p.y);ctx.fillText(amount,p.x,p.y);ctx.restore();}
drawResourcesOnGround=function(){
 if(!RT.enabled)return rtRunResourcesDraw();
 const all=resourcesOnGround;try{resourcesOnGround=all.filter(r=>RESOURCE_DB[r.cfgId]?.type!=='coin');rtRunResourcesDraw();}finally{resourcesOnGround=all;}
 for(const coin of all.filter(r=>RESOURCE_DB[r.cfgId]?.type==='coin')){const p=gridToPixel(coin.col,coin.row);rtRunDrawCoin(coin,project(p.x,p.y));}
};
const rtRunScrapHUD=scrapUpdateHUD;
scrapUpdateHUD=function(){rtRunScrapHUD();
 if(COUNTER_STEP.enabled&&rtRunActive()){
  const el=document.getElementById('scrap-floor'),text='第'+(currentFloor?.stage||1)+'大层 · '+(currentFloor?.floorNum||1)+'/'+rtRunRoomCount()+(rtRunState()?.cleared?' · G 前进':' [M]');
  if(el.textContent!==text)el.textContent=text;
 }
 if(!RT.enabled)return;
 const resources=document.getElementById('scrap-res');
 if(!resources.querySelector('[data-rt-coins]'))resources.innerHTML='<span class="scrap-panel" data-rt-coins>'+scrapIcon('coin',22,25)+' <span>'+playerResources.coins+'</span></span>';
 else {const value=resources.firstElementChild.lastElementChild;if(value.textContent!==String(playerResources.coins))value.textContent=playerResources.coins;}
 if(rtRunActive()){const element=document.getElementById('scrap-floor'),text='第'+(currentFloor?.stage||1)+'大层 · '+(currentFloor?.floorNum||1)+'/'+rtRunRoomCount()+' [M]';if(element.textContent!==text)element.textContent=text;}
};
const rtRunFloorMap=drawFloorMap;
drawFloorMap=function(surface){
 if(!rtRunActive())return rtRunFloorMap(surface);const p=surface.getContext('2d'),w=surface.width,h=surface.height;
 p.fillStyle='#0a1b22';p.fillRect(0,0,w,h);const pitch=Math.min((w-30)/5,(h-30)/5),left=(w-pitch*5)/2,top=(h-pitch*5)/2;
 for(let i=1;i<=rtRunRoomCount();i++){const room=allFloors[i].rooms[0],x=left+((i-1)%5+.5)*pitch,y=top+(Math.floor((i-1)/5)+.5)*pitch,size=pitch*.7;
  p.fillStyle=i<currentFloor.floorNum?'#274d50':room.type==='boss'?'#71383f':room.type==='treasure'?'#3c6555':room.type==='shop'?'#78613d':'#284250';
  p.fillRect(x-size/2,y-size/2,size,size);p.strokeStyle=i===currentFloor.floorNum?'#a8fff0':'#52616b';p.lineWidth=i===currentFloor.floorNum?3:1;p.strokeRect(x-size/2,y-size/2,size,size);
  p.font='bold '+Math.max(8,pitch*.15)+'px Microsoft YaHei UI';p.textAlign='center';p.fillStyle='#e2f3ef';p.fillText(i+' '+({boss:'Boss',shop:'商店',treasure:'宝箱',normal:'战斗'}[room.type]),x,y+4);
 }
};
const rtRunRender=render;
const rtTopTimeField=stepDrawTimeField;
// 新版冻结场在最终世界渲染之后绘制；旧版保持原有显示层。
stepDrawTimeField=function(...args){if(!RT.enabled&&!COUNTER_STEP.enabled)return rtTopTimeField(...args);};
render=function(){
 rtRunRender();
 if(COUNTER_STEP.enabled){
  const now=performance.now();
  if(stepTimeFx.active||!counterDrawSpeedField('move',now)&&!counterDrawShotField(now))rtTopTimeField(now);
  stepDrawPreciseDodge();
  counterDrawSpeedPopup('move',now);
  counterDrawShotPopup(now);
  // 白框、招架箭头在角色和冻结场上方，脚下的反制机会始终可读。
  if(gameStarted&&!worldMapOpen){
   counterDrawCues(now);
   counterDrawParryStatus(now);
  }
  return;
 }
 if(!RT.enabled)return;
 if(rtRunActive()){
 const state=rtRunState();ctx.save();
 for(const entry of state?.pending||[]){if(!entry.cell||RT.world<entry.start)continue;
  const size=MONSTER_DB[entry.id]?.size||1,q=cellRect(entry.cell.col,entry.cell.row),cell={cx:q.cx+CELL*(size-1)/2,cy:q.cy+CELL*(size-1)/2},alpha=.35+.65*Math.sin((RT.world-entry.start)*Math.PI*9)**2;
  ctx.strokeStyle='#ff5555';ctx.globalAlpha=alpha*.5;ctx.strokeRect(q.xL+1,q.yT+1,CELL*size-2,CELL*size-2);
  ctx.globalAlpha=alpha;ctx.strokeStyle='#ff5555';ctx.lineWidth=1.5;ctx.beginPath();ctx.arc(cell.cx,cell.cy,7,0,Math.PI*2);ctx.moveTo(cell.cx-11,cell.cy);ctx.lineTo(cell.cx-4,cell.cy);ctx.moveTo(cell.cx+4,cell.cy);ctx.lineTo(cell.cx+11,cell.cy);ctx.moveTo(cell.cx,cell.cy-11);ctx.lineTo(cell.cx,cell.cy-4);ctx.moveTo(cell.cx,cell.cy+4);ctx.lineTo(cell.cx,cell.cy+11);ctx.stroke();
  ctx.font='bold 14px Microsoft YaHei UI';ctx.textAlign='center';ctx.fillStyle='#ff5555';ctx.fillText('!',cell.cx,cell.cy-13);
 }ctx.restore();
 const now=performance.now();RT_RUN.flights=RT_RUN.flights.filter(c=>now-c.start<c.duration);
 for(const coin of RT_RUN.flights){const t=Math.min(1,(now-coin.start)/coin.duration),from=project(coin.px,coin.py),to=project(player.px,player.py),ease=1-(1-t)**3;rtRunDrawCoin(coin,{x:from.x+(to.x-from.x)*ease,y:from.y+(to.y-from.y)*ease},1-t*.6);}
 }
 rtTopTimeField();
 stepDrawPreciseDodge();
};
const rtCombatTop=document.createElement('div');rtCombatTop.id='rt-combat-top';document.querySelector('.scrap-state').before(rtCombatTop);
const rtBulletTime=document.createElement('div');rtBulletTime.id='rt-bullet-time';rtBulletTime.setAttribute('role','progressbar');rtBulletTime.setAttribute('aria-label','子弹时间剩余');rtBulletTime.setAttribute('aria-valuemin','0');rtBulletTime.innerHTML='<i></i><span>子弹时间</span>';document.getElementById('scrap-footer').append(rtBulletTime);
function rtFixLayout(){rtCombatTop.hidden=rtBulletTime.hidden=!RT.enabled;(RT.enabled?rtCombatTop:document.getElementById('scrap-footer')).prepend(rtHUD);}
const rtRunStyle=document.createElement('style');rtRunStyle.textContent=`
.rt-resource-hidden{display:none!important}.realtime-grid #rt-move{display:none!important}
.realtime-run #floor-map-sidebar{display:flex!important;flex-direction:column}.realtime-run #minimap{display:none!important}
.realtime-grid #scrap-hud,.realtime-grid #scrap-hud.step-hud-resources{grid-template-columns:150px minmax(0,321px) minmax(95px,1fr) 80px 72px;grid-template-areas:"health stats combat turn controls" "resources resources resources resources resources"}
.realtime-grid #rt-combat-top{grid-area:combat;min-width:0;display:flex;align-items:center;padding:3px}
.realtime-grid #realtime-hud{min-height:48px;gap:4px}.realtime-grid #rt-state{min-width:0;font-size:12px}.realtime-grid #rt-gun{width:38px;height:38px}
#rt-bullet-time{position:relative;box-sizing:border-box;flex:1;width:100%;height:44px;min-height:44px;border:1px solid #3f6874;border-radius:4px;background:#10272f;overflow:hidden}
#rt-bullet-time[hidden],#rt-combat-top[hidden]{display:none!important}#rt-bullet-time i{display:block;position:absolute;inset:0 auto 0 0;width:0;background:linear-gradient(90deg,#246b82,#78e4ec)}
#rt-bullet-time span{position:absolute;inset:0;display:grid;place-items:center;color:#adc8cf;font-weight:bold;font-variant-numeric:tabular-nums}#rt-bullet-time.active span{color:#fff;text-shadow:0 1px 3px #10272f}
@container(max-width:850px){.realtime-grid #scrap-hud,.realtime-grid #scrap-hud.step-hud-resources{grid-template-columns:repeat(4,minmax(0,1fr));grid-template-areas:"health health turn controls" "stats stats combat combat"}.realtime-grid #scrap-hud #scrap-res{grid-area:auto}.realtime-grid .scrap-stats{width:100%;grid-template-columns:repeat(5,minmax(0,1fr));box-sizing:border-box}.realtime-grid #rt-combat-top{justify-content:center}}
`;document.head.append(rtRunStyle);
rtRunCatalog();
