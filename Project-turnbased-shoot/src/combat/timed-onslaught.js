// 限时激战：独立玩法层；复用走格、弹道、敌人招式及物品，旧即时版不进入本模块的分支。
const TO={enabled:!RT_IS_ARENA&&!['realtime','interrupt','counter'].includes(new URLSearchParams(location.search).get('rules')),room:null,shot:null,event:null,removed:new Map(),originalBossHp:new Map()};
function toActive(){return TO.enabled&&RT.enabled;}
// 每个玩法重新应用各自生命配置；不修改旧即时版与单步版的配置对象。
const toBaseEncounterStats=rtEncounterStats;
rtEncounterStats=function(){
 toBaseEncounterStats();
 for(const [id,hp]of Object.entries(TO_CONFIG.bossHp)){const cfg=MONSTER_DB[id];if(cfg){if(!TO.originalBossHp.has(id))TO.originalBossHp.set(id,cfg.hp);cfg.hp=toActive()?hp:TO.originalBossHp.get(id);}}
 if(!toActive())return;
 for(const [kind,hp]of Object.entries(TO_CONFIG.enemyHp)){const d=STEP_ENEMIES[kind];if(d){d.hp=hp;if(MONSTER_DB[d.id])MONSTER_DB[d.id].hp=hp;}}
};
function toState(){return toActive()?TO.room:null;}
function toReturnScale(s=toState()){return s?Math.max(0,1-Math.max(0,s.elapsed-TO_CONFIG.pressureStartsAt)/TO_CONFIG.returnFadeSeconds):0;}
function toNotice(text,color='#ffe294'){damageNumbers.push({x:player.px,y:player.py-16,text,life:1,maxLife:1,vx:0,vy:-12,color});}
function toCredit(seconds){const s=toState();if(!s||s.ended||s.bossRoom)return 0;const amount=seconds*toReturnScale(s);s.remaining+=amount;s.returned+=amount;return amount;}
function toRecoveryRate(){return Math.max(1,TO_CONFIG.ammoRecoveryPerSecond+playerStats.fireRate-STEP_BASE_STATS.fireRate);}
const toBaseCapacity=rtCapacity,toBasePistolTick=rtPistolTick;
rtCapacity=function(){return toActive()?TO_CONFIG.ammoCapacity:toBaseCapacity();};
function toResetAmmo(){RT.ammo=TO_CONFIG.ammoCapacity;RT.recharge=0;RT.reload=0;}
rtPistolTick=function(dt,boosted){
 if(!toActive())return toBasePistolTick(dt,boosted);
 if(RT.ammo>=rtCapacity()){RT.ammo=rtCapacity();RT.recharge=0;return;}
 RT.recharge+=(dt+boosted*(1/RT_CONFIG.pistolBulletTimeIntervalScale-1))*toRecoveryRate();
 const recovered=Math.min(rtCapacity()-RT.ammo,Math.floor(RT.recharge+1e-8));
 RT.ammo+=recovered;RT.recharge=Math.max(0,RT.recharge-recovered);
 if(RT.ammo>=rtCapacity())RT.recharge=0;
};
const toBaseAmmoCells=rtAmmoCells,toBaseReloadProgress=rtReloadProgress;
rtAmmoCells=function(){return toActive()?Array.from({length:rtCapacity()},(_,i)=>i<RT.ammo?1:0):toBaseAmmoCells();};
rtReloadProgress=function(){return toActive()?(RT.ammo<rtCapacity()?Math.min(1,Math.max(0,RT.recharge)):null):toBaseReloadProgress();};
function toCoins(amount){playerResources.coins=Math.min(RES_LIMITS.coinMax,playerResources.coins+amount);updateResourceUI();}
function toDropCoins(amount,col,row){
 const s=toState();if(!s||!Number.isFinite(amount)||amount<=0)return null;amount=Math.floor(amount);
 const cfgId='rt_coin_'+amount;if(!RESOURCE_DB[cfgId])RESOURCE_DB[cfgId]={...RESOURCE_DB.coin_gold,id:cfgId,name:'金币 ×'+amount,value:amount};
 const coin={cfgId,col,row,...gridToPixel(col,row),born:RT.clock};coin.px=coin.x;coin.py=coin.y;
 s.coinDrops.push(coin);return coin;
}
function toTickCoins(){
 const s=toState();if(!s)return;
 for(const coin of [...s.coinDrops])if(RT.clock-coin.born+1e-8>=TO_CONFIG.coinGroundSeconds+TO_CONFIG.coinFlightSeconds){
  s.coinDrops.splice(s.coinDrops.indexOf(coin),1);handleResourcePickup(coin);
 }
}
const toBaseDropCoin=rtRunDropCoin;
rtRunDropCoin=function(amount,col,row){return toActive()?toDropCoins(amount,col,row):toBaseDropCoin(amount,col,row);};
function toShopPrice(id,stage=currentFloor?.stage||1){
 const base=TO_CONFIG.eventShopPrices[stage-1],multiplier=TO_CONFIG.eventShopQualityMultipliers[ITEMS_DB[id]?.quality]||1;
 return Math.ceil(base*multiplier/5)*5;
}
function toKind(m){return m.aiType?.startsWith('boss_')?'boss':m.cfgId==='step_small'?'small':['step_big','step_fighter'].includes(m.cfgId)?'heavy':'normal';}
// 新大跳只有四个阶段；到正式红格时才锁定落点，目标不复制到恢复阶段。
const toBaseBossPhase=stepBossMakePhase,toBaseBossSequence=stepBossSequence,toBaseNext=rtNext;
stepBossMakePhase=function(m,sequence){
 const phase=sequence.phases[sequence.index];
 if(toActive()&&sequence.onslaughtSlam&&phase.stage==='slam'&&phase.deferSlam){
  const target=stepBossSlam(m);sequence={...sequence,phases:sequence.phases.map((p,i)=>i===sequence.index?{...p,...target,deferSlam:false}:p)};
 }
 return toBaseBossPhase(m,sequence);
};
stepBossSequence=function(m,action){
 if(!toActive()||stepBossKind(m)!=='jumper'||action!=='slam')return toBaseBossSequence(m,action);
 const timing=TO_CONFIG.jumperSlam;
 return stepBossMakePhase(m,{action,onslaughtSlam:true,index:0,phases:[
  {stage:'shake',windupSeconds:timing.shakeSeconds},
  {stage:'vanish',windupSeconds:timing.vanishSeconds},
  {stage:'slam',deferSlam:true,attackColor:'red',hit:true,forceMotion:true},
  {stage:'recover',windupSeconds:timing.recoverSeconds}
 ]});
};
rtNext=function(m,p,at=RT.world){
 if(toActive()&&p.sequence?.onslaughtSlam&&p.stage==='slam'){
  const landing=RT.enemyMotions.find(x=>x.m===m&&x.p.stage==='slam');
  // 位移在中点判伤，但恢复从落地动画结束后计满，不再与动画重叠。
  if(landing)at=Math.max(at,landing.start+RT_CONFIG.enemyMoveDuration);
 }
 return toBaseNext(m,p,at);
};
function toCatalog(){
 counterRestoreCatalog();
 for(const id of ['single_step_fire_rate','realtime_magazine']){
  const disabled=toActive()||COUNTER_STEP.enabled&&id==='single_step_fire_rate';
  if(disabled&&ITEMS_DB[id]){TO.removed.set(id,cloneHistoryValue(ITEMS_DB[id]));delete ITEMS_DB[id];}
  else if(!disabled&&TO.removed.has(id)&&!ITEMS_DB[id])ITEMS_DB[id]=cloneHistoryValue(TO.removed.get(id));
 }
 const speedItem=TO_CONFIG.recoveryItem;
 if(toActive())ITEMS_DB[speedItem.id]=cloneHistoryValue(speedItem);else delete ITEMS_DB[speedItem.id];
 if(COUNTER_STEP.enabled)counterApplyCatalog();
 _rebuildItemPools();
 if(toActive()){
  const text='限时激战 · WASD按次走格 · 方向键按次射击 · 射击不扣时 · 击杀续时 · 20 Combo双倍伤害 · G前进';
  document.getElementById('start-menu-subtitle').textContent='限时激战 · 6发回弹手枪 · 射击无间隔';
  document.getElementById('start-menu-controls').textContent=text;
  document.getElementById('help-details').textContent=text+'。弹药上限'+TO_CONFIG.ammoCapacity+'发，射击无间隔，每次发射消耗1发；弹药未满时基础每0.5秒恢复1发，无需换弹。连续射击不重置恢复进度，满弹时不预存进度；空弹按键不射击、不影响Combo。回弹速度+道具每件增加0.5发/秒，可叠加；子弹时间内恢复速度翻倍。初始'+TO_CONFIG.initialSeconds+'秒（仅普通场）；Boss场无倒计时，Boss死亡立即停止补怪并取消出生预告，清完现有小怪后结算。普通场累计战斗'+TO_CONFIG.pressureStartsAt+'秒后，击杀与首次打断返时在'+TO_CONFIG.returnFadeSeconds+'秒内降至零。两种一枪怪交替补入，每4只穿插1只普通怪；Boss场也补入一枪怪。红招充能1秒，仅最后0.3秒闪避可触发子弹时间。Esc打开设置并暂停，再按Esc或选择返回游戏继续。少于3只怪物时每0.75秒生成1只，3只及以上时每1.5秒1只。子弹时间冻结怪物、自然倒计时及压力时钟。每次射击命中怪物或木箱累计1 Combo，空枪或超过1秒未续上则清零；结算后仍按当前弹药试射。';
 }
 document.body.classList.toggle('timed-onslaught',toActive());
 document.getElementById('step-fire-rate').parentElement.style.display='';
 const weapon=document.getElementById('rt-weapon');weapon.disabled=toActive()||COUNTER_STEP.enabled;if(toActive())weapon.value='pistol';
 if(RT_IS_ARENA){arenaControl('gun').disabled=toActive()||COUNTER_STEP.enabled;if(toActive())arenaControl('gun').value='pistol';}
 for(const select of [weapon,...(RT_IS_ARENA?[arenaControl('gun')]:[])]){const pistol=select.querySelector('option[value="pistol"]');if(pistol)pistol.textContent=toActive()?'手枪（6发自动回弹）':'手枪（无限弹药）';}
 if(typeof toHUD!=='undefined')toLayout();
}
const toLoadItems=loadItemDB;
loadItemDB=async function(...args){const r=await toLoadItems(...args);toCatalog();return r;};
const toBaseSetMode=rtSetMode;
rtSetMode=function(enabled){counterRestoreCatalog();for(const [id,item]of TO.removed)if(!ITEMS_DB[id])ITEMS_DB[id]=cloneHistoryValue(item);toBaseSetMode(enabled);toCatalog();};
function toSetMode(mode){
 const changed=TO.enabled!==(mode==='onslaught'),wasRealtime=RT.enabled;TO.enabled=mode==='onslaught';if(changed)TO.room=null;toCloseEvent();
 COUNTER_STEP.enabled=mode==='counter';
 rtSetMode(!COUNTER_STEP.enabled&&mode!=='interrupt'&&mode!=='classic');if(toActive())RT.gun='pistol';recalcAllStats();if(changed){RT.pistolCharge=1;if(toActive())toResetAmmo();}
 if(changed&&wasRealtime&&RT.enabled&&!RT_IS_ARENA&&RT_RUN.legacyFloors){rtRunBuild();enterFloor(1);}
}

// 正式版沿用三大层的敌人学习顺序，固定整顿房改为每场后的随机事件。
const toBaseBuild=rtRunBuild;
rtRunBuild=function(){
 if(!toActive())return toBaseBuild();
 const stages=RT_RUN_CONFIG.stages,templates=RT_RUN_CONFIG.templates;
 try{RT_RUN_CONFIG.stages=stages.map(s=>({...s,order:s.order.filter(t=>t==='normal'||t==='boss')}));RT_RUN_CONFIG.templates=[TO_CONFIG.templates[0],TO_CONFIG.templates[0],...TO_CONFIG.templates.slice(1)];toBaseBuild();}
 finally{RT_RUN_CONFIG.stages=stages;RT_RUN_CONFIG.templates=templates;}
 for(const floor of Object.values(allFloors))if(floor.rooms[0].type==='boss')floor.rooms[0].grid=rtRunGrid(templates[1]);
};
function toMakeState(roster,total,initial=0,scheduled=null){
 const kinds=[...new Set(roster)],offset=initial?(kinds.indexOf(roster.at(-1))+1)%kinds.length:0,queue=Array.from({length:Math.max(0,total-initial)},(_,i)=>kinds[(i+offset)%kinds.length]);
 const bossRoom=roster.some(id=>MONSTER_DB[id]?.aiType?.startsWith('boss_'));
 return {bossRoom,bossSeen:bossRoom&&monsters.some(m=>m.hp>0&&m.aiType?.startsWith('boss_')),bossDefeated:false,remaining:bossRoom?null:TO_CONFIG.initialSeconds,timerMax:TO_CONFIG.initialSeconds,elapsed:0,returned:0,combo:0,lastHit:-Infinity,kills:0,total,initial,spawned:initial,queue:scheduled??queue,pending:[],coinDrops:[],nextSpawn:0,spawnInterval:TO_CONFIG.stream.fastIntervalSeconds,ended:false,eventDone:false,reason:null};
}
function toUpdateBossState(s=toState()){
 if(!s?.bossRoom||s.ended)return;
 const alive=monsters.some(m=>m.hp>0&&m.aiType?.startsWith('boss_'));
 if(alive)s.bossSeen=true;
 if(!s.bossSeen||alive)return;
 s.bossDefeated=true;s.queue.length=0;s.pending.length=0;s.total=s.spawned;
 RT.enemySpawns=[];RT_RUN.deferred=RT_RUN.deferred.filter(d=>d.kind!=='monster');
}
const toBaseSpawnActor=rtSpawnActor,toBaseRunSpawn=rtRunSpawn;
rtSpawnActor=function(...args){if(toState()?.bossDefeated)return null;return toBaseSpawnActor(...args);};
rtRunSpawn=function(...args){if(toState()?.bossDefeated)return false;return toBaseRunSpawn(...args);};
function toMixedQueue(roster,count,{boss=null}={}){
 const fodder=TO_CONFIG.stream.fodder,ordinary=[...new Set(roster)].filter(id=>!fodder.includes(id)&&!MONSTER_DB[id]?.aiType?.startsWith('boss_'));
 let light=0,heavy=0;const queue=[];
 for(let i=0;i<count;i++){
  if(boss&&i===0){queue.push(boss);continue;}
  const index=boss?i-1:i;
  queue.push(!boss&&ordinary.length&&(index+1)%(TO_CONFIG.stream.fodderPerOrdinary+1)===0?ordinary[heavy++%ordinary.length]:fodder[light++%fodder.length]);
 }
 return queue;
}
function toSpawnInterval(){return TO_CONFIG.stream.fastIntervalSeconds*(monsters.filter(m=>m.hp>0&&!m.arenaDummy).length>=TO_CONFIG.stream.crowdThreshold?TO_CONFIG.stream.crowdIntervalScale:1);}
function toNewLayer(){
 const room=rtRunRoom(),run=rtRunState(),stage=currentFloor.stage||1;
 const boss=room.type==='boss'?room.boss:null,roster=boss?[boss]:room.roster.map(id=>'step_'+id),total=boss?1+TO_CONFIG.stream.bossFodderTotals[stage-1]:TO_CONFIG.stream.totals[stage-1];
 TO.room=toMakeState(roster,total,0,toMixedQueue(roster,total,{boss}));run.pending=TO.room.pending;run.waves=[];run.nextWave=0;run.gapUntil=null;
 toQueue(TO_CONFIG.stream.initialCount);TO.room.spawnInterval=toSpawnInterval();TO.room.nextSpawn=RT.world+TO.room.spawnInterval;toCatalog();
}
const toBaseEnter=enterFloor;
enterFloor=function(...args){if(toActive()){TO.room=null;toCloseEvent();}const r=toBaseEnter(...args);if(toActive()&&rtRunActive()&&rtRunState())toNewLayer();return r;};
const toBaseQueue=rtRunQueueWave;
rtRunQueueWave=function(){if(!toActive())return toBaseQueue();};
function toQueue(count){
 const s=toState();if(!s||s.ended||s.bossDefeated)return;const limit=s.elapsed>=TO_CONFIG.pressureStartsAt?TO_CONFIG.stream.lateAliveLimit:TO_CONFIG.stream.aliveLimit;
 count=Math.min(count,s.queue.length,Math.max(0,limit-monsters.filter(m=>m.hp>0&&!m.arenaDummy).length-s.pending.length));
 for(let i=0;i<count;i++){const id=s.queue[0],cell=rtRunChooseSpawn(id);if(!cell)break;s.queue.shift();s.pending.push({id,cell,start:RT.world,due:RT.world+TO_CONFIG.stream.warningSeconds});}
}
const toBaseCellAvailable=rtCellAvailable;
rtCellAvailable=function(col,row,options={}){
 if(!toBaseCellAvailable(col,row,options))return false;
 return !toActive()||!singleStepFootprint({size:options.size||1},col,row).some(c=>toState()?.pending.some(e=>e!==options.ignoreEntry&&e.cell&&singleStepFootprint({size:MONSTER_DB[e.id]?.size||1},e.cell.col,e.cell.row).some(p=>stepVariantCellMatches(c,p))));
};
const toBaseSpawnLegal=rtSpawnLegal;
rtSpawnLegal=function(cell,...args){return toBaseSpawnLegal(cell,...args)&&(!toActive()||!toState()?.pending.some(e=>e.cell&&singleStepFootprint({size:MONSTER_DB[e.id]?.size||1},e.cell.col,e.cell.row).some(c=>stepVariantCellMatches(c,cell))));};
function toCheckClear(){
 const s=toState();if(!s||s.ended||s.practice||stepSplitting||TO.shot)return;
 toUpdateBossState(s);
 if(!s.queue.length&&!s.pending.length&&!hasMonstersAlive()&&!RT_RUN.deferred.some(d=>d.kind==='monster'))toFinish('cleared');
}
const toBaseRunTick=rtRunTick;
rtRunTick=function(){
 if(!toActive())return toBaseRunTick();const s=toState();if(!s)return;
 if(s.ended){if(!RT_IS_ARENA)toBaseRunTick();return;}
 toUpdateBossState(s);
 if(RT.freeze>0)return;
 rtFlushDeferred();
 for(const entry of [...s.pending])if(entry.due<=RT.world&&rtRunSpawn(entry)){s.pending.splice(s.pending.indexOf(entry),1);s.spawned++;}
 const interval=toSpawnInterval();
 // 人数跨档时保留已完成的生成进度，改变剩余耗时；不重置或叠加新一轮计时。
 if(interval!==s.spawnInterval){const remaining=Math.max(0,s.nextSpawn-RT.world)/s.spawnInterval;s.nextSpawn=RT.world+remaining*interval;s.spawnInterval=interval;}
 if(s.queue.length&&RT.world+1e-8>=s.nextSpawn){toQueue(1);s.nextSpawn=RT.world-s.nextSpawn>=interval?RT.world+interval:s.nextSpawn+interval;}
 toCheckClear();
};
const toBaseCombat=updateRoomCombatState;
updateRoomCombatState=function(){if(!toActive()||!toState())return toBaseCombat();inCombat=!toState().ended;};
const toBaseClear=rtRunClear;
rtRunClear=function(){if(!toActive())return toBaseClear();toCheckClear();};

// 一次实际发射消耗1发储弹并累计至多1次Combo；散弹、多管等不额外消耗。
const toBaseWeaponHit=weaponDamageMonster,toBaseTerrainHit=weaponDamageTerrain;
weaponDamageMonster=function(m,...args){if(toActive()&&TO.shot&&m.hp>0)TO.shot.hit=true;return toBaseWeaponHit(m,...args);};
weaponDamageTerrain=function(col,row){if(toActive()&&TO.shot&&tileData[col+','+row]?.type==='poop')TO.shot.hit=true;return toBaseTerrainHit(col,row);};
function toResetCombo(s=toState()){if(s){s.combo=0;s.lastHit=-Infinity;}}
const toBaseShoot=rtShoot;
rtShoot=function(dir,scale=1){
 if(!toActive())return toBaseShoot(dir,scale);const s=toState();if(!s||rtPaused()||RT.ammo<1)return false;const free=s.ended;
 RT.ammo--;
 if(!free&&RT.clock-s.lastHit>TO_CONFIG.combo.windowSeconds+1e-8)toResetCombo(s);
 const shot={repetitions:1,scale:scale*(!free&&s.combo>=TO_CONFIG.combo.threshold?TO_CONFIG.combo.damageMultiplier:1),shotsPerFire:1};
 player.facing=dir;player.shootTimer=.15;SFX.shoot();totalShots++;stepTestHooks.beginAction?.();
 TO.shot={hit:false};stepWeaponDamageTotals=new Map();
 let hit=false;try{fireSingleStepWeapon({...player},DIR_VEC[dir],shot);stepTestHooks.onShot?.({...player},DIR_VEC[dir],shot);hit=TO.shot.hit;}
 finally{TO.shot=null;stepWeaponDamageTotals=null;}
 if(!free){if(hit){s.combo++;s.lastHit=RT.clock;if(s.combo===TO_CONFIG.combo.threshold)toNotice('20 COMBO · 伤害×2','#ffab60');}else toResetCombo(s);}
 arenaEffects.moveCredit=arenaEffects.shootCredit=0;updateRoomCombatState();updateDoorsLocked();singleStepPickup();rtSyncPlans();
 if(!free)toCheckClear();toUpdateHUD();return true;
};
const toBaseReload=rtReload;
rtReload=function(){return toActive()?false:toBaseReload();};
const toBaseKey=rtKey;
rtKey=function(code,down){
 if(toActive()&&code.startsWith('Arrow')&&RT_DIRS[code]){RT.held.delete(code);if(down)rtShoot(RT_DIRS[code]);return;}
 return toBaseKey(code,down);
};
const toBaseMove=rtMove;
rtMove=function(dir){
 if(!toActive())return toBaseMove(dir);RT.moveReady=RT.clock;
 const result=toBaseMove(dir);if(RT.motion){RT.motion.start=RT.clock-RT_CONFIG.moveDuration;rtMoveTick();}RT.moveReady=RT.clock;return result;
};
function toRewardBreak(m){
 const s=toState();if(!s||s.ended||m._toBreakPaid)return;m._toBreakPaid=true;
 if(s.bossRoom)return;
 const amount=toCredit(TO_CONFIG.breakSeconds);toNotice('打断 +'+amount.toFixed(1)+'s');
}
const toBaseBreak=rtBreakMonster;
rtBreakMonster=function(m,state){const r=toBaseBreak(m,state);if(toActive())toRewardBreak(m);return r;};
const toBaseDamage=damageMonster;
damageMonster=function(m,amount,...args){
 if(!toActive())return toBaseDamage(m,amount,...args);const s=toState();if(!s||s.ended||m.hp<=0)return;
 const hp=m.hp,gauge=rtActiveBreakGauge(m),state=RT.plans.get(m.id),broken=state?.broken;
 // 新版并行扣生命和打断条；不沿用旧版破条免伤或1.5倍易伤。
 if(gauge)gauge.breakActive=false;if(state)state.broken=false;
 let result;try{result=toBaseDamage(m,amount,...args);}finally{if(state)state.broken=broken;if(gauge)gauge.breakActive=true;}
 const dealt=Math.max(0,hp-m.hp);
 if(gauge&&dealt>0){gauge.breakHp=Math.max(0,gauge.breakHp-dealt);if(m.hp<=0){gauge.breakActive=false;toRewardBreak(m);recordRunStat('interrupts');}else if(gauge.breakHp<=0)rtBreakMonster(m,gauge);}
 if(hp>0&&m.hp<=0&&!m.arenaDummy&&!m._toKillPaid){m._toKillPaid=true;s.kills++;toCredit(TO_CONFIG.killSeconds[toKind(m)]);rtRunDropCoin(TO_CONFIG.killCoins[toKind(m)],m.col,m.row);}
 toUpdateBossState(s);
 if(s.bossDefeated)toCheckClear();
 return result;
};
const toBaseCoins=rtRunMonsterCoin;
rtRunMonsterCoin=function(m){return toActive()?0:toBaseCoins(m);};

// 在世界真正推进之前扣自然时间；冻结或菜单暂停不会触发此入口。
const toBaseWorldTick=stepTestHooks.beforeRealtimeWorld;
stepTestHooks.beforeRealtimeWorld=function(dt){
 if(toBaseWorldTick?.(dt)===false)return false;
 const s=toState();if(!s||s.ended)return;
 s.elapsed+=dt;if(s.bossRoom)return;
 s.remaining=Math.max(0,s.remaining-dt);
 if(s.remaining<=0){toFinish('timeout');return false;}
};
// Combo跟随可操作的玩家时间，子弹时间内仍需保持命中。
const toBasePlayerTick=rtPlayerTick;
rtPlayerTick=function(dt){
 if(!toActive())return toBasePlayerTick(dt);const s=toState();if(!s)return toBasePlayerTick(dt);
 if(!s.ended){
  if(RT.clock+dt-s.lastHit>TO_CONFIG.combo.windowSeconds+1e-8)toResetCombo(s);
 }
 toBasePlayerTick(dt);if(RT_IS_ARENA)rtRunTick();toTickCoins();
 if(s===toState()&&s.ended&&!s.eventDone&&!RT_IS_ARENA)toOpenEvent();toUpdateHUD();
};
const toBasePaused=rtPaused;
rtPaused=function(){return Boolean(toActive()&&toEventDialog.open)||toBasePaused();};
function toGiveItem(id){if(!ITEMS_DB[id])return;playerInventory.push(id);itemsCollected.push(id);recalcAllStats();updateItemBar();updateUI();}
function toFinish(reason){
 const s=toState();if(!s||s.ended||gameOver)return;s.ended=true;s.reason=reason;s.combo=0;if(!s.bossRoom)s.remaining=Math.max(0,s.remaining);rtClearHeld();rtEndFreeze();
 s.queue=[];s.pending.length=0;RT.enemySpawns=[];RT.enemyMotions=[];RT.plans.clear();SINGLE_STEP.plans.clear();SINGLE_STEP.shots=[];monsters=[];RT_RUN.deferred=RT_RUN.deferred.filter(d=>d.kind!=='monster');inCombat=false;
 if(RT_IS_ARENA){toNotice(reason==='cleared'?'全部击杀 · 测试完成':'倒计时结束 · 测试完成');return;}
 toBaseClear();
 const stat=TO_CONFIG.guaranteedStats[(currentFloor.floorNum-1)%TO_CONFIG.guaranteedStats.length];s.guaranteedItem=stat;toGiveItem(stat);
 if(reason==='cleared'){rtRunDropCoin(TO_CONFIG.clearBonusCoins,player.col,player.row);spawnBossRoomItem();}
 toOpenEvent();toUpdateHUD();
}
const toBaseAdvance=rtRunAdvance;
rtRunAdvance=function(){
 if(!toActive())return toBaseAdvance();const s=toState();if(!s?.ended||rtPaused())return false;
 if(s.coinDrops.length){toNotice('金币收集中，请稍候');return false;}
 if(!s.eventDone){toOpenEvent();return false;}
 const unclaimed=itemsOnGround.some(i=>!isShopSlotCell(i.col,i.row))||RT_RUN.deferred.some(d=>d.kind==='item');
 if(unclaimed&&RT_RUN.confirmRoom!==currentRoomId){RT_RUN.confirmRoom=currentRoomId;toNotice('有未领取道具，再按G确认离开');return false;}
 rtRunBankCoins();const next=currentFloor.floorNum+1;RT_RUN.confirmRoom=null;
 if(next>Object.keys(allFloors).length)triggerVictoryScreen();else enterFloor(next);return true;
};
function toRandomItem(){const ids=Object.keys(ITEMS_DB).filter(id=>isEligibleItemDrop(id)&&!['single_step_fire_rate','realtime_magazine'].includes(id));return ids[rtRunRandom(0,ids.length-1)];}
const toEventDialog=document.createElement('dialog');toEventDialog.id='onslaught-event';toEventDialog.setAttribute('aria-label','战后随机事件');document.body.append(toEventDialog);
toEventDialog.addEventListener('cancel',e=>e.preventDefault());
function toCloseEvent(){if(toEventDialog.open)toEventDialog.close();TO.event=null;}
function toOpenEvent(){
 const s=toState();if(!s?.ended||s.eventDone||s.coinDrops.length||RT_IS_ARENA||toEventDialog.open)return;
 if(!TO.event){const kind=TO_CONFIG.events[rtRunRandom(0,TO_CONFIG.events.length-1)];TO.event={kind,items:Array.from({length:3},()=>toRandomItem()),bought:new Set()};}
 const e=TO.event,names={treasure:'宝箱房',shop:'流动商店',recovery:'休整房',curse:'诅咒祭坛'};
 toEventDialog.innerHTML='<h2>'+(s.reason==='cleared'?'全部击杀 · 额外奖励':'倒计时结束 · 战斗结算')+'</h2><p>击杀 '+s.kills+' · 累计战斗 '+s.elapsed.toFixed(1)+'秒 · 已获得'+(ITEMS_DB[s.guaranteedItem]?.name||'保底属性提升')+'</p><h3>'+names[e.kind]+'</h3><div id="onslaught-event-choices"></div>';
 const choices=toEventDialog.querySelector('#onslaught-event-choices');
 const button=(text,action,disabled=false)=>{const b=document.createElement('button');b.textContent=text;b.disabled=disabled;b.onclick=action;choices.append(b);};
 const done=()=>{s.eventDone=true;toCloseEvent();rtClearHeld();toUpdateHUD();};
 if(e.kind==='treasure')button('打开宝箱：'+ITEMS_DB[e.items[0]].name,()=>{toGiveItem(e.items[0]);done();});
 if(e.kind==='recovery')button('恢复2点生命',()=>{playerStats.hp=Math.min(playerStats.maxHp,playerStats.hp+2);updateUI();done();});
 if(e.kind==='curse'){
  button('献出1点生命，获得2件随机道具',()=>{playerStats.hp-=1;toGiveItem(e.items[0]);toGiveItem(e.items[1]);done();},playerStats.hp<=1);
  button('离开祭坛',done);
 }
 if(e.kind==='shop'){
  e.items.forEach((id,i)=>{const price=toShopPrice(id);button((e.bought.has(i)?'已购买：':'购买：')+ITEMS_DB[id].name+' · '+price+'金币\n'+ITEMS_DB[id].desc,()=>{if(e.bought.has(i)||playerResources.coins<price)return;toCoins(-price);recordRunStat('coinsSpent',price);toGiveItem(id);e.bought.add(i);toEventDialog.close();toOpenEvent();},e.bought.has(i)||playerResources.coins<price);});
  button('结束整顿 · 剩余'+playerResources.coins+'金币',done);
 }
 toEventDialog.showModal();choices.querySelector('button:not(:disabled)')?.focus();rtClearHeld();
}
const toHUD=document.createElement('div');toHUD.id='onslaught-hud';toHUD.hidden=true;
toHUD.innerHTML='<div id="onslaught-timer" role="progressbar" aria-label="本层剩余时间" aria-valuemin="0"><i></i><strong id="onslaught-time"></strong></div><div class="onslaught-timer-meta"><span id="onslaught-progress"></span><span id="onslaught-pressure"></span></div>';rtCombatTop.append(toHUD);
const toCombo=document.createElement('section');toCombo.id='onslaught-combo-panel';toCombo.hidden=true;toCombo.setAttribute('aria-label','连击');
toCombo.innerHTML='<small>COMBO</small><strong id="onslaught-combo"></strong><span id="onslaught-combo-bonus"></span><div id="onslaught-combo-timer" role="progressbar" aria-label="连击剩余时间" aria-valuemin="0" aria-valuemax="1"><i></i></div>';
function toLayout(){
 const active=toActive(),hud=document.getElementById('scrap-hud'),column=document.getElementById('main-column'),resources=document.getElementById('scrap-res'),sidebar=document.getElementById(RT_IS_ARENA?'arena-tools':'floor-map-sidebar');
 const timerParent=active?hud:rtCombatTop;if(toHUD.parentElement!==timerParent)timerParent.append(toHUD);
 const comboParent=active&&column.clientWidth<850?hud:sidebar;if(toCombo.parentElement!==comboParent)comboParent.prepend(toCombo);
 const resParent=active||column.clientWidth>=850?hud:sidebar;if(resources.parentElement!==resParent)resParent.prepend(resources);
 if(active){const layer=document.getElementById('text-overlay');layer.style.width=GAME_W*DISPLAY_SCALE+'px';layer.style.height=GAME_H*DISPLAY_SCALE+'px';layer.style.transform='scale('+(canvas.getBoundingClientRect().width/(GAME_W*DISPLAY_SCALE))+')';}
 if(!active)toCombo.hidden=true;
}
new ResizeObserver(toLayout).observe(document.getElementById('main-column'));
function toUpdateHUD(){
 const s=toState();toHUD.hidden=!toActive()||Boolean(s?.ended);rtHUD.hidden=!RT.enabled||toActive();if(!s)return;
 s.timerMax=Math.max(s.timerMax,s.remaining);
 document.getElementById('onslaught-time').textContent=s.bossRoom?'':(s.ended?(s.reason==='cleared'?'全部击杀':'时间到'):s.remaining.toFixed(1)+'s')+(RT.freeze>0?' · 冻结':'');
 const timer=document.getElementById('onslaught-timer'),ratio=s.bossRoom?0:Math.max(0,Math.min(1,s.remaining/s.timerMax));timer.hidden=Boolean(s.bossRoom);timer.firstElementChild.style.transform='scaleX('+ratio+')';
 timer.setAttribute('aria-valuenow',String(s.remaining));timer.setAttribute('aria-valuemax',String(s.timerMax));timer.classList.toggle('danger',!s.ended&&s.remaining<=10);timer.classList.toggle('frozen',RT.freeze>0);
 document.getElementById('onslaught-progress').textContent='击杀 '+s.kills+' · 已出现 '+s.spawned+'/'+s.total+' · 场上 '+monsters.filter(m=>m.hp>0&&!m.arenaDummy).length;
 toCombo.hidden=s.combo<2||s.ended;
 document.getElementById('onslaught-combo').textContent=s.combo;
 const boosted=s.combo>=TO_CONFIG.combo.threshold;toCombo.classList.toggle('active',boosted);
 document.getElementById('onslaught-combo-bonus').textContent=boosted?'伤害 ×2':TO_CONFIG.combo.threshold+'连击 · 伤害×2';
 const comboTime=Math.max(0,TO_CONFIG.combo.windowSeconds-(RT.clock-s.lastHit)),comboBar=document.getElementById('onslaught-combo-timer');comboBar.firstElementChild.style.transform='scaleX('+Math.min(1,comboTime/TO_CONFIG.combo.windowSeconds)+')';comboBar.setAttribute('aria-valuenow',String(comboTime));
 if(TO.shownCombo!==s.combo){TO.shownCombo=s.combo;if(s.combo>=2){TO.comboAnimation?.cancel();TO.comboAnimation=toCombo.animate?.([{transform:'scale(1.12)'},{transform:'scale(1)'}],{duration:150,easing:'ease-out'});}}
 document.getElementById('onslaught-pressure').textContent='弹药 '+RT.ammo+'/'+rtCapacity()+(s.bossRoom?'':(' · '+(s.elapsed<TO_CONFIG.pressureStartsAt?Math.ceil(TO_CONFIG.pressureStartsAt-s.elapsed)+'s后返时衰减':'返时效率 '+Math.round(toReturnScale(s)*100)+'%')));
}
const toBaseHUD=rtUpdateHUD;
rtUpdateHUD=function(){toBaseHUD();toUpdateHUD();};
const toBaseRecoveryStat=rtRecoveryStat;
rtRecoveryStat=function(){if(!toActive())return toBaseRecoveryStat();const e=document.getElementById('step-fire-rate');e.textContent=Number(toRecoveryRate().toFixed(2));e.parentElement.querySelector('.scrap-stat-name').textContent='回弹速度';e.title='每秒恢复'+toRecoveryRate()+'发；当前恢复间隔'+(1/toRecoveryRate()).toFixed(3)+'秒，子弹时间内恢复速度翻倍。';};
const toBaseFloorUI=updateFloorUI;
updateFloorUI=function(){const r=toBaseFloorUI();if(toActive()&&!RT_IS_ARENA){const e=document.getElementById('scrap-floor');e.textContent='限时激战 · '+(currentFloor?.floorNum||1)+'/'+Object.keys(allFloors).length;}return r;};
const toBaseScrapHUD=scrapUpdateHUD;
scrapUpdateHUD=function(){const r=toBaseScrapHUD();const turn=document.getElementById('scrap-turn');document.querySelector('.scrap-state > div').firstChild.nodeValue=toActive()?'战斗 ':'回合 ';
 if(toActive()){turn.textContent=(toState()?.elapsed||0).toFixed(1)+'s';document.getElementById('scrap-phase').textContent=RT.freeze>0?'子弹时间':toState()?.ended?'已结算':'激战中';rtRecoveryStat();
  if(!RT_IS_ARENA)document.getElementById('scrap-floor').textContent='限时激战 · '+(currentFloor?.floorNum||1)+'/'+Object.keys(allFloors).length;
 }return r;};
const toBaseBanner=showFloorBanner;
showFloorBanner=function(text,...args){return toBaseBanner(toActive()&&!RT_IS_ARENA?'限时激战 · '+(currentFloor?.floorNum||1)+'/'+Object.keys(allFloors).length:text,...args);};
const toBaseMonsterHealth=drawStepMonsterHealth;
drawStepMonsterHealth=function(m,...args){toBaseMonsterHealth(m,...args);if(!toActive()||!rtActiveBreakGauge(m)||m.aiType?.startsWith('boss_')||m.jumperVanished)return;const p=project(m.px,m.py),w=Math.min(24,CELL*.8);ctx.save();ctx.fillStyle='#402629';ctx.fillRect(p.x-w/2,p.y+CELL*.25+8,w,2);ctx.fillStyle='#ec6973';ctx.fillRect(p.x-w/2,p.y+CELL*.25+8,w*m.hp/m.maxHp,2);ctx.restore();};
const toBaseMap=drawFloorMap;
drawFloorMap=function(surface){if(!toActive())return toBaseMap(surface);const p=surface.getContext('2d');p.fillStyle='#10232a';p.fillRect(0,0,surface.width,surface.height);p.fillStyle='#ffe29b';p.font='14px Microsoft YaHei UI';p.fillText('限时激战 '+(currentFloor?.floorNum||1)+' / '+Object.keys(allFloors).length,12,24);};
const toBaseActionBar=updateActionBar;
updateActionBar=function(){if(!toActive())return toBaseActionBar();document.getElementById('action-bar').textContent='WASD走格 · 方向键按次射击 · 击杀续时 · G前进 · M地图';};
const toStyle=document.createElement('style');toStyle.textContent=`
#onslaught-hud{display:flex;flex-direction:column;gap:5px;width:100%;font-size:11px;font-variant-numeric:tabular-nums;grid-area:timer;min-width:0}#onslaught-hud[hidden],#onslaught-combo-panel[hidden]{display:none!important}
.timed-onslaught #scrap-hud,.timed-onslaught #scrap-hud.step-hud-resources{grid-template-columns:150px minmax(0,321px) minmax(90px,1fr) 72px;grid-template-areas:"health stats resources controls" "timer timer timer timer";gap:8px}.timed-onslaught #rt-combat-top,.timed-onslaught .scrap-state{display:none!important}
.timed-onslaught #scrap-hud #scrap-res{grid-area:resources;display:flex;align-self:stretch;min-width:0}.timed-onslaught #scrap-res>span{width:100%;font-size:24px;color:#ffdd83;min-height:64px}.timed-onslaught #scrap-res img{width:22px;height:25px}
#onslaught-timer{height:38px;position:relative;border:1px solid #967439;border-radius:4px;overflow:hidden;background:#152b32;box-shadow:inset 0 0 9px #0007}#onslaught-timer i{position:absolute;inset:0;background:linear-gradient(90deg,#937034,#dba84d);transform-origin:left center;will-change:transform}#onslaught-time{position:absolute;inset:0;display:grid;place-items:center;font-size:25px;color:#fff3cb;text-shadow:0 1px 3px #000,0 0 6px #000}#onslaught-timer.danger i{background:linear-gradient(90deg,#a23d37,#ee6950)}#onslaught-timer.frozen i{background:linear-gradient(90deg,#286b89,#65ccdb)}
.onslaught-timer-meta{display:flex;justify-content:space-between;gap:8px;color:#a8c3ca;flex-wrap:wrap}
#onslaught-combo-panel{box-sizing:border-box;grid-area:combo;padding:14px 10px;text-align:center;pointer-events:none;border:1px solid #8d774e;border-radius:6px;background:linear-gradient(145deg,#20383d,#11252d);color:#f9dea0;font-variant-numeric:tabular-nums;margin-bottom:12px}#onslaught-combo-panel small{display:block;font-size:12px;letter-spacing:3px}#onslaught-combo{display:block;font-size:54px;font-weight:900;line-height:1.1;text-shadow:0 2px 8px #000}#onslaught-combo-bonus{display:block;font-size:11px;margin:4px 0 8px;color:#b8c9ca}#onslaught-combo-panel.active{border-color:#ffa64a;color:#ffb761;box-shadow:0 0 18px #ed882633}#onslaught-combo-panel.active #onslaught-combo-bonus{color:#ffd38b}
#onslaught-combo-timer{position:relative;height:5px;background:#07171f;overflow:hidden;border-radius:2px}#onslaught-combo-timer i{position:absolute;inset:0;background:#e8c678;transform-origin:left center;will-change:transform}#onslaught-combo-panel.active i{background:#ffad5a}
@container(max-width:850px){.timed-onslaught #scrap-hud,.timed-onslaught #scrap-hud.step-hud-resources{grid-template-columns:minmax(0,1fr) 110px 72px;grid-template-rows:88px 64px auto;grid-template-areas:"health combo controls" "stats stats resources" "timer timer timer"}.timed-onslaught .scrap-stats{grid-template-columns:repeat(5,minmax(0,1fr));width:min(100%,321px)}#scrap-hud #onslaught-combo-panel{padding:5px;margin:0}#scrap-hud #onslaught-combo{font-size:34px}#scrap-hud #onslaught-combo-panel small{font-size:10px}#scrap-hud #onslaught-combo-bonus{font-size:10px;margin:1px 0 4px}#scrap-hud #onslaught-combo-timer{height:4px}}
@container(max-width:850px){.timed-onslaught #scrap-res>span{font-size:21px}.timed-onslaught #scrap-res img{width:18px;height:21px}}
@container(max-width:520px){.timed-onslaught #scrap-hud,.timed-onslaught #scrap-hud.step-hud-resources{grid-template-columns:minmax(0,1fr) 88px 66px}.timed-onslaught #scrap-res>span{font-size:19px}.onslaught-timer-meta{font-size:10px}}
#onslaught-event{background:#142b34;color:#e4f5ee;border:2px solid #d4ad62;border-radius:8px;max-width:min(540px,85vw);font-family:inherit}#onslaught-event::backdrop{background:#07151bd9}#onslaught-event-choices{display:flex;flex-direction:column;gap:10px}#onslaught-event button{padding:12px;color:#f5e4b9;background:#264652;border:1px solid #71818a;border-radius:4px;font:inherit;cursor:pointer;white-space:pre-line}#onslaught-event button:disabled{opacity:.45;cursor:default}
#onslaught-event{position:fixed;inset:0;margin:auto;padding:22px;box-sizing:border-box;width:min(540px,calc(100vw - 48px));max-height:calc(100vh - 48px);overflow:auto}#onslaught-event h2{font-size:22px;margin:0 0 12px}#onslaught-event h3{margin:12px 0}#onslaught-event p{line-height:1.6;margin-bottom:12px}
.custom-arena-page:not(.timed-onslaught) #onslaught-arena-options{display:none}#onslaught-total{width:65px}
`;document.head.append(toStyle);
const toMode=document.getElementById('rt-mode');toMode.prepend(new Option(TO_CONFIG.name,TO_CONFIG.id));toMode.value=COUNTER_STEP.enabled?'counter':TO.enabled?'onslaught':RT.enabled?'realtime':'interrupt';
toMode.onchange=e=>toSetMode(e.target.value);
const toBaseStart=startGameFromMenu;
startGameFromMenu=function(){if(!RT_IS_ARENA)toSetMode(toMode.value);const r=toBaseStart();if(toActive())toResetAmmo();toCatalog();return r;};
const toBaseReset=resetGameToFloor1;
resetGameToFloor1=function(...args){TO.room=null;toCloseEvent();const r=toBaseReset(...args);if(toActive())toResetAmmo();return r;};
const toBasePoll=rtPollGamepad;
rtPollGamepad=function(){
 if(!toActive()||!toEventDialog.open)return toBasePoll();
 const pad=Array.from(navigator.getGamepads?.()||[]).find(Boolean);if(!pad)return;const next=new Set();for(const [b,k]of [[0,'accept'],[12,'up'],[13,'down']])if(pad.buttons[b]?.pressed)next.add(k);
 const buttons=[...toEventDialog.querySelectorAll('button:not(:disabled)')];let index=Math.max(0,buttons.indexOf(document.activeElement));
 for(const k of next)if(!RT.padHeld.has(k)){if(k==='accept')buttons[index]?.click();else{index=(index+(k==='down'?1:buttons.length-1))%buttons.length;buttons[index]?.focus();}}RT.padHeld=next;
};
if(RT_IS_ARENA){
 arenaControl('rules').append(new Option(TO_CONFIG.name,TO_CONFIG.id));
 const label=document.createElement('label');label.innerHTML='限时版补怪 <input id="onslaught-stream" type="checkbox" checked> 总量 <input id="onslaught-total" type="number" min="1" max="200" value="48">';arenaControl('rules').parentElement.after(label);label.id='onslaught-arena-options';
 const toBaseArenaLoad=arenaLoad;
 arenaLoad=function(...args){TO.room=null;toCloseEvent();const r=toBaseArenaLoad(...args);if(!toActive())return r;
  RT.gun='pistol';toResetAmmo();
  if(!monsters.some(m=>m.aiType?.startsWith('boss_'))){
   for(let c=0;c<COLS;c++)if(c<2||c>10)for(let r=0;r<ROWS;r++)currentRoomGrid[c][r]=TILE.BOUNDARY;
   if(player.col<2||player.col>10){Object.assign(player,{col:6,row:5});const p=gridToPixel(6,5);player.px=p.x;player.py=p.y;}
   for(const m of monsters)if(m.col<2||m.col+(m.size||1)>11){const cell=rtFindSpawnCell(6,3,{size:m.size||1,ignoreMonster:m,allowResources:true});if(cell){Object.assign(m,cell);rtAlignMonster(m);}}
   for(const object of [...itemsOnGround,...resourcesOnGround])if(object.col<2||object.col>10){const cell=rtFindSpawnCell(6,3);if(cell){Object.assign(object,cell);const p=gridToPixel(cell.col,cell.row);object.px=p.x;object.py=p.y;}}
   initTileData();RT.plans.clear();SINGLE_STEP.plans.clear();rtSyncPlans();
  }
  const live=monsters.filter(m=>!m.arenaDummy),roster=live.length?live.map(m=>m.cfgId):['step_fixed','step_fighter'];
  const stream=document.getElementById('onslaught-stream').checked,total=stream?Math.max(live.length,Math.min(200,Math.max(1,Number(document.getElementById('onslaught-total').value)||48))):live.length;
  const boss=live.some(m=>m.aiType?.startsWith('boss_'));
  TO.room=toMakeState(roster,total,live.length,stream?toMixedQueue(boss?[]:roster,total-live.length):[]);TO.room.practice=!stream&&!live.length;toQueue(Math.max(0,TO_CONFIG.stream.initialCount-live.length));TO.room.spawnInterval=toSpawnInterval();TO.room.nextSpawn=RT.world+TO.room.spawnInterval;toCatalog();toUpdateHUD();return r;
 };
 for(const id of ['onslaught-stream','onslaught-total'])document.getElementById(id).onchange=()=>arenaLoad(arena.editing);
}
const toBaseRender=render;
render=function(){toBaseRender();if(!toActive())return;ctx.save();
 for(const coin of toState()?.coinDrops||[]){const age=RT.clock-coin.born,t=Math.max(0,Math.min(1,(age-TO_CONFIG.coinGroundSeconds)/TO_CONFIG.coinFlightSeconds)),from=project(coin.px,coin.py),target=project(player.px,player.py),ease=t*t*(3-2*t);rtRunDrawCoin(coin,{x:from.x+(target.x-from.x)*ease,y:from.y+(target.y-from.y)*ease-Math.sin(t*Math.PI)*14});}
 if(!RT_IS_ARENA){ctx.restore();return;}
 for(let c=0;c<COLS;c++)for(let r=0;r<ROWS;r++)if(currentRoomGrid?.[c]?.[r]===TILE.BOUNDARY){const q=cellRect(c,r);ctx.fillStyle='#101a21';ctx.fillRect(q.xL,q.yT,q.w+.5,q.h+.5);}
 for(const e of toState()?.pending||[]){if(!e.cell||RT.world<e.start)continue;const q=cellRect(e.cell.col,e.cell.row),size=MONSTER_DB[e.id]?.size||1;ctx.strokeStyle='#ff5555';ctx.strokeRect(q.xL+1,q.yT+1,CELL*size-2,CELL*size-2);ctx.fillStyle='#ff5555';ctx.font='bold 14px Microsoft YaHei UI';ctx.fillText('!',q.cx,q.cy);}
 ctx.restore();
};
toCatalog();
