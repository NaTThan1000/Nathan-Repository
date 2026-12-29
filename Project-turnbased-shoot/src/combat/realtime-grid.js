// 即时走格适配层。仅 realtime 模式运行；旧版调度、配置和测试入口继续保留。
const RT={enabled:!RT_IS_ARENA&&!COUNTER_STEP.enabled&&STEP_INITIAL_RULES!=='interrupt',
 gun:'magazine',clock:0,world:0,nextBeat:RT_CONFIG.beatSeconds,freeze:0,moveReady:0,
 ammo:RT_CONFIG.magazine,reload:0,reloadFailed:false,recharge:0,charge:0,pistolCharge:1,held:new Set(),motion:null,enemyMotions:[],traces:[],
 plans:new Map(),room:null,lastFrame:null,padHeld:new Set(),healthUntil:0};
const RT_DIRS={KeyW:'up',KeyA:'left',KeyS:'down',KeyD:'right',ArrowUp:'up',ArrowLeft:'left',ArrowDown:'down',ArrowRight:'right'};
const rtOriginalDescriptions=new Map();
let rtOriginalReloadItem=null;
const rtRemovedPipes=new Map();
const rtLegacy={reset:singleStepReset,input:singleStepInputAction,act:singleStepAct,loop:gameLoop,move:updateMove,
 animate:animateMonsters,overlay:drawDangerOverlay,preview:singleStepAttackPreview,paused:stepEnemiesPaused,
 resolve:singleStepResolvePlan,displace:singleStepDisplaceMonster,direct:stepTestHooks.onDirectWeaponHit,
 extra:stepTestHooks.consumeExtra,damage:damagePlayer,ui:updateUI,chargeRing:stepDrawChargeRing,
 start:startGameFromMenu,help:updateStepCombatHelp,fire:fireSingleStepWeapon};
function rtCapacity(){return (RT.gun==='charge'?RT_CONFIG.chargeCapacity:RT_CONFIG.magazine)+playerInventory.reduce((n,id)=>n+(ITEMS_DB[id]?.realtimeMagazineBonus||0),0);}
function rtRecoverySpeed(){return 1+playerInventory.reduce((n,id)=>n+(ITEMS_DB[id]?.realtimeReloadBonus||0),0);}
function rtPaused(){return !gameStarted||gameOver||worldMapOpen||transition?.active||floorFadeBusy||stepSettings.open||stepHistoryDialog.open||document.hidden||!document.hasFocus()||document.getElementById('help-modal').classList.contains('open')||document.body.classList.contains('arena-editing');}
function rtCatalog(){
 for(const id of ['trial_weapon_burstCharge','trial_weapon_heavyCharge']){
  if(RT.enabled&&ITEMS_DB[id]){rtRemovedPipes.set(id,cloneHistoryValue(ITEMS_DB[id]));delete ITEMS_DB[id];}
  else if(!RT.enabled&&rtRemovedPipes.has(id))ITEMS_DB[id]=cloneHistoryValue(rtRemovedPipes.get(id));
 }
 const upgrade=ITEMS_DB.single_step_fire_rate;
 if(upgrade){
  if(!rtOriginalReloadItem)rtOriginalReloadItem=cloneHistoryValue(upgrade);
  if(RT.enabled){upgrade.name='装填速度+';upgrade.effects={};upgrade.realtimeReloadBonus=RT_CONFIG.reloadSpeedBonus;}
  else {Object.assign(upgrade,cloneHistoryValue(rtOriginalReloadItem));delete upgrade.realtimeReloadBonus;}
 }
 const id='realtime_magazine';
 if(RT.enabled){ITEMS_DB[id]={id,name:'容量+',desc:'弹匣／回充容量 +1；蓄力枪最多可多蓄一圈。',quality:'common',stackable:true,icon:'▣',effects:{},specials:[],price:15,realtimeMagazineBonus:1};if(!ITEM_POOL_ALL.includes(id))ITEM_POOL_ALL.push(id);}
 else {delete ITEMS_DB[id];const i=ITEM_POOL_ALL.indexOf(id);if(i>=0)ITEM_POOL_ALL.splice(i,1);}
 _rebuildItemPools();
 for(const [id,item]of Object.entries(ITEMS_DB)){
  if(!rtOriginalDescriptions.has(id))rtOriginalDescriptions.set(id,item.desc);
  if(!RT.enabled){item.desc=rtOriginalDescriptions.get(id);continue;}
  if(id==='single_step_fire_rate')item.desc='装填效率 +'+(RT_CONFIG.reloadSpeedBonus*100)+'%，同比加快换弹、回充和蓄力；不限制按键射击频率。';
  if(item.agilityBonus)item.desc='子弹时间持续时间 +1秒，可叠加。';
  if(['killMove','killShot'].includes(item.weaponTrial?.effect))item.desc='即时走格版暂不启用额外移动／额外射击效果；旧版保留。';
 }
}
const rtTrialPassive=trialPassive;
const rtLoadItems=loadItemDB;
loadItemDB=async function(...args){const result=await rtLoadItems(...args);rtCatalog();return result;};
trialPassive=function(effect){return RT.enabled&&['killMove','killShot'].includes(effect)?false:rtTrialPassive(effect);};
function rtSetMode(enabled){RT.enabled=enabled;rtCatalog();if(ITEMS_DB.single_step_fire_rate)recalcAllStats();document.body.classList.toggle('realtime-grid',enabled);rtClearHeld();updateStepCombatHelp(stepAttackVariantsEnabled);rtHUD.hidden=!enabled;
 const value=document.getElementById('step-fire-rate');value.parentElement.querySelector('.scrap-stat-name').textContent=enabled?'装填速度':'射速';if(enabled)rtRecoveryStat();}
function rtRecoveryStat(){document.getElementById('step-fire-rate').textContent=Math.round(rtRecoverySpeed()*100)+'%';}
updateUI=function(){const result=rtLegacy.ui();if(RT.enabled)rtRecoveryStat();return result;};
function rtClearHeld(){RT.held.clear();RT.padHeld.clear();}
function rtNewRoom(){RT.room=currentRoomId;RT.world=0;RT.nextBeat=RT_CONFIG.beatSeconds;RT.plans.clear();RT.enemyMotions=[];RT.traces=[];RT.motion=null;RT.freeze=RT.freezeLead=0;stepTimeFx.precise=null;rtSyncPlans();}
singleStepReset=function(){
 COUNTER_STEP.bullets.length=0;
 COUNTER_STEP.parryWait=0;
 COUNTER_STEP.dodgeStart=null;
 const charge=RT.charge;rtLegacy.reset();if(!RT.enabled)return;
 if(RT.room!==currentRoomId)rtNewRoom();else {RT.plans.clear();rtSyncPlans();}
 RT.charge=charge;SINGLE_STEP.bonus=0;arenaEffects.moveCredit=arenaEffects.shootCredit=0;
};
function rtPlanDuration(p){
 if(Number.isFinite(p.windupSeconds))return p.windupSeconds;
 if(!singleStepIsAttackPlan(p))return RT_CONFIG.beatSeconds;
 if(p.attackColor==='red')return RT_CONFIG.redWindupSeconds;
 if(p.attackColor!=='yellow'||!p.cells?.length)return RT_CONFIG.beatSeconds;
 const span=Math.max(Math.max(...p.cells.map(c=>c.col))-Math.min(...p.cells.map(c=>c.col))+1,Math.max(...p.cells.map(c=>c.row))-Math.min(...p.cells.map(c=>c.row))+1);
 return Math.min(RT_CONFIG.yellowWindupMaxSeconds,RT_CONFIG.yellowWindupMinSeconds+(span-1)*RT_CONFIG.yellowWindupPerCellSeconds);
}
function rtPlanState(plan,start,m){
 const capacity=plan.attackColor==='yellow'&&singleStepIsAttackPlan(plan)?plan.breakCapacity??RT_CONFIG.breakGauge.targets[m?.cfgId]??RT_CONFIG.breakGauge.targets[m?.aiType]??RT_CONFIG.breakGauge.targets['*']:0;
 return {plan,start,due:start+(capacity>0&&!Number.isFinite(plan.windupSeconds)?RT_CONFIG.breakGauge.windupSeconds:rtPlanDuration(plan)),early:false,...(capacity>0?{breakMax:capacity,breakHp:capacity,breakActive:true}:{})};
}
function rtSyncPlans(){
 for(const id of RT.plans.keys())if(!monsters.some(m=>m.id===id&&m.hp>0))RT.plans.delete(id);
 if(RT.freeze>0)return;
 singleStepPlan();
 for(const m of monsters){rtRefreshMovePlan(m);const plan=SINGLE_STEP.plans.get(m.id);if(!plan||m.hp<=0)continue;
  if(RT.plans.get(m.id)?.until&&plan.type==='interrupted')continue;
  if(RT.plans.get(m.id)?.plan!==plan){const start=m._rtNextAt??RT.world;delete m._rtNextAt;RT.plans.set(m.id,rtPlanState(plan,start,m));}
  const state=RT.plans.get(m.id);
  if(!state.until&&!state.early&&['chase','wander','legacy-move'].includes(plan.type)&&!RT.enemyMotions.some(x=>x.m===m&&singleStepIsAttackPlan(x.p))){
   const attack=plan._rtFear?null:stepEnemyAttackPlan(m,player);
   if(attack){
    // 已起步的默认移动也按当前实际占格停止，不允许旧移动回调覆盖新的攻击。
    RT.enemyMotions=RT.enemyMotions.filter(x=>x.m!==m);const q=gridToPixel(m.col,m.row);m.px=q.x;m.py=q.y;delete m._stepJump;
    SINGLE_STEP.plans.set(m.id,attack);RT.plans.set(m.id,rtPlanState(attack,RT.world,m));
   }
  }
 }
}
function rtFearPlan(m){
 const distance=p=>Math.abs(p.col-player.col)+Math.abs(p.row-player.row);
 const choices=STEP_CARDINAL.map(([dx,dy])=>({col:m.col+dx,row:m.row+dy})).filter(p=>arenaCanMoveMonster(m,p.col,p.row)&&distance(p)>distance(m));
 const to=singleStepPick(choices);return {type:'wander',cells:[],path:to?[to]:[],_rtFear:true};
}
function rtMovePlanLegal(m,p){return p.path?.length&&p.path.every(c=>(c.col!==m.col||c.row!==m.row)&&arenaCanMoveMonster(m,c.col,c.row));}
function rtRefreshMovePlan(m){
 const p=SINGLE_STEP.plans.get(m.id),state=RT.plans.get(m.id);
 if(!p||m.hp<=0||RT.enemyMotions.some(x=>x.m===m)||!['wander','chase','legacy-move'].includes(p.type)&&!p._rtBlocked)return;
 const fear=arenaStatusActive(m,'fear');let next;
 if(fear){const distance=c=>Math.abs(c.col-player.col)+Math.abs(c.row-player.row);if(!p._rtFear||p.path?.length&&(!rtMovePlanLegal(m,p)||distance(p.path.at(-1))<=distance(m))||!p.path?.length)next=rtFearPlan(m);}
 else if(p._rtFear||p._rtBlocked||p.path?.length&&!rtMovePlanLegal(m,p)){
  next=stepEnemyPlan(m,p.type==='chase');
  if(!singleStepIsAttackPlan(next)&&!rtMovePlanLegal(m,next))next={type:'wait',cells:[],_rtBlocked:true};
  if(p._rtBlocked&&next._rtBlocked)return;
 }
 if(!next)return;SINGLE_STEP.plans.set(m.id,next);
 if(state&&!singleStepIsAttackPlan(next))state.plan=next;
}
function rtNext(m,p,at=RT.world){
 SINGLE_STEP.plans.delete(m.id);RT.plans.delete(m.id);
 if(m.hp<=0||!monsters.includes(m))return;
 m._rtNextAt=at;
 const next=stepTestHooks.nextEnemyPlan?.(m,p);
 if(next)SINGLE_STEP.plans.set(m.id,next);
 else if(singleStepRecovery(m,p))SINGLE_STEP.plans.set(m.id,{type:'recover',cells:[]});
 singleStepPlan();
}
singleStepResolvePlan=function(m,p,options){
 const result=rtLegacy.resolve(m,p,options);
 if(RT.enabled&&result.type==='wait')return result;
 if(!RT.enabled||!p.cells?.length||['chase','wander','legacy-move'].includes(p.type))return result;
 // 攻击预告保持已锁定的绝对格子，位移不重新朝玩家瞄准。
 return {...result,cells:p.cells,path:p.path};
};
singleStepDisplaceMonster=function(m,col,row){
 if(!RT.enabled)return rtLegacy.displace(m,col,row);
 const dx=col-m.col,dy=row-m.row;if(!dx&&!dy)return;
 const p=SINGLE_STEP.plans.get(m.id),state=RT.plans.get(m.id);
 rtLegacy.displace(m,col,row);
 const shifted=p&&singleStepIsAttackPlan(p)?rtRebuildLongAttack(m,rtShiftAttackPlan(p,dx,dy)):SINGLE_STEP.plans.get(m.id);
 if(shifted){SINGLE_STEP.plans.set(m.id,shifted);if(state)state.plan=shifted;}
 RT.enemyMotions=RT.enemyMotions.filter(x=>x.m!==m);rtAlignMonster(m);
};
function rtShiftAttackPlan(plan,dx,dy){
 const shifted={...plan},cell=p=>p&&({...p,col:p.col+dx,row:p.row+dy});
 for(const key of ['cells','attackCells','path'])if(plan[key])shifted[key]=plan[key].map(cell).filter(p=>p.col>=0&&p.row>=0&&p.col<COLS&&p.row<ROWS);
 for(const key of ['origin','from','to'])if(plan[key])shifted[key]=cell(plan[key]);
 if(plan.sequence)shifted.sequence={...plan.sequence,phases:plan.sequence.phases.map(p=>rtShiftAttackPlan(p,dx,dy))};
 return shifted;
}
function rtRebuildLongAttack(m,p){
 if(['long-shot','long-charge'].includes(p.shape)){
  p={...p,origin:{col:m.col,row:m.row},cells:stepVariantShape(m,p.dir,p.shape)};
  if(p.shape==='long-charge')p.path=p.cells;
 }else if(p.stage==='beam'&&p.dir){
  const cells=[],d=p.dir;
  for(let lane=0;lane<2;lane++)for(let n=1;n<Math.max(COLS,ROWS);n++){
   const col=d.dx?(d.dx>0?m.col+1+n:m.col-n):m.col+lane,row=d.dy?(d.dy>0?m.row+1+n:m.row-n):m.row+lane;
   if(col<0||row<0||col>=COLS||row>=ROWS)break;cells.push({col,row});
  }p={...p,cells};
 }
 if(p.sequence)p={...p,sequence:{...p.sequence,phases:p.sequence.phases.map(phase=>rtRebuildLongAttack(m,phase))}};
 return p;
}
function rtEndFreeze(){RT.freeze=RT.freezeLead=0;stepSetTimeEffect(false);}
function rtAlignMonster(m){const p=gridToPixel(m.col,m.row);m.px=p.x;m.py=p.y;m._visualPath=[];delete m._stepJump;m.jumpAnimTimer=0;delete m.jumpFrom;delete m.jumpTo;if(m.hp>0&&typeof rtRehomeGroundObjects==='function')rtRehomeGroundObjects(m);}
function rtAlignFrozenWorld(){
 for(const motion of [...RT.enemyMotions]){
  if(motion.applied)RT.enemyMotions.splice(RT.enemyMotions.indexOf(motion),1);
  else {motion.from={col:motion.m.col,row:motion.m.row};motion.start=RT.world;}
 }
 for(const m of monsters)rtAlignMonster(m);
}
function rtApply(m,p){
 if(m.hp<=0||!monsters.includes(m))return;
 SINGLE_STEP.damaged=false;
 singleStepApplyPlan(m,p);
 // 旧动画队列转为固定时长的即时表现。
 rtAlignMonster(m);
 updateRoomCombatState();updateDoorsLocked();
}
function rtExecute(m,p,after){
 const to=p.path?.at(-1)||p.to||(p.type==='charge'||p.shape==='long-charge'?p.cells?.at(-1):p.shape==='teleport'?p.cells?.[0]:null);
 if(to&&(to.col!==m.col||to.row!==m.row||p.forceMotion)&&!m.arenaDummy){
  RT.enemyMotions.push({m,p,from:{col:m.col,row:m.row},to:{...to},start:RT.world,applied:false,after,jump:p.jump||['jump','slam'].includes(p.stage)});
 }else {rtApply(m,p);after?.();}
}
function rtBeat(){
 SINGLE_STEP.step++;turnState.turnNumber=SINGLE_STEP.step;
 tickBombCountdown();tickWeaponPoison();stepTestHooks.beforeEnemies?.();
 SINGLE_STEP.spikeTurn=(SINGLE_STEP.spikeTurn+1)%STEP_SPIKE_CYCLE.length;
 if(!trialPassive('boots'))checkSpikeUnderPlayer();
 rtEnemyTick();
}
function rtEnemyTick(){
 if(RT.freeze>0)return;
 if(typeof rtEnemyActionTick==='function')rtEnemyActionTick();
 for(const m of [...monsters]){
  const state=RT.plans.get(m.id);if(!state||m.arenaDummy||m.hp<=0)continue;
  if(state.until>RT.world)continue;
  if(state.until){m._rtNextAt=state.until;SINGLE_STEP.plans.delete(m.id);RT.plans.delete(m.id);singleStepPlan();continue;}
  if(RT.world+1e-8<state.due||RT.enemyMotions.some(x=>x.m===m))continue;
  const p=singleStepResolvePlan(m,state.plan);
  if(state.early)rtNext(m,state.plan,state.due);
  else {state.breakActive=false;rtExecute(m,p,()=>rtNext(m,state.plan,state.due));}
  if(m.hp>0&&!m.movementTags?.includes('飞行')&&singleStepFootprint(m).some(c=>singleStepSpikeAt(c.col,c.row)==='extended'))damageMonster(m,5);
 }
 rtSyncPlans();
}
stepTestHooks.onDirectWeaponHit=function(m,at,dir){
 if(!RT.enabled)return rtLegacy.direct?.(m,at,dir);
 // 即时版统一由伤害入口扣打断条；普通黄招不再一击打断。
};
function rtBreakMonster(m,state){
 state.breakHp=0;state.breakActive=false;state.broken=true;
 state.until=RT.world+RT_CONFIG.breakGauge.stunSeconds;state.interruptedAt=RT.world;
 delete m.arenaDelayedMove;
 SINGLE_STEP.plans.set(m.id,{type:'interrupted',cells:[]});
 recordRunStat('interrupts');damageNumbers.push({x:m.px,y:m.py-12,text:'打断',life:.65,maxLife:.65,vx:0,vy:-14,color:'#ffe382'});
}
function rtDodge(old,healthBefore=playerStats.hp+playerResources.blueHearts){
 if(RT.freeze>0)return;
 const avoided=[],shots=SINGLE_STEP.shots.length;
 for(const m of [...monsters]){const s=RT.plans.get(m.id),p=s?.plan;
  if(m.hp<=0||!s||s.early||s.until||p.attackColor!=='red'||!singleStepIsAttackPlan(p)||!rtRedDodgeWindow(s))continue;
  if(p.cells.some(c=>stepVariantCellMatches(c,old))&&!p.cells.some(c=>stepVariantCellMatches(c,player))){s.early=true;rtApply(m,p);avoided.push(m);}
 }
 if(!avoided.length)return;
 if(playerStats.hp+playerResources.blueHearts<healthBefore||gameOver)return;
 // 触发攻击的表现先完成，不能和其余敌方弹体一起暂停。
 const triggerShots=SINGLE_STEP.shots.slice(shots);for(const shot of triggerShots)shot._rtDodgeVisual=true;
 for(const m of avoided)if(m._stepAction)m._stepAction._rtDodgeVisual=true;
 RT.freeze=RT_CONFIG.bulletTimeSeconds+playerInventory.reduce((n,id)=>n+(ITEMS_DB[id]?.agilityBonus||0)*RT_CONFIG.agilitySeconds,0);
 RT.freezeLead=Math.max(RT_CONFIG.projectileVisualSeconds,...triggerShots.map(s=>s.travel/1000));
 stepSetTimeEffect(false);
 stepBeginPreciseDodge(old,{col:player.col,row:player.row});
 RT.freezeMax=RT.freeze;rtAlignFrozenWorld();
 recordRunStat('bulletTime');stepTestHooks.onDodge?.(old,avoided);
 // 反杀时间会在回调中同步击杀最后一个敌人，禁止在清房后重新打开冻结效果。
 if(!hasMonstersAlive())rtEndFreeze();
}
function rtMove(dir){
 if(RT.clock<RT.moveReady||RT.motion)return false;
 if(tryWalkIntoDoor(player.col,player.row,dir)){RT.moveReady=RT.clock+RT_CONFIG.moveCooldown;return true;}
 const v=DIR_VEC[dir],from={col:player.col,row:player.row},to={col:from.col+v.dx,row:from.row+v.dy};
 if(trialPassive('jet')&&currentRoomGrid[to.col]?.[to.row]===TILE.PIT&&currentRoomGrid[to.col+v.dx]?.[to.row+v.dy]===TILE.FLOOR){to.col+=v.dx;to.row+=v.dy;}
 if(isWall(to.col,to.row))return false;
 const m=monsters.find(m=>m.hp>0&&isInMonsterFootprint(m,to.col,to.row));
 if(m&&!singleStepPlayerPushTarget(m,to.col,to.row,from,v))return false;
 RT.motion={from,to,dir,start:RT.clock,applied:false};RT.moveReady=RT.clock+RT_CONFIG.moveCooldown;player.facing=dir;return true;
}
function rtMoveTick(){
 const motion=RT.motion;if(!motion)return;
 const t=Math.min(1,(RT.clock-motion.start)/RT_CONFIG.moveDuration);
 if(t>=.5&&!motion.applied){
  motion.applied=true;const {from,to,dir}=motion,v=DIR_VEC[dir];
  const healthBefore=playerStats.hp+playerResources.blueHearts;
  const m=monsters.find(m=>m.hp>0&&isInMonsterFootprint(m,to.col,to.row));
  if(isWall(to.col,to.row)||(m&&!singleStepPlayerPushTarget(m,to.col,to.row,from,v))){RT.motion=null;const q=gridToPixel(player.col,player.row);player.px=q.x;player.py=q.y;return;}
  if(m){const pushed=singleStepPlayerPushTarget(m,to.col,to.row,from,v);singleStepDisplaceMonster(m,pushed.col,pushed.row);damagePlayer(1,m.id);}
  Object.assign(player,to);stepTestHooks.onMove?.(from,v);arenaEffects.moveCredit=arenaEffects.shootCredit=0;
  const bomb=bombs.find(b=>b.roomId===currentRoomId&&b.col===to.col&&b.row===to.row);if(bomb)pushBomb(bomb,v.dx,v.dy);
  if(!trialPassive('boots'))checkSpikeUnderPlayer();rtDodge(from,healthBefore);singleStepPickup();
  const room=currentFloor?.rooms.find(r=>r.id===currentRoomId);if(room?.bossLadderPending)placeBossLadder(room);
  if(currentRoomGrid[player.col]?.[player.row]===TILE.LADDER){if(typeof rtRunActive==='function'&&rtRunActive()){rtRunAdvance();return;}const next=currentFloor.floorNum+1;if(next>Object.keys(FLOOR_CONFIG).length)triggerVictoryScreen();else enterFloor(next);return;}
 }
 const a=gridToPixel(motion.from.col,motion.from.row),b=gridToPixel(motion.to.col,motion.to.row);
 player.px=a.x+(b.x-a.x)*t;player.py=a.y+(b.y-a.y)*t;player.targetPx=null;player.targetPy=null;
 if(t>=1)RT.motion=null;
}
function rtReloadWindow(){
 const half=Math.min(.49,RT_CONFIG.activeReloadWindowSeconds*rtRecoverySpeed()/RT_CONFIG.reloadSeconds/2);
 return {start:.5-half,end:.5+half};
}
function rtReload(){
 if(RT.gun!=='magazine')return false;
 if(RT.reload>0){
  if(RT.reloadFailed)return false;
  const progress=rtReloadProgress(),window=rtReloadWindow();
  if(progress+1e-9>=window.start&&progress-1e-9<=window.end){RT.reload=0;RT.ammo=rtCapacity();return true;}
  RT.reloadFailed=true;return false;
 }
 if(RT.ammo>=rtCapacity())return false;
 RT.reload=RT_CONFIG.reloadSeconds;RT.reloadFailed=false;return true;
}
function rtShoot(dir,scale=1){
 if(RT.gun==='pistol' ? RT.pistolCharge<1-1e-8 : RT.reload||RT.gun!=='charge'&&RT.ammo<1)return false;
 const shot={repetitions:1,scale,shotsPerFire:1};
 if(RT.gun==='pistol')RT.pistolCharge=0;
 else if(RT.gun!=='charge')RT.ammo--;
 player.facing=dir;player.shootTimer=.15;SFX.shoot();totalShots++;stepTestHooks.beginAction?.();
 stepWeaponDamageTotals=new Map();
 try{fireSingleStepWeapon({...player},DIR_VEC[dir],shot);stepTestHooks.onShot?.({...player},DIR_VEC[dir],shot);}finally{stepWeaponDamageTotals=null;}
 arenaEffects.moveCredit=arenaEffects.shootCredit=0;
 if(RT.ammo===0&&RT.gun==='magazine')rtReload();
 updateRoomCombatState();updateDoorsLocked();singleStepPickup();rtSyncPlans();return true;
}
singleStepInputAction=function(type,dir){if(!RT.enabled)return rtLegacy.input(type,dir);if(rtPaused())return false;
 if(type==='move')return rtMove(dir);
 if(type==='shoot')return RT.gun==='charge'?false:rtShoot(dir);
 if(type==='bomb'){const handled=stepTestHooks.bombAction?.(dir);if(handled!==undefined)return handled;if(playerResources.bombs<=0)return false;placeBomb(player.col,player.row);return true;}
 return false;
};
// 移动附带射击等旧道具也使用每次指令一批弹体，不再把射速当作出弹数量。
fireSingleStepWeapon=function(origin,dir,shot){return rtLegacy.fire(origin,dir,RT.enabled||COUNTER_STEP.enabled?{...shot,shotsPerFire:1}:shot);};
stepTestHooks.consumeExtra=function(type){return RT.enabled?false:rtLegacy.extra?.(type);};
stepEnemiesPaused=function(){return RT.enabled?RT.freeze>0:rtLegacy.paused();};
singleStepAttackPreview=function(m,options={}){if(!RT.enabled)return rtLegacy.preview(m,options);const s=RT.plans.get(m.id);if(!s||s.until||s.early||RT.freeze>0&&!options.ignorePause)return null;return rtLegacy.preview(m,options);};
damagePlayer=function(amount,id){
 const before=playerStats.hp+playerResources.blueHearts;rtLegacy.damage(amount,id);
 if(RT.enabled&&playerStats.hp+playerResources.blueHearts<before){rtEndFreeze();RT.healthUntil=RT.clock+player.invincibleSteps*RT_CONFIG.beatSeconds;}
};
function rtPistolRecovery(dt,boosted){return (dt+boosted*(1/RT_CONFIG.pistolBulletTimeIntervalScale-1))/RT_CONFIG.pistolIntervalSeconds;}
function rtPistolTick(dt,boosted){RT.pistolCharge=Math.min(1,RT.pistolCharge+rtPistolRecovery(dt,boosted));}
function rtPlayerTick(dt){
 RT.clock+=dt;
 if(player.invincibleSteps>0&&RT.clock>=RT.healthUntil)player.invincibleSteps=0;
 rtMoveTick();
 if(!hasMonstersAlive()&&RT.freeze)rtEndFreeze();
 if(RT.gun==='pistol'){
  // 冷却保存为完成比例；跨入／退出子弹时间时保留进度，仅改变剩余部分的恢复速度。
  const boosted=Math.min(Math.max(0,dt-(RT.freezeLead||0)),RT.freeze);
  rtPistolTick(dt,boosted);
  const code=[...RT.held].at(-1);if(code&&gameStarted&&!gameOver)rtShoot(RT_DIRS[code]);
 }
 const recovery=rtRecoverySpeed();
 if(RT.reload){RT.reload=Math.max(0,RT.reload-dt*recovery);if(RT.reload===0)RT.ammo=rtCapacity();}
 if(RT.gun==='recharge'&&RT.ammo<rtCapacity()){RT.recharge+=dt*RT_CONFIG.rechargePerSecond*recovery;while(RT.recharge>=1&&RT.ammo<rtCapacity()){RT.ammo++;RT.recharge--;}if(RT.ammo>=rtCapacity())RT.recharge=0;}
 if(RT.gun==='charge'&&RT.held.size)RT.charge=Math.min(rtCapacity(),RT.charge+dt/RT_CONFIG.chargeSeconds*recovery);
 if(!hasMonstersAlive()&&RT.freeze)rtEndFreeze();
 if(RT.freeze>0){
  rtAlignFrozenWorld();
  // 旧表现使用 performance.now()，同步平移其起点，防止解冻时跳到动画终点。
  for(const m of monsters){if(m._stepJump)m._stepJump.at+=dt*1000;if(m._stepAction&&!m._stepAction._rtDodgeVisual)m._stepAction.at+=dt*1000;if(m._stepMoveAfter)m._stepMoveAfter+=dt*1000;}
  for(const shot of SINGLE_STEP.shots)if(!shot.player&&!shot._rtDodgeVisual)shot.start+=dt*1000;
  const lead=RT.freezeLead||0;RT.freezeLead=Math.max(0,lead-dt);
  if(lead>0&&RT.freezeLead===0)stepSetTimeEffect(true);
  RT.freeze=Math.max(0,RT.freeze-Math.max(0,dt-lead));if(RT.freeze===0)rtEndFreeze();return;
 }
 if(stepTestHooks.beforeRealtimeWorld?.(dt)===false)return;
 RT.world+=dt;
 if(typeof rtEnemyActionTick==='function')rtEnemyActionTick();
 for(const motion of [...RT.enemyMotions]){
  const t=Math.min(1,(RT.world-motion.start)/RT_CONFIG.enemyMoveDuration);
  if(t>=.5&&!motion.applied){motion.applied=true;rtApply(motion.m,motion.p);motion.to={col:motion.m.col,row:motion.m.row};motion.after?.();}
  const a=gridToPixel(motion.from.col,motion.from.row),b=gridToPixel(motion.to.col,motion.to.row);motion.m.px=a.x+(b.x-a.x)*t;motion.m.py=a.y+(b.y-a.y)*t-(motion.jump?Math.sin(t*Math.PI)*CELL*.5:0);
  if(t>=1){delete motion.m._stepJump;RT.enemyMotions.splice(RT.enemyMotions.indexOf(motion),1);}
 }
 while(RT.world+1e-8>=RT.nextBeat){RT.nextBeat+=RT_CONFIG.beatSeconds;rtBeat();}
 rtSyncPlans();rtEnemyTick();arenaEffects.moveCredit=arenaEffects.shootCredit=0;
 if(!hasMonstersAlive()&&RT.freeze){RT.freeze=0;stepSetTimeEffect(false);}
}
updateMove=function(dt,speed){if(!RT.enabled)return rtLegacy.move(dt,speed);};
animateMonsters=function(dt){if(!RT.enabled)return rtLegacy.animate(dt);if(RT.freeze<=0){const moving=new Set(RT.enemyMotions.map(x=>x.m)),saved=monsters;try{monsters=monsters.filter(m=>!moving.has(m));rtLegacy.animate(dt);}finally{monsters=saved;}}};
gameLoop=function(timestamp){
 if(RT.enabled){const dt=RT.lastFrame===null?0:Math.min(.1,Math.max(0,(timestamp-RT.lastFrame)/1000));RT.lastFrame=timestamp;
  rtPollGamepad();if(!rtPaused()){if(RT.room!==currentRoomId)rtNewRoom();rtPlayerTick(dt);}else RT.held.clear();rtUpdateHUD();
 }else {RT.lastFrame=timestamp;if(document.getElementById('start-menu-modal').classList.contains('show'))rtPollGamepad();}
 // 过渡期间停止战斗计时，但必须让原循环推进滑屏／快速旅行并完成换房。
 // 菜单、地图和失焦等暂停才阻止原循环更新。
 if(RT.enabled&&rtPaused()&&gameStarted&&!transition?.active){const started=gameStarted;gameStarted=false;try{rtLegacy.loop(timestamp);}finally{gameStarted=started;}}
 else rtLegacy.loop(timestamp);
};
function rtKey(code,down){
 if(code==='KeyG'){if(down&&typeof rtRunAdvance==='function')rtRunAdvance();return;}
 if(code==='KeyR'){if(down)rtReload();return;}
 const dir=RT_DIRS[code];if(!dir){if(down&&code==='KeyE'){const handled=stepTestHooks.bombAction?.(player.facing);if(handled===undefined&&playerResources.bombs>0)placeBomb(player.col,player.row);}return;}
 if(code.startsWith('Key')){if(down)rtMove(dir);return;}
 if(RT.gun==='pistol'){
  if(down){RT.held.delete(code);RT.held.add(code);rtShoot(dir);}else RT.held.delete(code);
  return;
 }
 if(RT.gun!=='charge'){if(down)rtShoot(dir);return;}
 if(down)RT.held.add(code);
 else {const was=RT.held.delete(code);if(was&&RT.held.size===0){const circles=Math.floor(RT.charge+1e-7);if(circles>0)rtShoot(dir,circles);RT.charge=0;}}
}
for(const kind of ['keydown','keyup'])document.addEventListener(kind,event=>{
 if(!RT.enabled||!gameStarted||gameOver||!(RT_DIRS[event.code]||['KeyR','KeyE','KeyG'].includes(event.code)))return;
 if(['INPUT','SELECT','TEXTAREA'].includes(event.target.tagName))return;
 event.preventDefault();event.stopImmediatePropagation();if(rtPaused()||event.repeat)return;rtKey(event.code,kind==='keydown');
},true);
window.addEventListener('blur',rtClearHeld);
document.addEventListener('visibilitychange',rtClearHeld);
function rtPollGamepad(){
 const pad=Array.from(navigator.getGamepads?.()||[]).find(Boolean);if(!pad)return;
 if(gameOver){const accept=pad.buttons[0]?.pressed;if(accept&&!RT.padHeld.has('accept'))document.getElementById(document.getElementById('victory-modal').classList.contains('show')?'btn-retry-victory':'btn-retry-death').click();RT.padHeld=accept?new Set(['accept']):new Set();return;}
 if(document.getElementById('start-menu-modal').classList.contains('show')){
  const next=new Set();for(const [button,key]of [[0,'accept'],[12,'up'],[13,'down'],[14,'left'],[15,'right']])if(pad.buttons[button]?.pressed)next.add(key);
  const controls=[document.getElementById('rt-mode'),document.getElementById('rt-weapon'),document.getElementById('btn-start-game')];
  let index=controls.indexOf(document.activeElement);if(index<0)index=0;
  for(const key of next)if(!RT.padHeld.has(key)){
   if(key==='up'||key==='down'){index=(index+(key==='down'?1:2))%3;controls[index].focus();}
   else if(key==='left'||key==='right'){const control=controls[index];if(control.tagName==='SELECT'){control.selectedIndex=(control.selectedIndex+(key==='right'?1:control.options.length-1))%control.options.length;control.dispatchEvent(new Event('change'));}}
   else startGameFromMenu();
  }
  RT.padHeld=next;return;
 }
 const next=new Set(),axis=(x,y,keys)=>{if(Math.max(Math.abs(x),Math.abs(y))<.55)return;next.add(Math.abs(x)>=Math.abs(y)?keys[x>0?3:1]:keys[y>0?2:0]);};
 axis(pad.axes[0]||0,pad.axes[1]||0,['KeyW','KeyA','KeyS','KeyD']);axis(pad.axes[2]||0,pad.axes[3]||0,['ArrowUp','ArrowLeft','ArrowDown','ArrowRight']);
 for(const [button,key]of [[12,'KeyW'],[13,'KeyS'],[14,'KeyA'],[15,'KeyD'],[2,'KeyR'],[1,RT_IS_ARENA?'KeyE':'KeyG'],[9,'KeyM'],[8,'Escape']])if(pad.buttons[button]?.pressed)next.add(key);
 const before=RT.padHeld;
 for(const key of next)if(!before.has(key)){
  if(key==='KeyM'){toggleWorldMap();rtClearHeld();}
  else if(key==='Escape'){if(worldMapOpen)toggleWorldMap(false);else if(stepSettings.open)stepSettings.close();else stepOpenSettings();rtClearHeld();}
  else if(!rtPaused())rtKey(key,true);
 }
 for(const key of before)if(!next.has(key))rtKey(key,false);
 RT.padHeld=next;
}
const rtHUD=document.createElement('div');rtHUD.id='realtime-hud';rtHUD.hidden=!RT.enabled;
rtHUD.innerHTML='<div class="rt-skill" id="rt-move"><i></i><span>移动</span></div><div class="rt-skill" id="rt-gun"><i></i><span>射击</span></div><div id="rt-state"></div>';
document.getElementById('scrap-footer').prepend(rtHUD);
const rtStyle=document.createElement('style');rtStyle.textContent=`
#realtime-hud{display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-height:54px}#realtime-hud[hidden]{display:none}
.rt-skill{position:relative;width:48px;height:48px;border:2px solid #79c7d6;background:#20313d;overflow:hidden;flex:none}.rt-skill i{position:absolute;bottom:0;left:0;width:100%;background:#438d9f;transition:none}.rt-skill span{position:absolute;inset:0;display:grid;place-items:center;color:white;font-size:12px}.rt-skill.ready{border-color:#c0ffe8}.rt-skill.ready i{background:#277b63}
#rt-state{min-width:130px}.realtime-grid #step-benefit{display:none}.rt-choice{display:flex;gap:8px;align-items:center;justify-content:center;margin:10px 0}.rt-choice select{background:#142c36;color:#e5f7ff;padding:7px;border:1px solid #558794}.rt-choice label{font-size:14px}
`;document.head.append(rtStyle);
const rtChoices=document.createElement('div');rtChoices.className='rt-choice';rtChoices.innerHTML='<label>玩法 <select id="rt-mode"><option value="counter">单步反制版</option><option value="realtime">即时走格版</option><option value="interrupt">黄格打断红格闪避版</option></select></label><label>枪械 <select id="rt-weapon"><option value="magazine">弹匣枪</option><option value="recharge">回充枪</option><option value="charge">蓄力枪</option><option value="pistol">手枪（无限弹药）</option></select></label>';
document.getElementById('start-menu-controls').before(rtChoices);document.getElementById('rt-mode').value=RT.enabled?'realtime':'interrupt';
document.getElementById('rt-mode').onchange=event=>rtSetMode(event.target.value==='realtime');
document.getElementById('rt-weapon').onchange=event=>{RT.gun=event.target.value;};
function rtUpdateHUD(){
 if(!RT.enabled)return;
 const move=Math.max(0,RT.moveReady-RT.clock),gun=RT.gun==='pistol'?RT.pistolCharge:RT.reload?1-RT.reload/RT_CONFIG.reloadSeconds:RT.gun==='charge'?RT.charge/rtCapacity():RT.gun==='recharge'?RT.ammo>=rtCapacity()?1:RT.recharge:1;
 for(const [id,value]of [['rt-move',1-move/RT_CONFIG.moveCooldown],['rt-gun',gun]]){const e=document.getElementById(id),p=Math.min(1,Math.max(0,value));e.firstElementChild.style.height=p*100+'%';e.classList.toggle('ready',p>=1);}
 document.querySelector('#rt-gun span').textContent=RT.reload?'换弹':RT.gun==='charge'?'蓄力':'射击';
 document.getElementById('rt-state').textContent=RT.freeze>0?'子弹时间 '+RT.freeze.toFixed(1)+'s':'下一节拍 '+Math.max(0,RT.nextBeat-RT.world).toFixed(1)+'s';
 const phase=document.getElementById('scrap-phase');if(phase)phase.textContent=RT.freeze>0?'子弹时间':'即时';
 rtRecoveryStat();
}
startGameFromMenu=function(){
 if(!RT_IS_ARENA){rtSetMode(!COUNTER_STEP.enabled&&document.getElementById('rt-mode').value!=='interrupt');RT.gun=document.getElementById('rt-weapon').value;}
 if(RT.enabled){RT.clock=0;RT.ammo=RT_CONFIG.magazine;RT.pistolCharge=1;RT.reload=RT.recharge=RT.charge=RT.moveReady=0;RT.healthUntil=0;rtClearHeld();rtNewRoom();}
 rtLegacy.start();
};
updateStepCombatHelp=function(variants){rtLegacy.help(variants);if(COUNTER_STEP.enabled)return counterHelp();if(!RT.enabled)return;
 const text='WASD 移动一格 · 方向键射击 · 蓄力枪按住方向、全部松开发射 · R换弹'+(RT_IS_ARENA?'':' · G前进')+' · M地图';
 document.getElementById('start-menu-subtitle').textContent='即时走格 · 可选弹匣枪／回充枪／蓄力枪／无限弹药手枪';
 document.getElementById('start-menu-controls').textContent=text;
 document.getElementById('help-details').textContent=text+'。手枪长按方向连续射击；其他枪械保持原输入。长按不连续移动。手柄左摇杆／十字键移动、右摇杆射击，X换弹、B炸弹。Esc打开设置并暂停，再按Esc或选择返回游戏继续。红招充能1秒，最后0.3秒红格扩散闪烁；仅在闪烁期间离开红格，才令对应攻击提前执行并触发子弹时间。';
};
const rtActionBar=updateActionBar;
updateActionBar=function(){if(!RT.enabled)return rtActionBar();document.getElementById('action-bar').textContent='WASD移动 · 方向键射击／按住蓄力 · R换弹 · E炸弹 · M地图';};
stepDrawChargeRing=function(){if(!RT.enabled)return rtLegacy.chargeRing();if(RT.gun!=='charge')return;const q=cellRect(player.col,player.row);ctx.save();ctx.strokeStyle='#78efff';ctx.lineWidth=2;for(let i=0;i<rtCapacity();i++){ctx.beginPath();ctx.arc(q.cx,q.cy,5+i*3,-Math.PI/2,-Math.PI/2+Math.PI*2*Math.min(1,Math.max(0,RT.charge-i)));ctx.stroke();}ctx.restore();};
function rtAmmoCells(){
 if(RT.gun==='pistol')return [];
 const count=rtCapacity();
 return Array.from({length:count},(_,i)=>{
  if(RT.gun==='charge')return Math.min(1,Math.max(0,RT.charge-i));
  if(i<RT.ammo)return 1;
  return 0;
 });
}
function rtDrawAmmo(){
 if(!RT.enabled||!gameStarted||gameOver||playerStats.hp<=0)return;
 const cells=rtAmmoCells(),p=project(player.px,player.py);
 if(!cells.length){rtDrawReloadTrack(p);return;}
 const gap=cells.length>20?.15:.25,height=Math.min(1.5,Math.max(.35,(CELL-gap*(cells.length-1))/cells.length)),width=2;
 const total=cells.length*(height+gap)-gap;
 const x=Math.max(2,Math.min(GAME_W-width-3,p.x+CELL*.38));
 const y=Math.max(FLOOR_T+2,Math.min(FLOOR_B-total-2,p.y-total/2));
 ctx.save();ctx.lineWidth=.5;
 for(let i=0;i<cells.length;i++){
  const top=y+i*(height+gap),fill=cells[i];
  // 弹体紧凑排列；普通弹药只显示实际可用数，不再兼作换弹进度。
  ctx.beginPath();ctx.rect(x,top,width,height);
  ctx.fillStyle='#172c35';ctx.fill();ctx.strokeStyle='#91afbd';ctx.stroke();
  if(fill>0){ctx.save();ctx.clip();ctx.fillStyle=fill>=1?'#ffe08a':'#70d8ed';ctx.fillRect(x,top+height*(1-fill),width,height*fill);ctx.restore();}
 }
 ctx.restore();
 rtDrawReloadTrack(p);
}
function rtReloadProgress(){
 if(RT.gun==='pistol')return RT.pistolCharge;
 if(RT.reload>0)return Math.min(1,Math.max(0,1-RT.reload/RT_CONFIG.reloadSeconds));
 if(RT.gun==='recharge'&&RT.ammo<rtCapacity())return Math.min(1,Math.max(0,RT.recharge));
 return null;
}
function rtDrawReloadTrack(p=project(player.px,player.py)){
 const progress=rtReloadProgress();if(progress===null)return;
 const width=32,x=Math.max(FLOOR_L+2,Math.min(FLOOR_R-width-2,p.x-width/2)),y=Math.min(FLOOR_B-4,p.y+CELL*.42);
 ctx.save();ctx.lineWidth=2;ctx.strokeStyle='#293e4b';ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+width,y);ctx.stroke();
 const failed=RT.gun==='magazine'&&RT.reloadFailed;
 if(RT.gun==='magazine'&&!failed){const window=rtReloadWindow();ctx.fillStyle='#80edaa';ctx.fillRect(x+width*window.start,y-3,width*(window.end-window.start),6);}
 ctx.lineWidth=1;ctx.strokeStyle=failed?'#ff5353':'#70d8ed';ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+width*progress,y);ctx.stroke();
 ctx.fillStyle=failed?'#ff5353':'#c8f8ff';ctx.fillRect(x+width*progress-1,y-2,2,4);ctx.restore();
}
const rtDrawPlayer=drawPlayer;
drawPlayer=function(){rtDrawPlayer();rtDrawAmmo();};
function rtPlanProgress(s){return Math.min(1,Math.max(0,(RT.world-s.start)/(s.due-s.start||RT_CONFIG.beatSeconds)));}
function rtRedDodgeWindow(s){return RT.world+1e-8>=s.due-RT_CONFIG.redDodgeWindowSeconds&&RT.world<s.due;}
function rtRedChargeColor(progress){return 'rgb('+[255,190,190].map((v,i)=>Math.round(v+([205,28,42][i]-v)*progress)).join(',')+')';}
function rtYellowChargeColor(progress){return 'rgb('+[255,229,143].map((v,i)=>Math.round(v+([255,180,24][i]-v)*progress*progress)).join(',')+')';}
function rtActionFill(p,cells,progress){
 const left=Math.min(...cells.map(c=>c.col)),top=Math.min(...cells.map(c=>c.row));
 const width=Math.max(...cells.map(c=>c.col+1))-left,height=Math.max(...cells.map(c=>c.row+1))-top;
 const dx=['fan','blast'].includes(p.type)?0:p.dir?.dx??p.dir?.dCol??0,dy=['fan','blast'].includes(p.type)?0:p.dir?.dy??p.dir?.dRow??0;
 if(Math.abs(dx)>=Math.abs(dy)&&dx)return {left:dx>0?left:left+width*(1-progress),top,width:width*progress,height};
 if(dy)return {left,top:dy>0?top:top+height*(1-progress),width,height:height*progress};
 return {left:left+width*(1-progress)/2,top:top+height*(1-progress)/2,width:width*progress,height:height*progress};
}
function rtVisualProgress(m,p,s){return rtPlanProgress(s);}
// 一个行动范围只计算一份进度，再裁剪到该行动实际覆盖的全部格子。
drawDangerOverlay=function(){
 if(!RT.enabled)return rtLegacy.overlay();if(!gameStarted||worldMapOpen)return;ctx.save();
 for(const m of monsters){const s=RT.plans.get(m.id);if(!s||m.hp<=0||s.early||s.until)continue;const p=singleStepResolvePlan(m,s.plan,{preview:true,turn:arenaEffects.turn});
  let cells=singleStepIsAttackPlan(p)?p.cells:[];let color=p.attackColor==='yellow'?'#ffcd48':'#ff7474';
  const movementWarning=!cells.length&&p.path?.length&&RT.freeze<=0;
  if(movementWarning){cells=singleStepFootprint(m,p.path.at(-1).col,p.path.at(-1).row);color='#ffcd48';}
  if(!cells.length)continue;
  const progress=rtVisualProgress(m,p,s),fill=rtActionFill(p,cells,progress);
  const yellowWarning=movementWarning||p.attackColor==='yellow'&&singleStepIsAttackPlan(p);
  const yellowUrgency=yellowWarning?Math.pow(Math.min(1,Math.max(0,1-(s.due-RT.world)/.3)),.6):0;
  if(p.attackColor==='red')color=rtRedChargeColor(progress);
  else if(yellowWarning)color=rtYellowChargeColor(progress);
  ctx.save();ctx.beginPath();for(const c of cells){const q=cellRect(c.col,c.row);ctx.rect(q.xL+1,q.yT+1,q.w-2,q.h-2);}ctx.clip();
  ctx.globalAlpha=yellowWarning ? .22+.18*progress+.3*yellowUrgency : .48;ctx.fillStyle=color;ctx.beginPath();
  const polygon=typeof rtEnemyFillPolygon==='function'?rtEnemyFillPolygon(p,cells,progress):null;
  for(const [i,[x,y]]of (polygon||[[fill.left,fill.top],[fill.left+fill.width,fill.top],[fill.left+fill.width,fill.top+fill.height],[fill.left,fill.top+fill.height]]).entries()){
   const q=project(FLOOR_L+x*CELL,FLOOR_T+y*CELL);if(i)ctx.lineTo(q.x,q.y);else ctx.moveTo(q.x,q.y);
  }ctx.closePath();ctx.fill();ctx.restore();
  for(const c of cells){const q=cellRect(c.col,c.row);ctx.strokeStyle=color;ctx.lineWidth=1.5+1.5*yellowUrgency;ctx.strokeRect(q.xL+1,q.yT+1,q.w-2,q.h-2);}
  if(p.attackColor==='red'&&rtRedDodgeWindow(s)){
   const phase=Math.max(0,RT.world-(s.due-RT_CONFIG.redDodgeWindowSeconds))/.15%1;
   ctx.save();ctx.strokeStyle='#ff303f';ctx.fillStyle='#ff303f';ctx.lineWidth=2;
   for(const c of cells){const q=cellRect(c.col,c.row),spread=phase*CELL*.24;ctx.globalAlpha=.65*(1-phase);ctx.strokeRect(q.xL+1-spread,q.yT+1-spread,q.w-2+spread*2,q.h-2+spread*2);ctx.globalAlpha=.22*(1-phase);ctx.fillRect(q.xL+1,q.yT+1,q.w-2,q.h-2);}
   ctx.restore();
  }
 }
 ctx.restore();
};
const rtStatusUntil=arenaStatusUntil;
arenaStatusUntil=function(m,key,steps){const result=rtStatusUntil(m,key,steps);if(RT.enabled&&key==='fear')m._rtFearFlash=RT.world;return result;};
// 打断后由下向上恢复怪物颜色，不改变实际碰撞体。
const rtDrawMonsters=drawMonsters;
drawMonsters=function(){if(!RT.enabled)return rtDrawMonsters();
 const original=scrapDraw;
 try{scrapDraw=function(key,x,y,w,h,alpha=1){const m=monsters.find(m=>RT.plans.get(m.id)?.until>RT.world&&Math.abs(project(m.px,m.py).x-(x+w/2))<w*.3&&Math.abs(project(m.px,m.py).y-(y+h*.66))<h*.3);
   if(!m)return original(key,x,y,w,h,alpha);const s=RT.plans.get(m.id),p=Math.min(1,(RT.world-s.interruptedAt)/(s.until-s.interruptedAt));
   original(key,x,y,w,h,alpha*.25);ctx.save();ctx.beginPath();ctx.rect(x,y+h*(1-p),w,h*p);ctx.clip();original(key,x,y,w,h,alpha);ctx.restore();};rtDrawMonsters();}finally{scrapDraw=original;}
 for(const m of monsters){
  const s=RT.plans.get(m.id),p=s?.plan,age=RT.world-(s?.start??-10);
  if(m.hp<=0||!s||s.until||s.early||!singleStepIsAttackPlan(p)||!['red','yellow'].includes(p.attackColor))continue;
  if(!singleStepIsAttackPlan(singleStepResolvePlan(m,p,{preview:true,turn:arenaEffects.turn})))continue;
  const q=project(m.px+CELL*((m.size||1)-1)/2,m.py-CELL*.9),color=p.attackColor==='red'?'#ff5353':'#ffcd48';
  ctx.save();ctx.fillStyle=color;ctx.shadowColor=color;ctx.shadowBlur=8;ctx.font='bold 20px Microsoft YaHei UI';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('!',q.x,q.y);
  if(p.attackColor==='red'&&age>=0&&age<RT_CONFIG.attackAlertSeconds){const t=age/RT_CONFIG.attackAlertSeconds,pulse=Math.sin(Math.PI*t),r=CELL*(.2+1.6*pulse),origin=project(m.px+CELL*((m.size||1)-1)/2,m.py+CELL*((m.size||1)-1)/2);
   ctx.globalAlpha=.9*pulse;ctx.strokeStyle=color;ctx.lineWidth=3;ctx.beginPath();ctx.arc(origin.x,origin.y,r,0,Math.PI*2);ctx.stroke();ctx.font='bold '+(20+24*pulse)+'px Microsoft YaHei UI';ctx.fillText('!',q.x,q.y);
  }ctx.restore();
 }
 for(const m of monsters){if(m.hp<=0||m.jumperVanished)continue;
  const tags=[['petrify','石化：停动停攻'],['ink','失明：默认行动'],['short','短路：停攻'],['rooted','束缚：停动']].filter(([key])=>arenaStatusActive(m,key)).map(([,label])=>label);
  if(!tags.length)continue;const p=project(m.px+CELL*((m.size||1)-1)/2,m.py-CELL*1.25);
  ctx.save();ctx.font='bold 7px Microsoft YaHei UI';ctx.textAlign='center';ctx.fillStyle='#fff2c4';ctx.shadowColor='#18252d';ctx.shadowBlur=3;ctx.fillText(tags.join(' · '),p.x,p.y);ctx.restore();
 }
 for(const m of monsters){if(m.hp<=0||m.jumperVanished||!arenaStatusActive(m,'fear'))continue;
  const p=project(m.px+CELL*((m.size||1)-1)/2,m.py-CELL*.9),age=RT.world-(m._rtFearFlash??-10);
  ctx.save();ctx.fillStyle='#3d205c';ctx.strokeStyle='#e9bdff';ctx.lineWidth=1.2;ctx.fillRect(p.x-16,p.y-6,32,12);ctx.strokeRect(p.x-16,p.y-6,32,12);
  ctx.fillStyle='#fff0ff';ctx.font='bold 8px Microsoft YaHei UI';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('恐惧',p.x,p.y);
  if(age>=0&&age<.45){const d=age/.45*12;ctx.globalAlpha=1-age/.45;ctx.strokeRect(p.x-16-d,p.y-6-d,32+2*d,12+2*d);}ctx.restore();
 }
};
const rtVisualShot=singleStepVisualShot;
singleStepVisualShot=function(...args){const result=rtVisualShot(...args);if(RT.enabled){const shot=SINGLE_STEP.shots.at(-1);if(shot){shot.travel=Math.min(shot.travel,RT_CONFIG.projectileVisualSeconds*1000);if(!shot.beam){RT.traces.push(shot);if(RT.traces.length>256)RT.traces.splice(0,RT.traces.length-256);}}}return result;};
const rtBulletDraw=drawBullets;
drawBullets=function(){
 rtBulletDraw();if(!RT.enabled)return;const now=performance.now(),life=RT_CONFIG.projectileTrailSeconds*1000;
 RT.traces=RT.traces.filter(s=>now-s.start<life);
 ctx.save();ctx.lineCap='round';
 for(const shot of RT.traces){const age=now-shot.start;if(age<0)continue;
  const head=Math.min(1,age/Math.max(1,shot.travel)),alpha=Math.max(0,1-age/life);
  for(const [width,color,strength]of [[4,shot.player?'#ffb73f':'#ff795f',.55],[1.3,'#fff5d5',.95]]){
   ctx.globalAlpha=alpha*strength;ctx.lineWidth=width;ctx.strokeStyle=color;ctx.beginPath();
   for(let i=0;i<=12;i++){const t=head*i/12,q=project(shot.from.x+(shot.to.x-shot.from.x)*t,shot.from.y+(shot.to.y-shot.from.y)*t-Math.sin(Math.PI*t)*(shot.arcHeight||0));if(i)ctx.lineTo(q.x,q.y);else ctx.moveTo(q.x,q.y);}ctx.stroke();
  }
 }
 ctx.restore();
};
const rtMonsterDamage=damageMonster;
function rtActiveBreakGauge(m){const s=RT.enabled&&RT.plans.get(m.id);return m.hp>0&&s?.breakActive&&s.breakHp>0&&!s.until&&!s.early?s:null;}
damageMonster=function(m,amount,...args){
 const gauge=rtActiveBreakGauge(m),damage=Math.round(amount);
 if(gauge&&damage>0){
  const taken=Math.min(gauge.breakHp,damage);gauge.breakHp-=taken;m._rtWhiteUntil=performance.now()+RT_CONFIG.hitFlashSeconds*1000;SFX.hit();
  damageNumbers.push({x:m.px,y:m.py-10,text:'破招 -'+taken,life:.65,maxLife:.65,vx:0,vy:-18,color:'#ffe15d',showAt:args[0]?.at??performance.now()});
  // 破条这一击全部用于打断条，不将溢出量穿透到生命。
  if(gauge.breakHp<=0)rtBreakMonster(m,gauge);return;
 }
 const state=RT.enabled&&RT.plans.get(m.id),hp=m.hp;
 if(state?.broken&&state.until>RT.world)amount*=RT_CONFIG.breakGauge.damageMultiplier;
 const result=rtMonsterDamage(m,amount,...args);
 if(RT.enabled){if(amount>0&&(m.hp<hp||m.arenaDummy))m._rtWhiteUntil=performance.now()+RT_CONFIG.hitFlashSeconds*1000;if(!hasMonstersAlive())rtEndFreeze();}return result;
};
const rtMonsterHealth=drawStepMonsterHealth;
drawStepMonsterHealth=function(m,...args){
 const s=rtActiveBreakGauge(m);if(!s||m.aiType?.startsWith('boss_'))return rtMonsterHealth(m,...args);
 if(m.jumperVanished)return;const {x,y}=project(m.px,m.py),width=Math.min(24,CELL*.8),left=x-width/2,top=y+CELL*.25;
 ctx.save();ctx.fillStyle='#30270c';ctx.fillRect(left-1,top-1,width+2,7);ctx.fillStyle='#ffe15d';ctx.shadowColor='#ffd43b';ctx.shadowBlur=5;ctx.fillRect(left,top,width*s.breakHp/s.breakMax,5);ctx.restore();
};
const rtBossHealth=drawStepBossHealth;
drawStepBossHealth=function(now){
 rtBossHealth(now);if(!RT.enabled)return;
 const bosses=[...monsters.filter(m=>m.hp>0&&m.aiType?.startsWith('boss_')),...stepBossDefeats].sort((a,b)=>a.id-b.id);
 for(const [i,row]of [...document.querySelectorAll('#boss-health > div')].entries()){
  const m=bosses[i],bar=row.querySelector('progress');if(!m||!bar)continue;const s=rtActiveBreakGauge(m);
  bar.classList.toggle('rt-break-gauge',!!s);bar.max=s?s.breakMax:m.maxHp;bar.value=s?s.breakHp:displayedStepMonsterHp(m,now);
  bar.setAttribute('aria-label',m.name+(s?'的打断条':'的生命'));row.firstElementChild.textContent=m.name+(s?' · 破招':'');
 }
};
const rtBreakStyle=document.createElement('style');rtBreakStyle.textContent='#boss-health progress.rt-break-gauge{height:26px;accent-color:#ffe15d;filter:drop-shadow(0 0 3px #ffd43b)}#boss-health progress.rt-break-gauge::-webkit-progress-value{background:#ffe15d}#boss-health progress.rt-break-gauge::-moz-progress-bar{background:#ffe15d}';document.head.append(rtBreakStyle);
const rtMonsterSprite=stepDrawMonsterSprite;
stepDrawMonsterSprite=function(key,x,y,w,h,alpha,m){ctx.save();try{if(RT.enabled&&m?._rtWhiteUntil>performance.now())ctx.filter='brightness(0) invert(1)';return rtMonsterSprite(key,x,y,w,h,alpha);}finally{ctx.restore();}};
const rtStaticMonster=drawStaticWorldMonster;
drawStaticWorldMonster=function(m,...args){ctx.save();try{if(RT.enabled&&m._rtWhiteUntil>performance.now())ctx.filter='brightness(0) invert(1)';return rtStaticMonster(m,...args);}finally{ctx.restore();}};
rtSetMode(RT.enabled);
