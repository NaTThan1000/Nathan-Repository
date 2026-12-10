// 即时版招式定义与执行；旧单步版继续走原调度。attackMode区分两类黄色攻击。
const RT_ENEMY=RT_CONFIG.enemyBehaviors;
function rtTagAttack(p,mode='normal-yellow',extra={}){return {...p,attackMode:mode,attackColor:mode==='red'?'red':'yellow',breakCapacity:0,...extra};}
function rtSquareTarget(){const cells=[];for(let dc=-1;dc<=1;dc++)for(let dr=-1;dr<=1;dr++){const c={col:player.col+dc,row:player.row+dr};if(stepBossInRoom(c))cells.push(c);}return cells;}
function rtSpecial(action,cells,seconds,capacity=0,extra={}){
 return rtTagAttack({type:'rt-special',action,cells,windupSeconds:seconds},capacity>0?'break-yellow':'normal-yellow',{breakCapacity:capacity,...extra});
}
const rtActionAttackBase=stepEnemyAttackPlan;
stepEnemyAttackPlan=function(m,target){
 if(!RT.enabled)return rtActionAttackBase(m,target);
 if(m.cfgId==='step_fixed'){
  const dx=target.col-m.col,dy=target.row-m.row,range=dx&&dy?Math.ceil(RT_ENEMY.fixed.range*RT_ENEMY.diagonalRangeScale):RT_ENEMY.fixed.range;
  if(!dx&&!dy||dx&&dy&&Math.abs(dx)!==Math.abs(dy)||Math.max(Math.abs(dx),Math.abs(dy))>range)return null;
  const dir={dx:Math.sign(dx),dy:Math.sign(dy)},cells=singleStepRay(m,dir.dx,dir.dy,RT_ENEMY.fixed.range);
  return cells.some(c=>stepVariantCellMatches(c,target))?rtTagAttack({type:'shot',cells,dir,origin:{col:m.col,row:m.row}}):null;
 }
 const p=rtActionAttackBase(m,target);if(!p)return p;
 if(['step_mobile','step_small_mobile'].includes(m.cfgId)&&p.attackColor==='yellow'){
  const cells=singleStepRay(m,p.dir.dx,p.dir.dy,RT_ENEMY.mobile.meleeRange);
  return cells.some(c=>stepVariantCellMatches(c,target))?rtTagAttack({...p,type:'strike',cells}):null;
 }
 return rtTagAttack(p,p.attackColor==='red'?'red':'normal-yellow');
};
const rtActionIsAttack=stepTestHooks.isArenaAttack;
stepTestHooks.isArenaAttack=p=>p?.type==='rt-special'||rtActionIsAttack?.(p);

// 生成预告只选择最终可用的格子；移动召唤按完整路线的最终占格反推。
const rtActionCellBase=rtCellAvailable;
// 斜向射击按格数缩放；移动、冲刺和玩家射程不使用此系数。
const rtActionRay=singleStepRay;
singleStepRay=function(m,dx,dy,range,...args){return rtActionRay(m,dx,dy,RT.enabled&&dx&&dy?Math.ceil(range*RT_ENEMY.diagonalRangeScale):range,...args);};
function rtCastReserves(col,row,ignore){return [...RT.plans.entries()].some(([id,s])=>id!==ignore?.id&&!s.until&&s.plan.spawnCells?.some(c=>c.col===col&&c.row===row))||(RT.enemySpawns||[]).some(e=>e.cell?.col===col&&e.cell?.row===row);}
rtCellAvailable=function(col,row,options={}){
 if(!rtActionCellBase(col,row,options))return false;
 return !RT.enabled||!Array.from({length:options.size||1},(_,dc)=>Array.from({length:options.size||1},(_,dr)=>({col:col+dc,row:row+dr}))).flat().some(c=>rtCastReserves(c.col,c.row,options.ignoreCast));
};
function rtSpawnLegal(cell,m,final=m){
 return rtActionCellBase(cell.col,cell.row,{ignoreMonster:m,allowResources:true})&&!singleStepFootprint(m,final.col,final.row).some(c=>stepVariantCellMatches(c,cell))&&!rtCastReserves(cell.col,cell.row,m);
}
function rtSpawnChoices(m,final=m,adjacent=false){
 const out=[];for(let col=0;col<COLS;col++)for(let row=0;row<ROWS;row++){
  if(adjacent&&Math.max(Math.abs(col-m.col),Math.abs(row-m.row))!==1)continue;
  const c={col,row};if(rtSpawnLegal(c,m,final))out.push(c);
 }return out;
}
function rtPickCells(choices,n){const out=[];while(choices.length&&out.length<n){const c=singleStepPick(choices);out.push(c);choices.splice(choices.indexOf(c),1);}return out;}
const rtActionPlanBase=stepEnemyPlan;
function rtReservedPopulation(id,action){return monsters.filter(o=>o.hp>0&&o.cfgId===id&&(id!=='step_mobile'||o._bossSummoned)).length+[...SINGLE_STEP.plans.entries()].reduce((n,[key,p])=>n+(p.action===action&&!RT.plans.get(key)?.until?(p.spawnCells?.length||0):0),0)+(RT.enemySpawns||[]).filter(e=>e.id===id).length;}
stepEnemyPlan=function(m,...args){
 if(RT.enabled&&m.cfgId==='step_big'&&Math.abs(m.col-player.col)+Math.abs(m.row-player.row)<=stepEnemyDefinition(m).chase&&rtReservedPopulation('step_big','slime-clone')<RT_ENEMY.slime.aliveLimit){
  const cells=rtSpawnChoices(m,m,true);if(cells.length&&monsterActionRandom()<RT_ENEMY.slime.cloneChance){const spawnCells=rtPickCells(cells,1);return rtSpecial('slime-clone',spawnCells,RT_ENEMY.slime.cloneWindup,RT_ENEMY.slime.cloneCapacity,{spawnCells});}
 }
 return rtActionPlanBase(m,...args);
};

function rtDriftStep(m,from,dir){
 const legal=(col,row)=>singleStepFootprint(m,col,row).every(c=>stepBossInRoom(c)&&currentRoomGrid[c.col][c.row]!==TILE.BOUNDARY)&&!monsters.some(o=>o!==m&&o.hp>0&&(o.size||1)>1&&singleStepFootprint(m,col,row).some(c=>isInMonsterFootprint(o,c.col,c.row)));
 let {dCol:dx,dRow:dy}=dir;
 if(!legal(from.col+dx,from.row))dx=-dx;if(!legal(from.col,from.row+dy))dy=-dy;
 let to={col:from.col+dx,row:from.row+dy};if(!legal(to.col,to.row)){dx=-dx;dy=-dy;to={col:from.col+dx,row:from.row+dy};}
 if(!legal(to.col,to.row))to={...from};return {from:{...from},to,dir:{dCol:dx,dRow:dy}};
}
function rtDriftRoute(m,seconds){
 const route=[];let from={col:m.col,row:m.row},dir={...(m._diagDir||{dCol:m.col+.5>=(COLS-1)/2?-1:1,dRow:m.row+.5>=(ROWS-1)/2?-1:1})};
 for(let time=0;time<seconds-1e-8;time+=RT_ENEMY.fly.stepSeconds){const step=rtDriftStep(m,from,dir);route.push({...step,offset:time,duration:Math.min(RT_ENEMY.fly.stepSeconds,seconds-time),applied:false});from=step.to;dir=step.dir;}return route;
}
function rtLobPlan(index=0){const c=RT_ENEMY.jumper;return rtSpecial('jumper-lob',rtSquareTarget(),index?c.lobInterval:c.lobWindup,index?c.repeatCapacity:c.lobCapacity,{index,targetLocked:false,centerFill:true});}
const rtActionBossSequence=stepBossSequence;
const rtActionBossPhase=stepBossMakePhase;
stepBossMakePhase=function(m,sequence){const p=rtActionBossPhase(m,sequence);return RT.enabled&&p.attackColor&&singleStepIsAttackPlan(p)?rtTagAttack(p,p.attackColor==='red'?'red':'normal-yellow'):p;};
stepBossSequence=function(m,action){
 if(!RT.enabled)return rtActionBossSequence(m,action);
 const kind=stepBossKind(m);
 if(kind==='jumper'&&action==='shot'){m._shaking=true;return rtLobPlan();}
 if(kind==='fly'&&action==='move'){
  const route=rtDriftRoute(m,RT_ENEMY.fly.stepSeconds);return rtSpecial('fly-move',singleStepFootprint(m,route[0].to.col,route[0].to.row),RT_ENEMY.fly.stepSeconds,0,{driftRoute:route,fillDirection:{dx:route[0].dir.dCol,dy:route[0].dir.dRow},driftProgress:0});
 }
 if(kind==='fly'&&action==='summon'){
  const route=rtDriftRoute(m,RT_ENEMY.fly.summonWindup),final=route.at(-1).to,spawnCells=rtPickCells(rtSpawnChoices(m,final),RT_ENEMY.fly.summonCount);
  if(spawnCells.length<RT_ENEMY.fly.summonCount)return stepBossSequence(m,'move');
  return rtSpecial('fly-summon',spawnCells,RT_ENEMY.fly.summonWindup,RT_ENEMY.fly.summonCapacity,{driftRoute:route,spawnCells});
 }
 const p=rtActionBossSequence(m,action),mode=kind==='fly'&&action==='shot'?'red':p.attackColor==='red'?'red':'normal-yellow';
 return rtTagAttack(p,mode);
};
const rtActionBossChoose=stepBossChoose;
stepBossChoose=function(m){
 if(!RT.enabled)return rtActionBossChoose(m);
 const kind=stepBossKind(m),strip=stepBossStrip(m),config=STEP_BOSSES[kind];
 const choices=config.actions.filter(a=>(kind==='fly'&&a.id==='shot'||a.condition!=='in_range'||strip.cells.some(c=>stepVariantCellMatches(c,player)))&&(a.id!=='summon'||rtReservedPopulation('step_mobile','fly-summon')+RT_ENEMY.fly.summonCount<=RT_ENEMY.fly.summonLimit&&rtSpawnChoices(m,rtDriftRoute(m,RT_ENEMY.fly.summonWindup).at(-1).to).length>=RT_ENEMY.fly.summonCount));
 const weight=a=>kind==='jumper'?RT_ENEMY.jumper.weights[a.id]:a.weight;let roll=monsterActionRandom()*choices.reduce((n,a)=>n+weight(a),0);
 return stepBossSequence(m,(choices.find(a=>(roll-=weight(a))<0)||choices.at(-1)).id);
};
const rtActionNext=stepTestHooks.nextEnemyPlan;
stepTestHooks.nextEnemyPlan=function(m,p){
 if(RT.enabled&&p.type==='rt-special'){
  m._shaking=false;
  if(p.action==='jumper-lob'&&p.index+1<RT_ENEMY.jumper.lobCount){m._shaking=true;return rtLobPlan(p.index+1);}
  if(stepBossKind(m))return p.action==='fly-move'?stepBossChoose(m):{type:'boss-phase',stage:'recover',cells:[]};
  return {type:'recover',cells:[]};
 }return rtActionNext?.(m,p);
};
function rtSpawnActor(m,id,cell){
 const before=new Set(monsters.map(o=>o.id)),cfg=MONSTER_DB[id];
 const created=stepSpawnOriginal(id,cfg.movementTags||(id==='step_mobile'?['飞行']:['地面']),null,cell,{roomSpawn:false});
 const child=created&&monsters.find(o=>!before.has(o.id)&&o.col===cell.col&&o.row===cell.row&&o.cfgId===id);
 if(child){delete child._stepJump;rtAlignMonster(child);if(id==='step_big')child.hp=child.maxHp=m.maxHp;else child._bossSummoned=true;if(rtRunActive())child._rtCoin=rtRunMonsterCoin(child);}
 return child;
}
function rtReleaseSpawns(m,p){
 const cells=[...p.spawnCells];p.spawnCells=[];
 for(const cell of cells){if(rtSpawnLegal(cell,m)&&rtSpawnActor(m,p.action==='slime-clone'?'step_big':'step_mobile',cell))continue;
  const next=rtPickCells(rtSpawnChoices(m,m,p.action==='slime-clone'),1)[0];(RT.enemySpawns||=[]).push({owner:m,id:p.action==='slime-clone'?'step_big':'step_mobile',cell:next,start:RT.world,due:RT.world+RT_ENEMY.fly.retryWarning,adjacent:p.action==='slime-clone'});
 }
}
const rtActionApply=singleStepApplyPlan;
singleStepApplyPlan=function(m,p){
 if(!RT.enabled||p.type!=='rt-special')return rtActionApply(m,p);
 m._shaking=false;
 if(p.action==='jumper-lob'){
  if(p.cells.some(c=>stepVariantCellMatches(c,player)))damagePlayer(1,m.id);
  for(const to of p.cells){singleStepVisualShot({...m,col:to.col,row:to.row},to,false,{dx:0,dy:1});const shot=SINGLE_STEP.shots.at(-1);shot.from.y-=CELL*3;shot.travel=RT_CONFIG.projectileVisualSeconds*1000;}
 }
 if(p.action==='slime-clone'||p.action==='fly-summon')rtReleaseSpawns(m,p);
};
function rtUpdateDrift(m,s){
 const p=s.plan;if(!p.driftRoute?.length||s.until)return;
 if(arenaStatusActive(m,'petrify')||arenaStatusActive(m,'rooted')){p.driftSuppressed=true;rtAlignMonster(m);return;}
 if(p.driftSuppressed){const elapsed=Math.max(0,RT.world-s.start);p.driftRoute=rtDriftRoute(m,Math.max(0,s.due-RT.world)).map(step=>({...step,offset:step.offset+elapsed}));p.driftSuppressed=false;if(!p.driftRoute.length)return;}
 const elapsed=Math.min(s.due-s.start,Math.max(0,RT.world-s.start));let current=p.driftRoute.at(-1),t=1;
 for(const segment of p.driftRoute){if(elapsed+1e-8<segment.offset)break;const fraction=Math.min(1,Math.max(0,(elapsed-segment.offset)/segment.duration));
  if(fraction>=.5&&!segment.applied){const hit=singleStepFootprint(m,segment.to.col,segment.to.row).some(c=>stepVariantCellMatches(c,player));if(stepBossPlace(m,segment.to)){if(hit)damagePlayer(1,m.id);m._diagDir={...segment.dir};}else segment.to={col:m.col,row:m.row};segment.applied=true;}
  if(fraction<1){current=segment;t=fraction;break;}
 }
 const a=gridToPixel(current.from.col,current.from.row),b=gridToPixel(current.to.col,current.to.row);m.px=a.x+(b.x-a.x)*t;m.py=a.y+(b.y-a.y)*t;delete m._stepJump;m._visualPath=[];
 if(p.action==='fly-move'){p.cells=singleStepFootprint(m,current.to.col,current.to.row);p.fillDirection={dx:current.dir.dCol,dy:current.dir.dRow};p.driftProgress=t;}
}
function rtEnemyActionTick(){
 if(!RT.enabled||RT.freeze>0)return;
 for(const m of [...monsters]){const s=RT.plans.get(m.id);if(!s||s.until||s.early)continue;const p=s.plan;
  if(p.action==='jumper-lob'&&!p.targetLocked){p.cells=rtSquareTarget();if(RT.world+1e-8>=s.due-RT_ENEMY.jumper.lockSeconds)p.targetLocked=true;}
  rtUpdateDrift(m,s);
 }
 for(const entry of [...RT.enemySpawns||[]]){if(RT.world+1e-8<entry.due)continue;
  const i=RT.enemySpawns.indexOf(entry);RT.enemySpawns.splice(i,1);
  if(entry.cell&&rtSpawnLegal(entry.cell,entry.owner)&&rtSpawnActor(entry.owner,entry.id,entry.cell))continue;
  entry.cell=rtPickCells(rtSpawnChoices(entry.owner,entry.owner,entry.adjacent),1)[0];entry.start=RT.world;entry.due=RT.world+RT_ENEMY.fly.retryWarning;RT.enemySpawns.push(entry);
 }
}
const rtActionRoom=rtNewRoom;
rtNewRoom=function(){RT.enemySpawns=[];return rtActionRoom();};
const rtActionResolve=singleStepResolvePlan;
singleStepResolvePlan=function(m,p,options){
 if(RT.enabled&&p.action==='fly-move')return arenaStatusActive(m,'petrify')||arenaStatusActive(m,'rooted')?{type:'wait',cells:[]}:p;
 return rtActionResolve(m,p,options);
};
const rtActionDisplace=singleStepDisplaceMonster;
singleStepDisplaceMonster=function(m,col,row){
 if(!RT.enabled)return rtActionDisplace(m,col,row);
 const old=RT.plans.get(m.id),drifting=old?.plan.driftRoute;
 rtActionDisplace(m,col,row);
 if(old?.plan.action==='slime-clone')old.plan.spawnCells=old.plan.cells;
 if(drifting&&old&&!old.until){
  const elapsed=Math.max(0,RT.world-old.start),remaining=Math.max(0,old.due-RT.world);
  const route=rtDriftRoute(m,remaining);old.plan.driftRoute=route.map(s=>({...s,offset:s.offset+elapsed}));
  // 召唤点仍保留原预告；释放时若与改变后的终点冲突，则换点并重新完整预告。
  if(old.plan.spawnCells)old.plan.cells=old.plan.spawnCells;
 }
};
const rtActionFrozen=rtAlignFrozenWorld;
rtAlignFrozenWorld=function(){rtActionFrozen();for(const m of monsters){const s=RT.plans.get(m.id);if(s?.plan.driftRoute)rtUpdateDrift(m,s);}};
const rtActionBreak=rtBreakMonster;
rtBreakMonster=function(m,state){rtActionBreak(m,state);m._shaking=false;rtAlignMonster(m);};
const rtActionAnimate=animateMonsters;
animateMonsters=function(dt){
 if(!RT.enabled)return rtActionAnimate(dt);const all=monsters;
 monsters=all.filter(m=>!RT.plans.get(m.id)?.plan.driftRoute);
 try{return rtActionAnimate(dt);}finally{monsters=all;}
};
const rtActionProgress=rtVisualProgress;
rtVisualProgress=function(m,p,s){return p.action==='fly-move'?p.driftProgress??rtPlanProgress(s):rtActionProgress(m,p,s);};
function rtEnemyFillPolygon(p,cells,t){
 if(!p.fillDirection)return null;const {dx,dy}=p.fillDirection;
 const l=Math.min(...cells.map(c=>c.col)),r=Math.max(...cells.map(c=>c.col+1)),top=Math.min(...cells.map(c=>c.row)),b=Math.max(...cells.map(c=>c.row+1));
 const corners=[[l,top],[r,top],[r,b],[l,b]],dot=([x,y])=>dx*x+dy*y,values=corners.map(dot),cut=Math.min(...values)+(Math.max(...values)-Math.min(...values))*t,out=[];
 for(let i=0;i<4;i++){const a=corners[i],b=corners[(i+1)%4],da=dot(a)-cut,db=dot(b)-cut;if(da<=0)out.push(a);if((da<0&&db>0)||(da>0&&db<0)){const u=da/(da-db);out.push([a[0]+u*(b[0]-a[0]),a[1]+u*(b[1]-a[1])]);}}
 return out;
}
const rtActionAlive=hasMonstersAlive;
hasMonstersAlive=function(){return rtActionAlive()||RT.enabled&&Boolean(RT.enemySpawns?.length);};
const rtActionOverlay=drawDangerOverlay;
drawDangerOverlay=function(){rtActionOverlay();if(!RT.enabled)return;ctx.save();ctx.strokeStyle='#ffcd48';ctx.fillStyle='#ffcd48';ctx.lineWidth=1.5;
 for(const entry of RT.enemySpawns||[]){if(!entry.cell)continue;const q=cellRect(entry.cell.col,entry.cell.row);ctx.globalAlpha=.45*Math.min(1,(RT.world-entry.start)/(entry.due-entry.start));ctx.fillRect(q.xL+1,q.yT+1,q.w-2,q.h-2);ctx.globalAlpha=1;ctx.strokeRect(q.xL+1,q.yT+1,q.w-2,q.h-2);}ctx.restore();};
// 抛射与召唤等待期间持续抖动；不改变逻辑占格。
const rtActionMonsterSprite=stepDrawMonsterSprite;
stepDrawMonsterSprite=function(key,x,y,w,h,alpha,m){const p=RT.enabled&&RT.plans.get(m?.id);const shake=p&&!p.until&&p.plan.action==='jumper-lob'?Math.sin(RT.world*70)*1.5:0;return rtActionMonsterSprite(key,x+shake,y,w,h,alpha,m);};
