// 正式版单步表现：规则立即生效，输入只等实际动作到位，余效独立消散。
const stepVisualEvents=[],stepTimeFx={active:false,enter:null,release:null,precise:null};
const stepHealthTimings = new WeakMap();
const STEP_HEALTH_FX_DURATION = 1000;
const STEP_HEALTH_FLASH_DURATION = 200;
const stepBossDefeats = new Set();
const stepHealthDefeats = new Set();
const stepHealthDamageBase = damageMonster;
damageMonster = function(monster, amount, options) {
  amount = Math.round(amount);
  if (!(amount > 0) || monster.hp <= 0) return;
  const before = monster.hp;
  const result = stepHealthDamageBase(monster, amount, options);
  if (monster.hp >= before) return result;
  const timings = stepHealthTimings.get(monster) ?? [];
  const at = Math.max(options?.at ?? performance.now(), timings.at(-1)?.at ?? 0);
  timings.push({at, before, after:monster.hp});
  stepHealthTimings.set(monster, timings);
  if (monster.hp <= 0) {
    (monster.aiType?.startsWith('boss_') ? stepBossDefeats : stepHealthDefeats).add(monster);
  }
  return result;
};

function displayedStepMonsterHp(monster, now) {
  const timings = stepHealthTimings.get(monster);
  while (timings?.length && timings[0].at + STEP_HEALTH_FX_DURATION <= now) timings.shift();
  return timings?.find(hit => hit.at > now)?.before ?? monster.hp;
}

function drawStepMonsterHealth(monster, now) {
  if (typeof COUNTER_STEP!=='undefined'&&COUNTER_STEP.enabled || monster.jumperVanished || monster.aiType?.startsWith('boss_')) return;
  const hp = displayedStepMonsterHp(monster, now);
  if (hp >= monster.maxHp) return;
  const {x,y} = project(monster.px, monster.py);
  const width = Math.min(16,CELL*.55), left = x-width/2, top = y+CELL*.25;
  ctx.save();
  if(hp>0){
    ctx.fillStyle = '#101619';
    ctx.fillRect(left-1,top-1,width+2,4);
    ctx.fillStyle = '#f18d59';
    ctx.fillRect(left,top,width*hp/monster.maxHp,2);
  }
  for(const {at,before,after} of stepHealthTimings.get(monster) ?? []){
    const age=now-at;
    if(age<0||age>=STEP_HEALTH_FX_DURATION)continue;
    const shade=Math.round(255-185*Math.min(1,age/STEP_HEALTH_FLASH_DURATION));
    const flight=Math.max(0,(age-STEP_HEALTH_FLASH_DURATION)/(STEP_HEALTH_FX_DURATION-STEP_HEALTH_FLASH_DURATION));
    ctx.fillStyle='rgb('+shade+','+shade+','+shade+')';
    ctx.globalAlpha=1-flight;
    ctx.fillRect(left+width*after/monster.maxHp+6*flight,top-4*flight,width*(before-after)/monster.maxHp,2);
  }
  ctx.restore();
}

let stepBossHealthKey = '';
function drawStepBossHealth(now) {
  const panel = document.getElementById('boss-health');
  if (!panel) return;
  for (const monster of stepBossDefeats) {
    if (displayedStepMonsterHp(monster, now) === 0) stepBossDefeats.delete(monster);
  }
  const alive = monsters.filter(monster => monster.hp > 0 && monster.aiType?.startsWith('boss_'));
  const bosses = [...alive, ...stepBossDefeats].sort((a,b) => a.id-b.id)
    .map(monster => [monster.id, monster.name, displayedStepMonsterHp(monster, now), monster.maxHp]);
  const key = JSON.stringify(bosses);
  if (key === stepBossHealthKey) return;
  stepBossHealthKey = key;
  panel.hidden = !bosses.length;
  panel.replaceChildren(...bosses.map(([,name,hp,maxHp]) => {
    const row = document.createElement('div');
    const label = document.createElement('span');
    label.textContent = name;
    const bar = document.createElement('progress');
    bar.max = maxHp;
    bar.value = hp;
    bar.setAttribute('aria-label', name + '的生命');
    const value=document.createElement('span');
    value.textContent=hp+' / '+maxHp;
    row.append(label,bar,value);
    return row;
  }));
}
const stepDetonateBombBase = detonateBomb;
function stepDetonateBomb(bomb,affected,{source=null}={}) {
 const previous=stepIncomingDirection;
 stepIncomingDirection=bomb.claymore||null;
 let cells;
 try{cells=stepDetonateBombBase(bomb,affected,{terrainFirst:true,source});}
 finally{stepIncomingDirection=previous;}
 stepVisualEvents.push({type:'bomb-blast',col:bomb.col,row:bomb.row,cells,directional:!!affected&&!source,at:performance.now()});
 return cells;
}
detonateBomb=stepDetonateBomb;
const stepDrawBombsBase = drawBombs;
drawBombs = function() {
 stepDrawBombsBase();
 const now = performance.now();
 for (const event of stepVisualEvents) {
  const age = now-event.at;
  if (event.type !== 'bomb-blast' || age < 0 || age >= 480 || !event.cells.length) continue;
  const alpha = Math.min(1,(480-age)/300);
  const tiles = event.cells.map(({col,row}) => cellRect(col,row));
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = '#f77b2666';
  ctx.strokeStyle = '#ffcd86b3';
  ctx.lineWidth = .8;
  for (const tile of tiles) {
   ctx.fillRect(tile.xL,tile.yT,tile.w,tile.h);
   ctx.strokeRect(tile.xL+.5,tile.yT+.5,tile.w-1,tile.h-1);
  }
  if (!event.directional) {
   const {cx,cy} = cellRect(event.col,event.row), size = CELL*3;
   ctx.beginPath();
   for (const tile of tiles) ctx.rect(tile.xL,tile.yT,tile.w,tile.h);
   ctx.clip();
   scrapDraw('unit-effects-blast',cx-size/2,cy-size/2,size,size,alpha);
  }
  ctx.restore();
 }
};
let stepInputUntil=0;
function stepSetTimeEffect(active,now=performance.now(),refresh=false){
 if(active===stepTimeFx.active&&!refresh)return;stepTimeFx.active=active;
 if(active){const precise=stepTimeFx.precise;stepTimeFx.enter={at:now,...(precise&&RT.enabled&&RT.clock-precise.clockAt<=.5?{origin:{...precise.to},clockAt:RT.clock,duration:.12}:precise&&COUNTER_STEP.enabled&&now-precise.at<=500?{origin:{...precise.to},durationMs:COUNTER_CUE_ENTER_MS}:typeof COUNTER_STEP!=='undefined'&&COUNTER_STEP.enabled?{origin:{col:player.col,row:player.row},durationMs:COUNTER_CUE_ENTER_MS}:{})};stepTimeFx.release=null;}else{stepTimeFx.enter=null;stepTimeFx.release={at:now};}
}
function stepBeginPreciseDodge(from,to){
 const dx=to.col-from.col,dy=to.row-from.row,dir=Math.abs(dx)>=Math.abs(dy)?(dx>0?'right':'left'):(dy>0?'down':'up');
 stepTimeFx.precise={from:{...from},to:{...to},dir,clockAt:RT.clock,at:performance.now()};SFX.dodge();
}
const stepResetOriginal=singleStepReset;
singleStepReset=function(){stepResetOriginal();stepInputUntil=0;stepVisualEvents.length=0;stepBossDefeats.clear();stepHealthDefeats.clear();stepTimeFx.active=false;stepTimeFx.enter=null;stepTimeFx.release=null;stepTimeFx.precise=null;};
function singleStepInputAction(type,dir){
 if(typeof COUNTER_STEP!=='undefined'&&COUNTER_STEP.enabled&&counterCueInputLocked())return false;
 const required=stepRequiredExtraAction();
 if(required&&type!==required)return singleStepAct(type,dir);
 const freeMove=type==='move'&&!hasMonstersAlive()&&!SINGLE_STEP.bonus;
 if(freeMove){
  const remaining=Math.hypot((player.targetPx??player.px)-player.px,(player.targetPy??player.py)-player.py);
  if(remaining>CELL*.5)return false;
 }else if(performance.now()<stepInputUntil||player.targetPx!==null||monsters.some(m=>m._visualPath?.length||m._stepJump))return false;
 return singleStepAct(type,dir);
}
const stepActOriginal=singleStepAct;
singleStepAct=function(type,dir){
 const now=performance.now(),room=currentRoomId,old={col:player.col,row:player.row,px:player.px,py:player.py},bonus=SINGLE_STEP.bonus,shots=SINGLE_STEP.shots.length,eventStart=stepVisualEvents.length;
 const positions=new Map(monsters.map(m=>[m.id,{col:m.col,row:m.row}]));
 let accepted;
 stepWeaponDamageTotals = new Map();
 try { accepted = stepActOriginal(type,dir); } finally { stepWeaponDamageTotals = null; }
 if(!accepted||room!==currentRoomId||transition?.active)return accepted;
 const moveSpeed=singleStepMoveSpeed();
 let duration=type==='move'?CELL/moveSpeed*1000:100;
 const newShots=SINGLE_STEP.shots.slice(shots),events=stepVisualEvents.slice(eventStart);
 const delay=newShots.find(s=>s.player)?.travel||0,hitTimes=new Map();
 for(const s of newShots)duration=Math.max(duration,s.start-now+s.travel);
 for(const e of events)if(e.type==='weapon-hit')hitTimes.set(e.id,Math.min(hitTimes.get(e.id)??Infinity,e.at));
 for(const m of monsters){
  const hitAt=hitTimes.get(m.id),wait=hitAt!==undefined?Math.max(0,hitAt-now):!positions.has(m.id)?delay:0;
  if(hitAt!==undefined){m._stepMoveAfter=hitAt;m._stepHitAt=hitAt;if(m._stepAction)m._stepAction.at+=wait;}
  if(m._stepJump){m._stepJump.at+=wait;duration=Math.max(duration,m._stepJump.duration+wait);}
  else{let previous=positions.get(m.id)||{col:m.col,row:m.row},distance=0;for(const p of m._visualPath||[]){distance+=Math.hypot(p.col-previous.col,p.row-previous.row)*CELL;previous=p;}duration=Math.max(duration,wait+distance/MONSTER_ANIM_SPEED*1000);}
 }
 duration=Math.max(duration,Math.hypot((player.targetPx??player.px)-player.px,(player.targetPy??player.py)-player.py)/moveSpeed*1000);
 for(const e of events)if(e.type==='death'&&!e.weaponHit)e.at+=delay;
 for(const e of events)if(e.type==='hurt'){
  const shot=newShots.find(s=>!s.player&&s.owner===e.attackerId),target=gridToPixel(e.col,e.row);
  if(shot)e.at=shot.start+(COUNTER_STEP.enabled&&shot.beam?0:Math.hypot(target.x-shot.from.x,target.y-shot.from.y)/(CFG.BULLET_SPEED*.6)*1000);
  else{const m=monsters.find(m=>m.id===e.attackerId),a=m?._stepAction;
   if(m?._stepJump?.burrow)e.at=m._stepJump.at+m._stepJump.duration*.65;
   else if(a?.type==='charge')e.at=a.at+Math.hypot(e.col-a.from.col,e.row-a.from.row)*CELL/MONSTER_ANIM_SPEED*1000;
  }
 }
 stepInputUntil=now+duration;
 if(COUNTER_STEP.enabled&&SINGLE_STEP.bonus>0&&(!bonus||SINGLE_STEP.counterDodgeTriggered))stepBeginPreciseDodge(old,player);
 stepSetTimeEffect(SINGLE_STEP.bonus>0,now,COUNTER_STEP.enabled&&SINGLE_STEP.counterDodgeTriggered);
 if(type==='move'&&!bonus&&SINGLE_STEP.bonus>0)stepVisualEvents.push({type:'dodge',at:now,from:old,to:{col:old.col+DIR_VEC[dir].dx,row:old.row+DIR_VEC[dir].dy},dir,duration:CELL/moveSpeed*1000});
 return accepted;
};
// 跳跃使用固定腾空帧与抛物线，不沿长路径逐格走动。
const stepAnimateOriginal=animateMonsters;
animateMonsters=function(dt){
 const now=performance.now(),jumpers=monsters.filter(m=>m._stepJump),saved=monsters;
 try{monsters=monsters.filter(m=>!m._stepJump&&!(m._stepMoveAfter>now));stepAnimateOriginal(dt);}finally{monsters=saved;}
 for(const m of jumpers){const j=m._stepJump,t=Math.max(0,Math.min(1,(now-j.at)/j.duration)),a=gridToPixel(j.from.col,j.from.row),b=gridToPixel(j.to.col,j.to.row);if(j.burrow){
  const p=t<.5?a:b;m.px=p.x;m.py=p.y;
 }else{m.px=a.x+(b.x-a.x)*t;m.py=a.y+(b.y-a.y)*t-Math.sin(Math.PI*t)*CELL*.65;}if(t>=1)delete m._stepJump;}
};
function stepDrawTimeField(now=performance.now(),fx=stepTimeFx,image=scrapImages['time-freeze-board'],yellow=false){
 const move=yellow==='move',speedField=yellow===true||move;
 const counterWhite=typeof COUNTER_STEP!=='undefined'&&COUNTER_STEP.enabled;
 if(counterWhite&&fx===stepTimeFx)image=counterTintTexture('white');
 if(!image||image.complete===false||!fx.active&&!fx.release)return;
 const w=FLOOR_R-FLOOR_L,h=FLOOR_B-FLOOR_T,origin=fx.active&&fx.enter?.origin?gridToPixel(fx.enter.origin.col,fx.enter.origin.row):null;
 const cx=origin?origin.x-FLOOR_L:w/2,cy=origin?origin.y-FLOOR_T:h/2,reach=Math.max(Math.hypot(cx,cy),Math.hypot(w-cx,cy),Math.hypot(cx,h-cy),Math.hypot(w-cx,h-cy)),surface=fx.surface||(fx.surface=document.createElement('canvas'));
 if(surface.width!==w||surface.height!==h){surface.width=w;surface.height=h;}
 const c=surface.getContext('2d');c.clearRect(0,0,w,h);c.globalCompositeOperation='source-over';c.globalAlpha=1;
 if(fx.active){
  const t=fx.enter?Math.min(1,fx.enter.clockAt===undefined?(now-fx.enter.at)/(fx.enter.durationMs||360):(RT.clock-fx.enter.clockAt)/fx.enter.duration):1;
  ctx.save();ctx.globalAlpha=(speedField ? .06 : .25)*(origin?t:1);ctx.drawImage(image,FLOOR_L,FLOOR_T,w,h);ctx.restore();c.globalAlpha=speedField ? .16 : .5+(origin ? .18*Math.sin(Math.PI*t) : 0);c.drawImage(image,0,0,w,h);
  if(t<1){const feather=w*150/720,outer=Math.max(.01,t*(reach+feather)),inner=Math.max(0,outer-feather),g=c.createRadialGradient(cx,cy,inner,cx,cy,outer);g.addColorStop(0,'#000');g.addColorStop(1,'#0000');c.globalAlpha=1;c.globalCompositeOperation='destination-in';c.fillStyle=g;c.fillRect(0,0,w,h);}else fx.enter=null;
  if(origin&&t<1){const radius=Math.max(1,t*reach),band=CELL*.35,g=c.createRadialGradient(cx,cy,Math.max(0,radius-band),cx,cy,radius+band);const edge=move?'#70baff':yellow?'#ffd447':counterWhite?'#f3f7ff':'#78eaff',center=move?'#e0efff':yellow?'#fff7c6':counterWhite?'#ffffff':'#e4fdff';g.addColorStop(0,edge+'00');g.addColorStop(.35,edge+'88');g.addColorStop(.5,center);g.addColorStop(.65,edge+'88');g.addColorStop(1,edge+'00');c.globalCompositeOperation='source-over';c.globalAlpha=(speedField ? .32 : .7)*Math.pow(1-t,.4);c.fillStyle=g;c.fillRect(0,0,w,h);}
 }else{
  const t=Math.max(0,(now-fx.release.at)/320);if(t>=1){fx.release=null;return;}
  c.globalAlpha=.625*(1-t*.65);c.drawImage(image,0,0,w,h);
  if(t>0){const feather=w*180/720,outer=t*(Math.hypot(cx,cy)+feather),inner=Math.max(0,outer-feather),g=c.createRadialGradient(cx,cy,inner,cx,cy,Math.max(inner+.01,outer));g.addColorStop(0,'#000');g.addColorStop(1,'#0000');c.globalAlpha=1;c.globalCompositeOperation='destination-out';c.fillStyle=g;c.fillRect(0,0,w,h);}
 }
 c.globalAlpha=1;c.globalCompositeOperation='source-over';ctx.drawImage(surface,FLOOR_L,FLOOR_T);
}
drawItemsOnGround = function() {
  ctx.save();
  ctx.font = 'bold 6px "Microsoft YaHei UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const item of itemsOnGround) {
    const {cx, cy, w} = cellRect(item.col, item.row);
    const lines = item.name.match(/.{1,3}/gu);
    const width = w - 2, height = lines.length * 6 + 2;
    const x = cx - width / 2, y = cy - height / 2;
    ctx.fillStyle = '#122d37';
    ctx.fillRect(x, y, width, height);
    ctx.strokeStyle = '#68929b';
    ctx.lineWidth = .65;
    ctx.strokeRect(x, y, width, height);
    ctx.fillStyle = '#f1f8f9';
    lines.forEach((line, index) => ctx.fillText(line, cx, y + 4 + index * 6, width - 2));
    const slot = getShopSlotAt(item.col,item.row);
    if (slot && item.col === player.col && item.row === player.row && playerResources.coins < slot.price) {
      ctx.fillStyle = '#ffb17b';
      ctx.fillText('金币不足',cx,y-3);
    }
  }
  ctx.restore();
};
const stepTilesOriginal=drawTiles;
drawTiles=function(){stepTilesOriginal();stepDrawTimeField();};
scrapCoveredMonster=function(m){return !!stepEnemyDefinition(m);};
function stepMonsterArt(m,now,ready=!!singleStepAttackPreview(m)){
 const kind=counterSourceId(m).replace('step_',''),sheet={fixed:'turret',big:'slime',small:'slime',bomber:'bomber',charger:'charger',x:'x',cross:'cross'}[kind];if(!sheet)return null;
 const action=m._stepAction,acting=action&&now>=action.at&&now-action.at<240;
 if(m._stepJump&&(kind==='x'||kind==='cross'))return 'unit-'+sheet+'-jump';
 if(acting&&['shot','fan'].includes(action.type))return 'unit-'+sheet+'-shoot';
 if(acting&&action.type==='charge'&&['big','small'].includes(kind))return 'unit-slime-charge';
 if(ready&&['big','small','bomber'].includes(kind))return 'unit-'+sheet+'-ready';
 return 'unit-'+sheet+'-idle';
}
function stepPoisonAlpha(m, now) {
 const age = now - m.weaponPoisonFlashAt;
 if(age >= 0 && age < 160) return .72 - age / 160 * .46;
 return m.weaponPoison?.appliedAt <= now ? .26 : 0;
}
const stepPoisonMasks = new Map();
function stepDrawMonsterSprite(key,x,y,w,h,alpha) {
 scrapDraw(key,x,y,w,h);
 const image = scrapImages[key];
 if(!alpha || !image?.complete || !image.naturalWidth) return;
 let mask = stepPoisonMasks.get(key);
 if(!mask) {
  mask = document.createElement('canvas');
  mask.width = image.naturalWidth;
  mask.height = image.naturalHeight;
  const paint = mask.getContext('2d');
  paint.drawImage(image,0,0);
  paint.globalCompositeOperation = 'source-in';
  paint.fillStyle = '#68e742';
  paint.fillRect(0,0,mask.width,mask.height);
  stepPoisonMasks.set(key,mask);
 }
 ctx.save();
 ctx.globalAlpha *= alpha;
 ctx.drawImage(mask,x,y,w,h);
 ctx.restore();
}
const stepStaticMonsterOriginal = drawStaticWorldMonster;
drawStaticWorldMonster = function(m,x,y,size,scale) {
 const poison = m.jumperVanished ? 0 : stepPoisonAlpha(m,performance.now());
 return stepStaticMonsterOriginal(m,x,y,size,scale,
  (key,sx,sy,w,h) => stepDrawMonsterSprite(key,sx,sy,w,h,poison,m));
};
drawMonsters=function(){
 scrapDrawLegacyMonsters();const now=performance.now(),threats=[];
 for(const m of monsters){
  const ready=!!singleStepAttackPreview(m);
  if(ready)threats.push(m);
  if(SINGLE_STEP.bonus&&arenaEffects.avoided.has(m.id)){
   const p=project(m.px,m.py), radius=CELL*(m.size||1)*.37;
   ctx.save();ctx.strokeStyle='#7ae7ec';ctx.lineWidth=1;
   ctx.beginPath();ctx.ellipse(p.x,p.y+3,radius,radius*.52,0,0,Math.PI*2);ctx.stroke();ctx.restore();
  }
  if(!stepEnemyDefinition(m))continue;
  const p=project(m.px,m.py),key=stepMonsterArt(m,now,ready),action=m._stepAction;
  const poison=stepPoisonAlpha(m,now);
  if(key){const size=CELL*(counterSourceId(m)==='step_small'?.55:counterSourceId(m)==='step_big'?1.05:.95),shake=counterSourceId(m)==='step_charger'&&ready&&!SINGLE_STEP.bonus?Math.sin(now*.09)*CELL*.025:0;stepDrawMonsterSprite(key,p.x-size/2+shake,p.y-size*.66,size,size,poison,m);}
  else{const kind=stepEnemyDefinition(m)?.sprite==='ranged'||counterSourceId(m)==='step_mobile'?'ranged':'melee';let frame=SINGLE_STEP.bonus?0:Math.floor(now/180)%3;if(action&&now>=action.at&&now-action.at<240&&['shot','strike'].includes(action.type))frame=3+Math.min(1,Math.floor((now-action.at)/120));if(!(m._stepHitAt>now)&&(m.hitFlash>0||now-m._stepHitAt<120))frame=5;const scale=stepEnemyDefinition(m)?.visualScale||1;if(!stepTestHooks.drawArenaMonster?.(m,p,now,kind,poison))stepDrawMonsterSprite(kind+frame,p.x-30*scale,p.y-38*scale,60*scale,68*scale,poison,m);}
  if(counterSourceId(m)==='step_charger'&&action?.type==='charge'&&now>=action.at&&now-action.at<400){ctx.save();ctx.translate(p.x,p.y);ctx.rotate(Math.atan2(action.dir.dy,action.dir.dx));scrapDraw('unit-effects-charge',-CELL*1.375,-CELL*.375,CELL*1.5,CELL*.75);ctx.restore();}
  if(m.weaponPoison?.appliedAt<=now){
   ctx.save();ctx.fillStyle='#9bea74';ctx.font='bold 12px sans-serif';ctx.textAlign='center';
   ctx.fillText('毒 '+m.weaponPoison.steps,p.x,p.y-20);ctx.restore();
  }
 }
 for(const m of monsters){
  drawStepMonsterHealth(m,now);
  if(m.hp<=0||m.jumperVanished||!m.arenaSlimeSlow&&!m.arenaDelayedMove)continue;
  const offset=CELL*((m.size||1)-1)/2;
  const {x,y}=project(m.px+offset,m.py+offset);
  ctx.save();
  ctx.fillStyle='#203844';ctx.fillRect(x-9,y-21,18,8);
  ctx.fillStyle='#dbfaff';ctx.font='bold 6px sans-serif';ctx.textAlign='center';
  ctx.fillText('减速',x,y-15);ctx.restore();
 }
 for(const m of stepHealthDefeats){
  if((stepHealthTimings.get(m).at(-1)?.at ?? -Infinity)+STEP_HEALTH_FX_DURATION<=now)stepHealthDefeats.delete(m);
  else if(!monsters.includes(m))drawStepMonsterHealth(m,now);
 }
 drawStepBossHealth(now);
 for(const m of monsters)if(m.arenaParasite&&!m.jumperVanished)arenaDrawParasite(m);
 if(!stepEnemiesPaused()&&STEP_SPIKE_CYCLE[SINGLE_STEP.spikeTurn]==='warning'){
  for(let col=0;col<COLS;col++)for(let row=0;row<ROWS;row++){
   if(singleStepSpikeAt(col,row)!=='warning')continue;
   const q=cellRect(col,row);
   scrapDraw('alert',q.xR-6,q.yT+1,5.6,8.8);
  }
 }
 for(const m of threats){const p=project(m.px,m.py);scrapDraw('alert',p.x+3.2,p.y-10.4,5.6,8.8);}
 if(COUNTER_STEP.enabled)counterDrawActions(now);
 if(COUNTER_STEP.enabled)for(const e of stepVisualEvents)if(e.type==='counter-land')counterDrawLanding(e.cell,now-e.at);
 if(COUNTER_STEP.enabled)for(const m of monsters){
  if(!m._visualPath?.length&&player.targetPx===null&&counterCanInterrupt(m))counterDrawSweat(m,now);
 }
 for(const e of stepVisualEvents){const age=now-e.at;if(e.type==='death'&&age<360){const p=project(e.x,e.y),kind=stepEnemyDefinition(e)?.sprite||(e.cfgId==='step_mobile'?'ranged':e.cfgId==='step_fighter'?'melee':null);
   if(age<0){const m={cfgId:e.cfgId},key=stepMonsterArt(m,now);if(key){const size=CELL*(e.cfgId==='step_small'?.55:e.cfgId==='step_big'?1.05:.95);scrapDraw(key,p.x-size/2,p.y-size*.66,size,size);}else scrapDraw(kind+'0',p.x-30,p.y-38,60,68);}
   else if(kind)scrapDraw(kind+(age<180?6:7),p.x-30,p.y-38,60,68);
   else scrapDraw('unit-effects-destroy',p.x-CELL*.6,p.y-CELL*.792,CELL*1.2,CELL*1.2);
  }else if(e.type==='blast'&&age>=0&&age<360){const q=gridToPixel(e.col,e.row),p=project(q.x,q.y);scrapDraw('unit-effects-blast',p.x-CELL*1.5,p.y-CELL*1.5,CELL*3,CELL*3);}
 }
};
const stepDodgeMasks=new Map();
function stepDrawPreciseDodge(){
 const e=stepTimeFx.precise;if(!e)return;
 const age=RT.enabled?RT.clock-e.clockAt:(performance.now()-e.at)/1000;if(!RT.enabled&&!COUNTER_STEP.enabled||age>=.35){stepTimeFx.precise=null;return;}if(age<0)return;
 const key='hero-'+e.dir+'-move1',image=scrapImages[key];if(!image?.complete||!image.naturalWidth)return;
 const maskKey=key+(COUNTER_STEP.enabled?'-white':'-cyan');
 let mask=stepDodgeMasks.get(maskKey);
 if(!mask){mask=document.createElement('canvas');mask.width=image.naturalWidth;mask.height=image.naturalHeight;const c=mask.getContext('2d');c.drawImage(image,0,0);c.globalCompositeOperation='source-in';c.fillStyle=COUNTER_STEP.enabled?'#ffffff':'#b8faff';c.fillRect(0,0,mask.width,mask.height);stepDodgeMasks.set(maskKey,mask);}
 ctx.save();ctx.globalCompositeOperation='screen';
 for(let i=0;i<4;i++){const t=i/4,a=gridToPixel(e.from.col+(e.to.col-e.from.col)*t,e.from.row+(e.to.row-e.from.row)*t),p=project(a.x,a.y);ctx.globalAlpha=.65*(1-i*.16)*Math.pow(1-Math.max(0,age-.1)/.25,1.1);ctx.drawImage(mask,p.x-19.8,p.y-24,39.6,41.8);}
 if(age<.06){const p=project(player.px,player.py);ctx.globalAlpha=.85*(1-age/.06);for(const [x,y]of [[-1,0],[1,0],[0,-1],[0,1]])ctx.drawImage(mask,p.x-19.8+x,p.y-24+y,39.6,41.8);}
 ctx.restore();
}
function stepDrawDodge(now=performance.now()){
 for(const e of stepVisualEvents){if(e.type!=='dodge')continue;const age=now-e.at,ms=e.duration,a=gridToPixel(e.from.col,e.from.row),b=gridToPixel(e.to.col,e.to.row);
  if(age<ms+360){ctx.save();ctx.globalCompositeOperation='screen';ctx.filter='brightness(1.8)';for(let i=5;i>=1;i--){const sample=ms*(5-i)/5,life=age-sample;if(life<0||life>=360)continue;const t=sample/ms,p=project(a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t);scrapDraw('hero-'+e.dir+'-move'+(1+Math.min(2,Math.floor(sample/50))),p.x-19.8,p.y-24,39.6,41.8,.68*(1-Math.max(0,life-80)/280));}ctx.restore();}
  if(age>=0&&age<260){const t=age/260,size=CELL*(.9+1.6*t),p=project(a.x,a.y-CELL*.15);ctx.save();ctx.globalCompositeOperation='screen';ctx.filter='hue-rotate(155deg) saturate(.7) brightness(1.8)';scrapDraw('unit-effects-blast',p.x-size/2,p.y-size/2,size,size,Math.pow(1-t,1.2));ctx.restore();}
 }
}
const stepPlayerOriginal=drawPlayer;
const STEP_HURT_FLASH_MS=290;
let stepHurtTexture;
function stepDrawHurtField(age){
 if(age<0||age>=STEP_HURT_FLASH_MS)return;
 const image=scrapImages['time-freeze-board'];
 if(!stepHurtTexture&&image?.naturalWidth){
  stepHurtTexture=document.createElement('canvas');
  stepHurtTexture.width=image.naturalWidth;stepHurtTexture.height=image.naturalHeight;
  const paint=stepHurtTexture.getContext('2d');
  paint.drawImage(image,0,0);
  paint.globalCompositeOperation='source-atop';
  paint.fillStyle='rgba(255,42,58,.82)';
  paint.fillRect(0,0,stepHurtTexture.width,stepHurtTexture.height);
 }
 const strength=1-age/STEP_HURT_FLASH_MS;
 const x=GAME_W/2,y=GAME_H/2;
 const edge=ctx.createRadialGradient(x,y,GAME_H*.2,x,y,Math.hypot(x,y));
 edge.addColorStop(0,'rgba(255,35,53,0.10)');
 edge.addColorStop(.6,'rgba(242,21,39,0.32)');
 edge.addColorStop(1,'rgba(239,21,40,0.94)');
 ctx.save();
 if(stepHurtTexture){
  ctx.globalAlpha=.62*strength;
  ctx.drawImage(stepHurtTexture,FLOOR_L,FLOOR_T,FLOOR_R-FLOOR_L,FLOOR_B-FLOOR_T);
 }
 ctx.globalAlpha=strength;
 ctx.fillStyle=edge;ctx.fillRect(0,0,GAME_W,GAME_H);
 ctx.restore();
}
let stepChargePulseAt=-Infinity;
stepTestHooks.onCharge=function(){
 stepChargePulseAt=performance.now();
 damageNumbers.push({x:player.px,y:player.py-17,text:'蓄力',life:.65,maxLife:.65,vx:0,vy:-16,color:'#78efff'});
};
function stepDrawChargeRing() {
 const trajectory = equippedWeaponTrial('trajectory');
 if (playerStats.hp <= 0 || (trajectory !== 'burstCharge' && trajectory !== 'heavyCharge')) return;
 const {col,row} = pixelToGrid(player.px,player.py);
 const tile = cellRect(col,row);
 const pulse=Math.max(0,Math.min(1,(performance.now()-stepChargePulseAt)/280));
 const radius=2*(1+.9*Math.sin(Math.PI*pulse));
 const cx = tile.xR-3.5, cy = tile.yT+3.5;
 const top = -Math.PI/2;
 ctx.save();
 ctx.lineWidth = 1;
 ctx.strokeStyle = '#15303b';
 ctx.beginPath();ctx.arc(cx,cy,radius,0,Math.PI*2);ctx.stroke();
 if (SINGLE_STEP.weaponCharge > 0) {
  ctx.strokeStyle = '#78efff';
  ctx.beginPath();ctx.arc(cx,cy,radius,top,top+Math.PI*2*Math.min(1,SINGLE_STEP.weaponCharge/(COUNTER_STEP.enabled?Math.max(2,counterChargeNeed()):STEP_CHARGE_REQUIRED)));ctx.stroke();
 }
 ctx.restore();
}
drawPlayer=function(){
 stepDrawDodge();const now=performance.now(),hurt=stepVisualEvents.findLast(e=>e.type==='hurt'),flash=player.hitFlash;
 if(SINGLE_STEP.bonus&&SINGLE_STEP.echo){
  const q=gridToPixel(SINGLE_STEP.echo.col,SINGLE_STEP.echo.row),p=project(q.x,q.y);
  scrapDraw('hero-'+player.facing+'-move1',p.x-19.8,p.y-24,39.6,41.8,.38);
 }
 // 规则即时扣血，受击帧等弹体或冲锋画面到达后播放；不延长输入锁定。
 const hurtAge=hurt?now-hurt.at:Infinity;
 const hurtFlash=hurtAge>=0&&hurtAge<STEP_HURT_FLASH_MS;
 player.hitFlash=Number(hurtFlash);
 stepDrawHurtField(hurtAge);
 const recoil=stepVisualEvents.findLast(e=>e.type==='unstable-recoil');
 const age=recoil ? now-recoil.at : -1;
 const shake=age>=0&&age<165 ? Math.sin(age*.15)*(1-age/165)*2.4 : 0;
 ctx.save();
 try{
  ctx.translate(shake,0);
  if(hurtFlash)ctx.filter='grayscale(1) sepia(1) saturate(7) hue-rotate(320deg) brightness(1.18)';
  stepPlayerOriginal({blink:player.invincibleSteps>0&&hurtAge>=STEP_HURT_FLASH_MS});
 }finally{ctx.restore();player.hitFlash=flash;}
 stepDrawChargeRing();
 for(let i=stepVisualEvents.length-1;i>=0;i--)if(now-stepVisualEvents[i].at>1000)stepVisualEvents.splice(i,1);
};
// 受伤导致的提前解除同样立即反馈，不等本次动画结束。
const stepDamagePlayerOriginal=damagePlayer;
damagePlayer=function(amount,id){
 const hp=playerStats.hp+(playerResources.blueHearts||0);stepDamagePlayerOriginal(amount,id);
 if(playerStats.hp+(playerResources.blueHearts||0)<hp){stepSetTimeEffect(false);stepVisualEvents.push({type:'hurt',attackerId:id,col:player.col,row:player.row,at:performance.now()});}
};
