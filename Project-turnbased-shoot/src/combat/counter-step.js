// 单步反制沿用原有计划、行动、武器、状态和绘制流程。
const STEP_INITIAL_RULES=new URLSearchParams(location.search).get('rules')||'counter';
const COUNTER_STEP={
 enabled:!RT_IS_ARENA&&STEP_INITIAL_RULES==='counter',
 bullets:[],speed:3,parryWait:0,dodgeStart:null,
};
function counterHelp(){
 const controls='WASD 走格 · 方向键射击 · 逆黄箭头移动招架 · 从白框无伤闪避';
 document.getElementById('start-menu-subtitle').textContent='单步反制 · 我动敌动 · '+(RT_IS_ARENA?'自由布置':'每层多波，虚线预告 → 骷髅 → 降临');
 document.getElementById('start-menu-controls').textContent=controls+' · 蓝靴／黄弹显示已存额外次数 · 清场后 G 前进';
 document.getElementById('help-details').textContent=controls+'。蓝靴和黄弹分别储存额外移动和射击，换操作保留，使用时敌人不动。从白框走到危险格时先用额外步，继续移动到安全格仍可精准闪避，射击会中断。招架或直接闪到安全格会推进敌人，保留额外移动。子弹时间优先消耗白色次数。红格预告危险。逆黄箭头移动可招架同方向攻击，反伤并推进，贴身击退，飞弹原路反射至首个敌人或障碍。招架后经过4个普通战斗回合恢复，暗红箭头表示尚未恢复。远程与冲锋的白框可触发子弹时间。冲锋每次3格，仅本段最远格标白框，迎射使下一段少走1格。Boss不会被推开，招架落地攻击会向外弹开。E 炸弹，Esc 设置。'+(RT_IS_ARENA?'R 重试。':'清完波次按 G 或走上梯子前进，M 查看地图，R 返回开始菜单。');
}
function counterMonsterHelp(id){
 if(id.startsWith('step_v5_'))return counterV5Help({cfgId:id});
 const kind=stepVariantKind({cfgId:id});
 return ({fixed:'激光沿直线发射，贴枪口闪开可触发子弹时间。',mobile:'飞弹每回合前进 3 格。',small_mobile:'飞弹每回合前进 3 格。',
  fighter:'直线斩 2 格，按来袭反方向的移动键推进招架。',charger:'每回合冲锋 3 格，可迎击或从本段最远格闪避。',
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
 return {type,counter,dir,cells,origin:{col:m.col,row:m.row},attackColor:'red'};
}
function counterResolve(m,p){
 if(p.v5&&p.shape)return {...p,cells:counterV5Shape(m,p.dir,p.shape)};
 if(p.type==='fan'||p.type==='blast')return null;
 const cells=p.counter==='rush'?counterPath({...m,counterSlow:p.slow},p.dir,true):p.counter==='projectile'?counterPath(m,p.dir):
  singleStepRay(m,p.dir.dx,p.dir.dy,p.counter==='laser'?Math.max(COLS,ROWS):p.counter==='parry'?2:1);
 return {...p,cells:cells.slice(0,p.cells.length)};
}
// 预告与输入用同一套来向。落点内部有两个朝向中心的正交按键。
function counterIncoming(m,p,c){
 if(p.stage==='jump'||p.stage==='slam'){
  const x=c.col-p.to.col-.5,y=c.row-p.to.row-.5;
  return counterAxes(x,y,true);
 }
 if(p.stage==='diagonal'){
  const i=p.path.findIndex(to=>singleStepFootprint(m,to.col,to.row).some(q=>stepVariantCellMatches(c,q)));
  if(i<0)return [];
  const from=i?p.path[i-1]:m;
  return counterAxes(p.path[i].col-from.col,p.path[i].row-from.row,true);
 }
 return p.dir?[p.dir]:[];
}
function counterAxes(x,y,both){
 const dirs=[];
 if(Math.abs(x)>=Math.abs(y)&&x)dirs.push({dx:Math.sign(x),dy:0});
 if((Math.abs(y)>Math.abs(x)||both&&Math.abs(y)===Math.abs(x))&&y)dirs.push({dx:0,dy:Math.sign(y)});
 return dirs;
}
function counterReflect(dir,at){
 let to,target;
 for(let n=1;n<Math.max(COLS,ROWS);n++){
  const cell=stepVariantCell(player,dir,n);
  if(!stepBossInRoom(cell))break;
  to=cell;
  if(singleStepBlocksBullet(cell.col,cell.row))break;
  target=monsters.find(m=>m.hp>0&&isInMonsterFootprint(m,cell.col,cell.row));
  if(target)break;
 }
 singleStepVisualShot(player,to,true,dir,{start:at});
 return target;
}
function counterParry(dir){
 if(COUNTER_STEP.parryWait)return false;
 const incoming=d=>d.dx===-dir.dx&&d.dy===-dir.dy;
 const covers=c=>stepVariantCellMatches(c,player);
 const hits=[];
 for(const m of monsters){
  const p=singleStepAttackPreview(m,{ignorePause:true});
  if(p?.cells.some(covers)&&counterIncoming(m,p,player).some(incoming))hits.push({m,p});
 }
 const bullets=COUNTER_STEP.bullets.filter(b=>incoming(b.dir)&&counterPath(b,b.dir).some(covers));
 if(!hits.length&&!bullets.length)return false;
 COUNTER_STEP.parryWait=COUNTER_V5_CONFIG.parryRecovery;
 recordRunStat('parries');
 const at=performance.now(),targets=[];
 const movingBoss=hits.some(({p})=>['jump','slam','diagonal'].includes(p.stage));
 for(const {m,p} of hits){
  if(p.type==='boss-phase'){
   // 保留移动及原行动序列，免除这一招的伤害。
   SINGLE_STEP.plans.set(m.id,{...p,guardDir:dir});
  }else SINGLE_STEP.plans.set(m.id,{type:'counter-parried',cells:[]});
  targets.push(p.counter==='projectile'?counterReflect(dir,at):m);
 }
 if(bullets.length){
  COUNTER_STEP.bullets=COUNTER_STEP.bullets.filter(b=>!bullets.includes(b));
  for(const b of bullets)targets.push(counterReflect(dir,at));
 }
 SFX.hit();
 damageNumbers.push({x:player.px,y:player.py-23,text:'招架',life:.65,maxLife:.65,vx:0,vy:-14,color:'#ffe382'});
 counterParryEffects(targets,dir,at,movingBoss);
 return true;
}
function counterFrontalHit(m,dir){
 const p=SINGLE_STEP.plans.get(m.id);
 if(!dir||m.hp<=0||p?.counter!=='rush'||!p.v5||dir.dx*p.dir.dx+dir.dy*p.dir.dy!==-1)return;
 p.slow=true;p.cells=counterPath({...m,counterSlow:true},p.dir,true);
}
function counterNext(m,p){
 if(p.type==='counter-newborn')return null;
 // 完整休息结束后仍不预告；再推进一次普通回合才选择下一行动。
 if(p.type==='recover')return {type:'prepare',cells:[]};
 const speed=p.v5?COUNTER_V5_CONFIG.chargeSpeed:COUNTER_STEP.speed;
 if(p.counter==='rush'&&p.cells.length===speed-Number(!!p.slow)&&stepVariantCellMatches(m,p.cells.at(-1))){
  const cells=counterPath(m,p.dir,true);
  if(cells.length)return {...p,_counterDodgeClaimed:false,slow:false,charging:true,cells,origin:{col:m.col,row:m.row}};
 }
 if(p.type==='counter-parried'||p.counter&&(p.recover??stepEnemyDefinition(m).recover))return {type:'recover',cells:[]};
 return null;
}
function counterLaserFirst(m,p,c){
 if(p.guardDir)return false;
 if(p.stage==='diagonal')return singleStepFootprint(m,p.path[0].col,p.path[0].row).some(q=>stepVariantCellMatches(q,c));
 if(p.counter==='rush')return !!p.cells.length&&stepVariantCellMatches(p.cells.at(-1),c);
 if(p.counter==='projectile')return !!p.cells[0]&&stepVariantCellMatches(p.cells[0],c);
 if(p.counter!=='laser'&&!(p.type==='boss-phase'&&p.stage==='beam'))return false;
 return p.cells.some(q=>stepVariantCellMatches(q,c))&&singleStepFootprint(m).some(q=>Math.max(Math.abs(q.col-c.col),Math.abs(q.row-c.row))===1);
}
// 只读当前预告。任一攻击还覆盖落点，就先花额外步，保留本次连续移动的起点。
function counterDodgeStep(from,to){
 const spikes=!trialPassive('boots');
 let eligible=spikes&&singleStepSpikeAt(from.col,from.row)==='warning';
 let danger=spikes&&currentRoomGrid[to.col]?.[to.row]===TILE.SPIKE&&
  STEP_SPIKE_CYCLE[(SINGLE_STEP.spikeTurn+1)%STEP_SPIKE_CYCLE.length]==='extended';
 const covers=c=>stepVariantCellMatches(c,to);
 for(const b of COUNTER_STEP.bullets){
  const cells=counterPath(b,b.dir);
  if(!b._counterDodgeClaimed&&cells.length&&stepVariantCellMatches(cells[0],from))eligible=true;
  if(covers(b)||cells.some(covers))danger=true;
 }
 for(const m of monsters){
  const plan=singleStepAttackPreview(m);
  if(!plan)continue;
  if(!plan._counterDodgeClaimed&&counterLaserFirst(m,plan,from))eligible=true;
  if(plan.cells.some(covers))danger=true;
 }
 return {eligible,danger};
}
function counterClaimDodge(source){
 if(source._counterDodgeClaimed)return false;
 source._counterDodgeClaimed=true;return true;
}
function counterFly(b,cells,launch=false){
 const deflection=counterDeflection(b,cells);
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
 if(plan?.counter==='rush')return name+(plan.charging?' · 冲锋中':' · 蓄力');
 if(!COUNTER_STEP.parryWait&&plan?.counter==='parry'&&singleStepAttackPreview(m)?.cells.some(c=>stepVariantCellMatches(c,player))){
  const {dx,dy}=plan.dir;
  return name+' · '+(dx>0?'A':dx<0?'D':dy>0?'W':'S')+' 招架';
 }
 return name;
}
