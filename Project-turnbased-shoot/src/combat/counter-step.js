// 单步反制沿用原有计划、行动、武器、状态和绘制流程。这里只保存尚在飞行的敌弹。
const STEP_INITIAL_RULES=new URLSearchParams(location.search).get('rules')||'counter';
const COUNTER_STEP={
 enabled:!RT_IS_ARENA&&STEP_INITIAL_RULES==='counter',
 bullets:[],speed:3,stun:2,
};
function counterHelp(){
 const controls='WASD 走格 · 方向键射击 · 逆黄箭头移动招架 · 从白框闪避 · 侧射流汗的冲锋者';
 document.getElementById('start-menu-subtitle').textContent='单步反制 · 我动敌动 · '+(RT_IS_ARENA?'自由布置':'每层多波，虚线预告 → 骷髅 → 降临');
 document.getElementById('start-menu-controls').textContent=controls+' · 头顶蓝靴／黄弹显示可选次数 · 清场后 G 前进';
 document.getElementById('help-details').textContent=controls+'。V5 怪物使用独立副本。红格是本回合危险区，黄格逆向移动会击退敌人并推进一格，消耗正常回合，不造成基础伤害。离开激光枪口或飞弹前方第一格且无伤可触发子弹时间。迎面射击使下一次冲锋少走一格，最低一格；侧击正在冲锋的怪物使其眩晕两整回合。高级近战者的 3+3 重击没有额外预警回合。E 炸弹，Esc 设置。'+(RT_IS_ARENA?'R 重试。':'清完波次按 G 或走上梯子前进，M 查看地图，R 返回开始菜单。');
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
 const speed=charge&&v5?COUNTER_V5_CONFIG.chargeSpeed-Number(!!m.counterSlow):COUNTER_STEP.speed;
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
 const cells=p.counter==='rush'?counterPath({...m,counterSlow:p.slow},p.dir,true):p.counter==='projectile'?counterPath(m,p.dir):
  singleStepRay(m,p.dir.dx,p.dir.dy,p.counter==='laser'?Math.max(COLS,ROWS):p.counter==='parry'?2:1);
 return {...p,cells:cells.slice(0,p.cells.length)};
}
function counterNotice(m,text,at=performance.now()){
 damageNumbers.push({x:m.px,y:m.py-12,text,life:.65,maxLife:.65,showAt:at,vx:0,vy:-14,color:'#ffe382'});
 recordRunStat('interrupts');
}
function counterParry(dir,beforeParry){
 for(const m of monsters){
  const p=singleStepAttackPreview(m,{ignorePause:true});
  if(p?.counter!=='parry'||p.dir.dx!==-dir.dx||p.dir.dy!==-dir.dy||!p.cells.some(c=>stepVariantCellMatches(c,player)))continue;
  beforeParry?.();
  SINGLE_STEP.plans.set(m.id,{type:'counter-parried',cells:[]});
  counterNotice(m,'推进招架');
  SFX.hit();
  counterParryEffects(m,dir);
  return m;
 }
 return false;
}
function counterSideAngle(p,dx,dy){
 return p?.charging&&dx*p.dir.dx+dy*p.dir.dy===0;
}
function counterCanInterrupt(m){
 const p=SINGLE_STEP.plans.get(m.id);
 if(!p?.charging||m.hp<=0||gameOver)return false;
 const dx=Math.sign(m.col-player.col),dy=Math.sign(m.row-player.row);
 if(Math.abs(dx)+Math.abs(dy)!==1||!counterSideAngle(p,dx,dy))return false;
 const body=equippedWeaponTrial('body'),trajectory=equippedWeaponTrial('trajectory');
 if(equippedWeaponTrial('pattern')==='fork')return false;
 if(SINGLE_STEP.weaponCharge<counterChargeNeed())return false;
 const range=effectiveSingleStepRange(body,trajectory),shells=equippedBulletEffects('shell');
 const options={body,trajectory,shells,start:0,previewHit:(target,x,y)=>target===m&&counterSideAngle(p,x,y)};
 return !!weaponShootRay(player,dx,dy,0,range,options)||
  (shells.includes('fold')&&!!weaponShootRay(player,-dx,-dy,0,range,options));
}
function counterSideHit(m,at,dir){
 const p=SINGLE_STEP.plans.get(m.id);
 if(!dir||m.hp<=0||p?.counter!=='rush')return;
 if(p.v5&&dir.dx*p.dir.dx+dir.dy*p.dir.dy===-1){
  p.slow=true;p.cells=counterPath({...m,counterSlow:true},p.dir,true);
  return;
 }
 if(!counterSideAngle(p,dir.dx,dir.dy))return;
 delete m.arenaDelayedMove;
 // 普通射击的当回合还要结算一次敌方行动。时停或额外射击没有该次结算。
 const skip=Number(!SINGLE_STEP.bonus&&!arenaEffects.freeAction);
 SINGLE_STEP.plans.set(m.id,{type:'counter-stun',remaining:COUNTER_STEP.stun+skip,cells:[]});
 if(trialPassive('tacticalMove'))arenaEffects.moveCredit=1;
 counterNotice(m,'打断',at);
}
function counterNext(m,p){
 if(p.type==='counter-newborn')return null;
 if(p.type==='counter-stun')return p.remaining>1?{...p,remaining:p.remaining-1}:null;
 // 完整休息结束后仍不预告；再推进一次普通回合才选择下一行动。
 if(p.type==='recover')return {type:'prepare',cells:[]};
 const speed=p.v5?COUNTER_V5_CONFIG.chargeSpeed:COUNTER_STEP.speed;
 if(p.counter==='rush'&&p.cells.length===speed-Number(!!p.slow)&&stepVariantCellMatches(m,p.cells.at(-1))){
  const cells=counterPath(m,p.dir,true);
  if(cells.length)return {...p,slow:false,charging:true,cells,origin:{col:m.col,row:m.row}};
 }
 if(p.type==='counter-parried'||p.counter&&(p.recover??stepEnemyDefinition(m).recover))return {type:'recover',cells:[]};
 return null;
}
function counterLaserFirst(m,p,c){
 if(p.counter==='projectile')return !!p.cells[0]&&stepVariantCellMatches(p.cells[0],c);
 if(p.counter!=='laser'&&!(p.type==='boss-phase'&&p.stage==='beam'))return false;
 return p.cells.some(q=>stepVariantCellMatches(q,c))&&singleStepFootprint(m).some(q=>Math.max(Math.abs(q.col-c.col),Math.abs(q.row-c.row))===1);
}
// 一道锁定攻击／一颗飞弹只奖励一次，避免冻结期间往返刷取。
function counterClaimDodge(source){
 if(source._counterDodgeClaimed)return false;
 source._counterDodgeClaimed=true;return true;
}
const counterSpikeDodges=new Set();
function counterClaimSpikeDodge(cell){
 const key=arenaEffects.turn+':'+cell.col+','+cell.row;
 if(counterSpikeDodges.has(key))return false;
 counterSpikeDodges.add(key);return true;
}
function counterQueueDeflection(source,old){
 const dir={dx:old.col-player.col,dy:old.row-player.row};
 if(trialPassive('deflect')&&Math.abs(dir.dx)+Math.abs(dir.dy)===1&&
    dir.dx*source.dir.dx+dir.dy*source.dir.dy===0&&!isMonsterAt(old.col,old.row)){
  source._counterPendingDeflection={cell:{...old},dir};
 }
}
function counterDodgeWithoutEnemyTurn(old,avoided){
 let count=0;
 const escapes=cells=>!cells.some(c=>stepVariantCellMatches(c,player));
 for(const b of COUNTER_STEP.bullets){
  const cells=counterPath(b,b.dir);
  if(cells[0]&&stepVariantCellMatches(cells[0],old)&&!stepVariantCellMatches(b,player)&&escapes(cells)&&counterClaimDodge(b)){
   counterQueueDeflection(b,old);
   count++;const shooter=monsters.find(m=>m.id===b.id);if(shooter)avoided.push(shooter);
  }
 }
 for(const m of monsters){
  const plan=singleStepAttackPreview(m,{ignorePause:true}),saved=SINGLE_STEP.plans.get(m.id);
  if(plan&&saved&&counterLaserFirst(m,plan,old)&&escapes(plan.cells)&&counterClaimDodge(saved)){
   if(plan.counter==='projectile')counterQueueDeflection(saved,old);
   count++;avoided.push(m);
  }
 }
 return count;
}
function counterFly(b,cells,launch=false){
 const pending=b._counterPendingDeflection;delete b._counterPendingDeflection;
 const deflection=counterDeflection(b,cells,pending);
 if(deflection){
  b=deflection.turn;cells=deflection.cells;
  if(!cells.length)return;
 }
 if(!cells.length&&!stepVariantCellMatches(player,b))return;
 const hit=(!launch&&stepVariantCellMatches(player,b))?b:cells.find(c=>stepVariantCellMatches(c,player));
 const to=hit||cells.at(-1);
 if(!to)return;
 const blocked=b.v5&&singleStepBlocksBullet(to.col,to.row);
 const occupied=b.v5&&monsters.some(o=>o.id!==b.id&&o.hp>0&&isInMonsterFootprint(o,to.col,to.row));
 const continues=!hit&&!blocked&&!occupied&&cells.length===COUNTER_STEP.speed-Number(!!deflection)&&counterPath({...to,v5:b.v5,id:b.id},b.dir).length>0;
 singleStepVisualShot(b,to,false,b.dir,{impact:!continues,start:deflection?.start});
 const shot=SINGLE_STEP.shots.at(-1);
 counterFlashRay(shot,cells);
 if(blocked&&tileData[to.col+','+to.row])weaponDamageTerrain(to.col,to.row);
 if(hit){
  if(tileData[player.col+','+player.row])weaponDamageTerrain(player.col,player.row);
  else damagePlayer(1,b.id);
 }else if(occupied){
  const target=monsters.find(o=>o.id!==b.id&&o.hp>0&&isInMonsterFootprint(o,to.col,to.row));
  const acting=arenaEffects.enemyActing;
  arenaEffects.enemyActing=true;
  try{weaponDamageMonster(target,playerStats.attack+(trialPassive('friendlyFire')?2:0),shot.start+shot.travel,0);}
  finally{arenaEffects.enemyActing=acting;}
 }else if(continues){
  COUNTER_STEP.bullets.push({...to,id:b.id,v5:b.v5,dir:b.dir,showAt:shot.start+shot.travel,_counterDodgeClaimed:b._counterDodgeClaimed});
 }
}
function counterAdvanceBullets(old,moved,avoided,bullets=COUNTER_STEP.bullets.splice(0)){
 let count=0;
 for(const b of bullets){
  const cells=counterPath(b,b.dir);
  if(moved&&cells.length&&stepVariantCellMatches(old,cells[0])&&!stepVariantCellMatches(b,player)&&!cells.some(c=>stepVariantCellMatches(c,player))&&counterClaimDodge(b)){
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
 let name='♥ '+Math.max(0,m.hp);
 if(SINGLE_STEP.bonus&&arenaEffects.avoided.has(m.id)&&!arenaEffects.extended&&trialPassive('bulletBonus'))name+=' · 追猎';
 if(m.counterSticky)name+=' · 粘1';
 const plan=SINGLE_STEP.plans.get(m.id);
 if(plan?.type==='counter-stun')return name+' · 晕 '+plan.remaining;
 if(plan?.counter==='rush')return name+(plan.charging?' · 冲锋中':' · 蓄力');
 if(plan?.counter==='parry'&&singleStepAttackPreview(m)?.cells.some(c=>stepVariantCellMatches(c,player))){
  const {dx,dy}=plan.dir;
  return name+' · '+(dx>0?'A':dx<0?'D':dy>0?'W':'S')+' 招架';
 }
 return name;
}
