// 即时版学习节奏；旧版楼层、预算和怪物目录保持可恢复。
const rtEncounterOriginalHp=new Map();
let rtEncounterOriginalSummon=6;
function rtEncounterStats(){
 for(const [key,d]of Object.entries(STEP_ENEMIES)){
  if(!rtEncounterOriginalHp.has(key))rtEncounterOriginalHp.set(key,d.hp);
  const hp=RT.enabled?(RT_ENCOUNTERS.hp[key]??rtEncounterOriginalHp.get(key)):rtEncounterOriginalHp.get(key);
  d.hp=hp;if(MONSTER_DB[d.id])MONSTER_DB[d.id].hp=hp;
 }
 if(STEP_BOSSES.fly)STEP_BOSSES.fly.summonLimit=RT.enabled?RT_ENCOUNTERS.summonLimit:rtEncounterOriginalSummon;
}
const rtEncounterLoad=loadMonsterDB;
loadMonsterDB=async function(...args){const result=await rtEncounterLoad(...args);rtEncounterOriginalHp.clear();rtEncounterOriginalSummon=STEP_BOSSES.fly?.summonLimit??6;rtEncounterStats();return result;};
const rtEncounterMode=rtSetMode;
rtSetMode=function(enabled){rtEncounterMode(enabled);rtEncounterStats();};
function rtAddCounts(target,source,scale=1){for(const [id,n]of Object.entries(source))target[id]=(target[id]||0)+n*scale;return target;}
function rtRosterCounts(ids){const counts={};for(const id of ids){counts[id]=(counts[id]||0)+1;if(id==='step_big')counts.step_small=(counts.step_small||0)+2;}return counts;}
// 对旧随机小队做精确期望计算；不为了估计收益再随机生成一批怪物。
function rtOldEncounterCounts(room,floor){
 if(room.fixedMonsters)return rtRosterCounts(room.fixedMonsters.map(m=>m.id));
 const squads=filterSquadsByRoom(floor,'normal',getTpl(room.tplKey));
 const memo=new Map();
 function expected(budget){
  if(memo.has(budget))return memo.get(budget);
  const affordable=squads.filter(s=>s.budget<=budget),counts={};
  for(const s of affordable){rtAddCounts(counts,rtRosterCounts(s.monsters),1/affordable.length);rtAddCounts(counts,expected(budget-s.budget),1/affordable.length);}
  memo.set(budget,counts);return counts;
 }
 return expected(resolveSpawnConfig(room,floor).budget);
}
function rtLootExpected(counts){
 const output={};const add=(key,p)=>{output[key]=(output[key]||0)+p;};
 for(const [id,count]of Object.entries(counts)){
  const loot=MONSTER_DB[id]?.loot;if(!loot)continue;
  for(const round of loot.rounds||(loot.entries?[loot]:[])){
   if((round.mode||'pick_one')!=='pick_one')throw Error('即时版收益校对暂不支持掉落模式：'+round.mode);
   const total=round.entries.reduce((n,e)=>n+(e.weight??1),0);
   for(const e of round.entries){
    const chance=count*(e.weight??1)/total*(e.rate??1);
    if(e.type==='item'){
     const table=ITEM_DROP_TABLES[e.itemDropTable||'item_drop_default']?.table||{};
     const sum=Object.values(table).reduce((a,b)=>a+b,0);
     for(const [quality,weight]of Object.entries(table))if(quality!=='none'&&weight>0)add('item:'+quality,chance*weight/sum);
    }else if(e.type==='resource'){
     const config=RES_DROP_TABLES[e.resourceDropTable||'resource_drop_monster_default'];if(!config)continue;
     const table=config.table,total=Object.values(table).reduce((a,b)=>a+b,0);
     const rolls=e.minDrop!==undefined?(e.minDrop+e.maxDrop)/2:1;
     for(const [resource,weight]of Object.entries(table))if(resource!=='none'&&weight>0)add('resource:'+resource,chance*rolls*(config.mode==='roll_all'?weight:weight/total));
    }else if(e.type==='resource_fixed')add('resource:'+e.id,chance);
   }
  }
 }
 return output;
}
function rtPrepareEncounterReward(room,roster){
 const baseline=rtLootExpected(rtOldEncounterCounts(room,currentFloor.floorNum));
 const actual=rtLootExpected(rtRosterCounts(roster.map(m=>m.id)));
 const deficit={},drops=[];
 for(const [key,oldValue]of Object.entries(baseline)){
  const missing=Math.max(0,oldValue-(actual[key]||0));deficit[key]=missing;
  const count=Math.floor(missing)+Number(Math.random()<missing%1);
  for(let i=0;i<count;i++){
   const [type,id]=key.split(':');
   drops.push(type==='item'?{type,quality:id,cfgId:rollItem(id)}:{type,id});
  }
 }
 room._rtEncounterReward={baseline,actual,deficit,drops,paid:false};
}
const rtEncounterSpawn=spawnRoomMonsters;
spawnRoomMonsters=function(){
 const room=currentFloor?.rooms.find(r=>r.id===currentRoomId),list=RT_ENCOUNTERS.rooms[room?.id];
 if(!RT.enabled||RT_IS_ARENA||room?.type!=='normal'||!list)return rtEncounterSpawn();
 const roster=list.map(([id,col,row])=>({id:'step_'+id,col,row}));
 if(!room._rtEncounterReward)rtPrepareEncounterReward(room,roster);
 const original=room.fixedMonsters;
 try{room.fixedMonsters=roster;return rtEncounterSpawn();}
 finally{if(original===undefined)delete room.fixedMonsters;else room.fixedMonsters=original;}
};
function rtRewardCell(){
 const candidates=[];for(let col=0;col<COLS;col++)for(let row=0;row<ROWS;row++)if(currentRoomGrid[col][row]===TILE.FLOOR&&!(player.col===col&&player.row===row)&&!itemsOnGround.some(i=>i.col===col&&i.row===row)&&!resourcesOnGround.some(r=>r.col===col&&r.row===row))candidates.push({col,row});
 candidates.sort((a,b)=>Math.abs(a.col-COLS/2)+Math.abs(a.row-ROWS/2)-Math.abs(b.col-COLS/2)-Math.abs(b.row-ROWS/2));return candidates[0];
}
const rtEncounterClear=rollRoomClearDrop;
rollRoomClearDrop=function(){
 const result=rtEncounterClear();
 if(!RT.enabled||RT_IS_ARENA)return result;
 const reward=currentFloor?.rooms.find(r=>r.id===currentRoomId)?._rtEncounterReward;
 if(!reward||reward.paid)return result;reward.paid=true;
 for(const drop of reward.drops){
  if(drop.type==='resource')spawnResourcesInRoom([drop.id]);
  else{const cell=rtRewardCell(),id=isEligibleItemDrop(drop.cfgId)?drop.cfgId:rollItem(drop.quality);if(cell&&id)spawnItemOnGrid(cell.col,cell.row,id);}
 }
 return result;
};
const rtEncounterReset=resetGameToFloor1;
resetGameToFloor1=function(...args){for(const floor of Object.values(allFloors))for(const room of floor.rooms)delete room._rtEncounterReward;return rtEncounterReset(...args);};
