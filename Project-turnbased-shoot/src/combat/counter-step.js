// 单步反制沿用原有计划、行动、武器、状态和绘制流程。这里只保存尚在飞行的敌弹。
const COUNTER_STEP={
 enabled:!RT_IS_ARENA&&new URLSearchParams(location.search).get('rules')==='counter',
 bullets:[],speed:3,stun:2,
};
// 复用逐房推进的模板、总怪量和波次，在早期穿插各类反制对象。
function counterRoster(stage,encounter,roster){
 if(stage===0){
  if(encounter===1)roster.splice(0,2,'small','fighter');
  if(encounter===2)roster.fill('fixed');
  if(encounter===3)roster.fill('mobile');
  if(encounter===4)roster.fill('charger',0,2);
 }else if(encounter%2===0){
  roster[0]='charger';
 }
 for(let i=0;i<roster.length;i++)roster[i]='v5_'+roster[i];
 if(stage>0&&encounter%2===1&&roster.includes('v5_fighter'))roster[roster.indexOf('v5_fighter')]='v5_elite_fighter';
}
// 即时版由时钟派发波次，单步版只在进房和玩家行动完成时派发。
function counterAfterAction(){
 const state=rtRunState();
 if(!state||gameOver)return;
 if(state.cleared){rtRunTick();return;}
 if(hasMonstersAlive())return;
 if(!state.pending.length&&state.nextWave<state.waves.length)rtRunQueueWave();
 for(const entry of [...state.pending]){
  if(!entry.cell)entry.cell=rtFindSpawnCell(6,1,{size:MONSTER_DB[entry.id].size||1,allowResources:true});
  if(rtRunSpawn(entry))state.pending.splice(state.pending.indexOf(entry),1);
 }
 singleStepPlan();
 updateFloorUI();
}
function counterHelp(){
 const controls='WASD 走格 · 方向键射击 · 黄箭头逆向移动招架 · 青框起步闪避 · 侧射冲锋本体';
 document.getElementById('start-menu-subtitle').textContent='单步反制 · 我动敌动 · 单房间逐层推进';
 document.getElementById('start-menu-controls').textContent=controls+' · 清场后 G 前进';
 document.getElementById('help-details').textContent=controls+'。V5 怪物使用独立副本。红格是本回合危险区，黄格逆向移动会留在原地反击。离开激光枪口或飞弹前方第一格且无伤可触发子弹时间。侧击正在冲锋的怪物使其眩晕两整回合。高级近战者的 3+3 重击没有额外预警回合。E 炸弹，Esc 设置。'+(RT_IS_ARENA?'R 重试。':'清完波次按 G 或走上梯子前进，M 查看地图，R 返回开始菜单。');
}
function counterMonsterHelp(id){
 if(id.startsWith('step_v5_'))return counterV5Help({cfgId:id});
 const kind=stepVariantKind({cfgId:id});
 return ({fixed:'激光沿直线发射，贴枪口闪开可触发子弹时间。',mobile:'飞弹每回合前进 3 格。',small_mobile:'飞弹每回合前进 3 格。',
  fighter:'直线斩 2 格，按来袭反方向的移动键原地招架。',charger:'每回合冲锋 3 格，侧射冲锋中的本体可打断。',
  small:'贴身普通近战，只能躲避。',big:'贴身普通近战，死亡后分裂。',bomber:'保留自爆范围，需躲避。',
  x:'斜向激光，紧邻枪口闪避。',cross:'十字激光，紧邻枪口闪避。'})[kind];
}
function counterPath(m,dir,charge=false){
 const cells=[];
 const v5=counterIsV5(m)||m.v5;
 const speed=charge&&v5?COUNTER_V5_CONFIG.chargeSpeed:COUNTER_STEP.speed;
 for(let i=1;i<=speed;i++){
  const c=stepVariantCell(m,dir,i);
  if(v5&&!charge){
   if(c.col<0||c.row<0||c.col>=COLS||c.row>=ROWS)break;
   cells.push(c);
   if(singleStepBlocksBullet(c.col,c.row)||monsters.some(o=>o.id!==m.id&&o.hp>0&&isInMonsterFootprint(o,c.col,c.row)))break;
   continue;
  }
  if(charge?!singleStepLegal(m,c.col,c.row):singleStepBlocksBullet(c.col,c.row))break;
  cells.push(c);
 }
 return cells;
}
function counterAttack(m,target){
 const d=stepEnemyDefinition(m);
 if(!d)return null;
 if(d.counterVersion===5)return counterV5Attack(m,target);
 const kind=stepVariantKind(m);
 const dc=target.col-m.col,dr=target.row-m.row;
 const dir={dx:Math.sign(dc),dy:Math.sign(dr)};
 let type=d.mode,cells,counter;
 if(type==='blast'||type==='fan'){
  cells=stepEnemyCells(m,target);
  counter=type==='blast'?'blast':'laser';
 }else{
  if((dc&&dr)||(!dc&&!dr))return null;
  const distance=Math.abs(dc)+Math.abs(dr);
  if(kind==='charger'){
   if(distance>d.range)return null;
   cells=counterPath(m,dir,true);
   if(cells.length<Math.min(distance,COUNTER_STEP.speed))return null;
   counter='rush';
  }else if(kind==='mobile'||kind==='small_mobile'){
   if(distance>Math.max(d.chase,d.range+COUNTER_STEP.speed)||singleStepRay(m,dir.dx,dir.dy,distance).length<distance)return null;
   cells=counterPath(m,dir);
   counter='projectile';
  }else{
   counter=kind==='fighter'?'parry':kind==='fixed'?'laser':'melee';
   type=counter==='laser'?'shot':'strike';
   const range=counter==='laser'?Math.max(COLS,ROWS):counter==='parry'?2:1;
   cells=singleStepRay(m,dir.dx,dir.dy,range);
  }
 }
 if(!cells.length||(!['projectile','rush'].includes(counter)&&!cells.some(c=>stepVariantCellMatches(c,target))))return null;
 return {type,counter,dir,cells,origin:{col:m.col,row:m.row},attackColor:counter==='parry'?'yellow':'red'};
}
function counterResolve(m,p){
 if(p.v5&&p.shape)return {...p,cells:counterV5Shape(m,p.dir,p.shape)};
 if(p.type==='fan'||p.type==='blast')return null;
 const cells=p.counter==='rush'?counterPath(m,p.dir,true):p.counter==='projectile'?counterPath(m,p.dir):
  singleStepRay(m,p.dir.dx,p.dir.dy,p.counter==='laser'?Math.max(COLS,ROWS):p.counter==='parry'?2:1);
 return {...p,cells:cells.slice(0,p.cells.length)};
}
function counterNotice(m,text,at=performance.now()){
 damageNumbers.push({x:m.px,y:m.py-12,text,life:.65,maxLife:.65,showAt:at,vx:0,vy:-14,color:'#ffe382'});
 recordRunStat('interrupts');
}
function counterParry(dir){
 for(const m of monsters){
  const p=singleStepAttackPreview(m);
  if(p?.counter!=='parry'||p.dir.dx!==-dir.dx||p.dir.dy!==-dir.dy||!p.cells.some(c=>stepVariantCellMatches(c,player)))continue;
  SINGLE_STEP.plans.set(m.id,{type:'counter-parried',cells:[]});
  counterNotice(m,'招架反击');
  SFX.hit();
  weaponDamageMonster(m,playerStats.attack*STEP_BASE_STATS.fireRate,performance.now(),0);
  return true;
 }
 return false;
}
function counterSideHit(m,at,dir){
 const p=SINGLE_STEP.plans.get(m.id);
 if(!dir||m.hp<=0||!p?.charging||dir.dx*p.dir.dx+dir.dy*p.dir.dy!==0)return;
 delete m.arenaDelayedMove;
 // 普通射击的当回合还要结算一次敌方行动。时停或额外射击没有该次结算。
 const skip=Number(!SINGLE_STEP.bonus&&!arenaEffects.freeAction);
 SINGLE_STEP.plans.set(m.id,{type:'counter-stun',remaining:COUNTER_STEP.stun+skip,cells:[]});
 counterNotice(m,'打断',at);
}
function counterNext(m,p){
 if(p.type==='counter-newborn')return null;
 if(p.type==='counter-stun')return p.remaining>1?{...p,remaining:p.remaining-1}:null;
 const speed=p.v5?COUNTER_V5_CONFIG.chargeSpeed:COUNTER_STEP.speed;
 if(p.counter==='rush'&&p.cells.length===speed&&stepVariantCellMatches(m,p.cells.at(-1))){
  const cells=counterPath(m,p.dir,true);
  if(cells.length)return {...p,charging:true,cells,origin:{col:m.col,row:m.row}};
 }
 if(p.type==='counter-parried'||p.counter&&(p.recover??stepEnemyDefinition(m).recover))return {type:'recover',cells:[]};
 return null;
}
function counterLaserFirst(m,p,c){
 if(p.counter!=='laser'&&!(p.type==='boss-phase'&&p.stage==='beam'))return false;
 return p.cells.some(q=>stepVariantCellMatches(q,c))&&singleStepFootprint(m).some(q=>Math.max(Math.abs(q.col-c.col),Math.abs(q.row-c.row))===1);
}
function counterFly(b,cells,launch=false){
 if(!cells.length&&!stepVariantCellMatches(player,b))return;
 const hit=(!launch&&stepVariantCellMatches(player,b))?b:cells.find(c=>stepVariantCellMatches(c,player));
 const to=hit||cells.at(-1);
 if(!to)return;
 const blocked=b.v5&&singleStepBlocksBullet(to.col,to.row);
 const occupied=b.v5&&monsters.some(o=>o.id!==b.id&&o.hp>0&&isInMonsterFootprint(o,to.col,to.row));
 const continues=!hit&&!blocked&&!occupied&&cells.length===COUNTER_STEP.speed&&counterPath({...to,v5:b.v5,id:b.id},b.dir).length>0;
 singleStepVisualShot(b,to,false,b.dir,{impact:!continues});
 if(blocked&&tileData[to.col+','+to.row])weaponDamageTerrain(to.col,to.row);
 if(hit){
  if(tileData[player.col+','+player.row])weaponDamageTerrain(player.col,player.row);
  else damagePlayer(1,b.id);
 }else if(continues){
  const shot=SINGLE_STEP.shots.at(-1);
  COUNTER_STEP.bullets.push({...to,id:b.id,v5:b.v5,dir:b.dir,showAt:shot.start+shot.travel});
 }
}
function counterAdvanceBullets(old,moved,avoided){
 let count=0;
 for(const b of COUNTER_STEP.bullets.splice(0)){
  const cells=counterPath(b,b.dir);
  if(moved&&cells.length&&stepVariantCellMatches(old,cells[0])&&!cells.some(c=>stepVariantCellMatches(c,player))){
   count++;
   const shooter=monsters.find(m=>m.id===b.id);
   if(shooter)avoided.push(shooter);
  }
  counterFly(b,cells);
 }
 return count;
}
function counterDrawBullets(now){
 for(const b of COUNTER_STEP.bullets){
  if(now<b.showAt)continue;
  const p=gridToPixel(b.col,b.row);
  ctx.save();ctx.translate(p.x,p.y);ctx.rotate(Math.atan2(b.dir.dy,b.dir.dx));
  scrapDraw('remote',-6.6,-7.5,13.2,15);ctx.restore();
 }
}
function counterMonsterName(m){
 if(!COUNTER_STEP.enabled)return m.name;
 const plan=SINGLE_STEP.plans.get(m.id);
 if(plan?.type==='counter-stun')return m.name+' · 晕 '+plan.remaining;
 if(plan?.counter==='rush')return m.name+(plan.charging?' · 冲锋中':' · 蓄力');
 if(plan?.counter==='parry'&&singleStepAttackPreview(m)?.cells.some(c=>stepVariantCellMatches(c,player))){
  const {dx,dy}=plan.dir;
  return m.name+' · '+(dx>0?'A':dx<0?'D':dy>0?'W':'S')+' 招架';
 }
 return m.name;
}
function counterDrawCues(){
 ctx.save();
 const outline=c=>{
  const q=cellRect(c.col,c.row);
  ctx.lineWidth=1;ctx.strokeStyle='#72ffed';ctx.strokeRect(q.xL+1.5,q.yT+1.5,q.w-3,q.h-3);
 };
 for(const b of COUNTER_STEP.bullets){
  const first=counterPath(b,b.dir)[0];if(first)outline(first);
 }
 for(const m of monsters){
  const p=singleStepAttackPreview(m);
  if(!p)continue;
  if(p.counter==='parry'){
   const {dx,dy}=p.dir;
   for(const c of p.cells){
    const q=cellRect(c.col,c.row);
    ctx.save();ctx.translate(q.cx-dx*CELL*.36,q.cy-dy*CELL*.36);ctx.rotate(Math.atan2(dy,dx));
    ctx.strokeStyle='#ffdf77';ctx.lineWidth=1.3;ctx.beginPath();ctx.moveTo(-1,-3);ctx.lineTo(2,0);ctx.lineTo(-1,3);ctx.stroke();ctx.restore();
   }
  }
  else if(p.counter==='laser'||p.stage==='beam')for(const c of p.cells)if(counterLaserFirst(m,p,c))outline(c);
 }
 ctx.restore();
}
