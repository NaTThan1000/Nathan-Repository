// 前五场逐步加入新的搭配。每房抽取不同的组合，三人波再从轻型怪中补一只。
function counterBuildWaves(stage,encounter){
 const {pairs,waveSizes}=COUNTER_V5_CONFIG;
 const pool=pairs.slice(0,stage===0?encounter*2:pairs.length);
 const used=new Set();
 return waveSizes[stage][encounter-1].map((size,index)=>{
  const introduce=stage===0&&index===0;
  const options=[];
  for(const pair of introduce?pool.slice(-2):pool){
   const supports=size===2?[null]:['small','fighter','small_mobile'].filter(k=>!pair.includes(k));
   for(const support of supports){
    const group=support?[...pair,support]:pair;
    const key=group.slice().sort().join(',');
    if(!used.has(key))options.push({pair,group,key});
   }
  }
  const {pair,group,key}=options[rtRunRandom(0,options.length-1)];
  used.add(key);
  pool.splice(pool.indexOf(pair),1);
  return group.map(counterV5Id);
 });
}

// 预告开始时确定站位。固定射手、冲锋者优先取得射线，追兵尽量在索敌范围内从侧翼接近。
function counterGroupCell(id,placed){
 const {counterKind:kind,chase}=MONSTER_DB[id];
 const linear=kind==='fixed'||kind==='charger';
 const gap=(a,b)=>Math.abs(a.col-b.col)+Math.abs(a.row-b.row);
 const candidates=[];
 for(const c of rtRunFloorCells()){
  const dist=gap(c,player);
  if(dist<3||!rtCellAvailable(c.col,c.row,{allowResources:true})||placed.some(p=>!gap(c,p)))continue;
  const dx=Math.sign(player.col-c.col),dy=Math.sign(player.row-c.row);
  const axis=!dx||!dy;
  const clear=axis&&singleStepRay(c,dx,dy,dist).length===dist;
  const blocks=placed.some(p=>p.lane&&gap(p,c)+dist===gap(p,player));
  const lane=linear&&clear&&!placed.some(p=>gap(c,p)+gap(p,player)===dist);
  let score=linear?(lane?8:0)+(dist>=5&&dist<=7?3:0):(dist<=chase?4:0)+(axis?0:2);
  if(blocks)score-=20;
  if(placed.some(p=>gap(p,c)<=1))score-=4;
  if(!linear&&placed.some(p=>p.lane&&(p.col===player.col?Math.abs(c.col-player.col):Math.abs(c.row-player.row))===1))score+=3;
  candidates.push({...c,lane,score});
 }
 const best=Math.max(...candidates.map(c=>c.score));
 return singleStepPick(candidates.filter(c=>c.score>=best-1));
}
function counterQueueGroup(wave,number){
 arenaEffects.braceUsed=false;
 const placed=[];
 const stage=rtRunRoom().stage;
 // 每波保留低等级目标。第三大层的三人波同时出现三个等级。
 let strong=stage>1?rtRunRandom(0,wave.length-1):-1;
 if(stage>1){
  // 只调整整波都能被阶段基础攻击秒杀的情况。沿用本波的等级总量。
  const health=wave.map(id=>COUNTER_V5_CONFIG.healthByLevel[MONSTER_DB[id].counterKind]);
  const allLight=health.every((hp,i)=>hp[counterWaveLevel(stage,wave.length,strong,i)-1]<=stage);
  if(allLight){
   const candidates=health.flatMap((hp,i)=>hp[stage-1]>stage?[i]:[]);
   if(candidates.length)strong=candidates[rtRunRandom(0,candidates.length-1)];
  }
 }
 return wave.map((id,i)=>{
  const spot=counterGroupCell(id,placed);
  if(spot)placed.push(spot);
  const cell=spot?{col:spot.col,row:spot.row}:null;
  const level=counterWaveLevel(stage,wave.length,strong,i);
  return {id,cell,level,warning:number===1?0:2};
 });
}

function counterWaveLevel(stage,size,strong,i){
 if(i===strong)return stage;
 return stage===3&&size===3&&i===(strong+1)%3?2:1;
}

function counterSetLevel(m,level){
 const hp=COUNTER_V5_CONFIG.healthByLevel[MONSTER_DB[m.cfgId]?.counterKind]?.[level-1];
 if(!hp)return;
 m.counterLevel=level;
 m.hp=m.maxHp=m.displayHp=hp;
}

// 首波直接入场。后续的击杀回合只排队，不能同时消耗第一次预告。
function counterAfterAction(normalStep=true){
 const state=rtRunState();
 if(!state||gameOver)return;
 if(state.cleared){rtRunTick();return;}
 if(!state.pending.length){
  if(!hasMonstersAlive()&&state.nextWave<state.waves.length){
   rtRunQueueWave();
   updateFloorUI();
  }
  return;
 }
 if(!normalStep)return;
 for(const entry of [...state.pending]){
  if(entry.warning>0&&--entry.warning>0)continue;
  const size=MONSTER_DB[entry.id].size||1;
  if(!entry.cell){
   entry.cell=rtFindSpawnCell(6,1,{size,ignoreEntry:entry,allowResources:true});
   if(!entry.cell)continue;
   if(state.nextWave>1){entry.warning=2;continue;}
  }
  const {col,row}=entry.cell;
  if(!rtCellAvailable(col,row,{size,ignoreEntry:entry,allowResources:true})){
   if(currentRoomGrid[col][row]!==TILE.FLOOR||itemsOnGround.some(i=>i.col===col&&i.row===row))entry.cell=null;
   continue;
  }
  if(!rtRunSpawn(entry))continue;
  if(entry.level)counterSetLevel(monsters.find(m=>m.id===entry.spawnedId),entry.level);
  state.pending.splice(state.pending.indexOf(entry),1);
  if(state.nextWave>1)stepVisualEvents.push({type:'counter-land',cell:entry.cell,at:performance.now()});
 }
 singleStepPlan();
 updateFloorUI();
}
