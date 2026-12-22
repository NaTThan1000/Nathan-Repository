// 先记录直击叠层，再判死亡，以便致命的一枪也能引爆寄生弹。
function counterWeaponHit(m,damage,ammo,short,at,lane){
 const plan=SINGLE_STEP.plans.get(m.id);
 if(plan?.type==='counter-stun'&&trialPassive('weakPoint'))damage++;
 if(ammo.includes('parasite')){
  const charge=m.arenaParasite||={stacks:0};
  charge.stacks++;
 }
 weaponDamageMonster(m,damage,at,lane);
 if(m.arenaParasite?.stacks>=3)arenaParasiteBlast(m,at,lane);
 if(short&&m.hp>0&&plan&&!plan.charging&&singleStepIsAttackPlan(plan)){
  SINGLE_STEP.plans.set(m.id,{type:'recover',cells:[]});
  arenaEffectNotice('短路 · 取消攻击');
 }
 return damage;
}

// 反制玩法独立覆盖道具表，切换前把原引用交还给共用的目录和读档流程。
let counterOriginalCatalog=null;
function counterRestoreCatalog(){
 if(!counterOriginalCatalog)return;
 if(ITEMS_DB===counterOriginalCatalog.active)ITEMS_DB=counterOriginalCatalog.base;
 counterOriginalCatalog=null;
}
function counterApplyCatalog(){
 if(!ITEMS_DB.single_step_attack)return;
 const base=ITEMS_DB;
 ITEMS_DB={...base};
 counterOriginalCatalog={base,active:ITEMS_DB};
 for(const id of COUNTER_ITEMS.disabled){
  if(!RT_IS_ARENA||!COUNTER_ITEMS.arenaOnly.includes(id))delete ITEMS_DB[id];
 }
 for(const [id,changes] of Object.entries(COUNTER_ITEMS.updated)){
  ITEMS_DB[id]={...base[id],...cloneHistoryValue(changes)};
 }
 for(const item of COUNTER_ITEMS.added)ITEMS_DB[item.id]=cloneHistoryValue(item);
}
const counterEligibleBase=isEligibleItemDrop;
isEligibleItemDrop=function(id){
 if(COUNTER_STEP.enabled&&id==='trial_weapon_triple'&&!trialPassive('sticky')&&!trialPassive('parasite'))return false;
 return counterEligibleBase(id);
};

function counterResetPills(){
 arenaEffects.floorAttack=arenaEffects.killPill=arenaEffects.hurtPill=0;
}
function counterPill(key,threshold){
 const count=arenaEffects[key];
 if(count>=2*threshold)return;
 if(++arenaEffects[key]%threshold===0){
  arenaEffects.floorAttack++;
  recalcAllStats();
  arenaEffectNotice('本大层攻击 +1');
 }
}
function counterItemProgress(){
 const a=arenaEffects,parts=[];
 parts.push('射速 '+counterRate('shoot')+'% · 移速 '+counterRate('move')+'%');
 for(const [key,label,steps] of [['killPill','狂暴',5],['hurtPill','浴血',2]]){
  if(trialPassive(key))parts.push(label+' +'+Math.floor(a[key]/steps)+(a[key]===steps*2?' 满':' · '+a[key]%steps+'/'+steps));
 }
 if(trialPassive('short'))parts.push(a.shortCount===2?'短路就绪':'短路 '+a.shortCount+'/3');
 if(trialPassive('unstable'))parts.push(a.unstableShots===3?'霰弹就绪':'霰弹 '+a.unstableShots+'/4');
 if(trialPassive('bombBaby'))parts.push('返弹 '+a.bombCount+'/4');
 if(trialPassive('brace'))parts.push(a.braceUsed?'防冲已用':'防冲就绪');
 if(a.returnCell&&SINGLE_STEP.bonus)parts.push('首步可免费返回');
 return parts.join('　');
}
function counterProgressHUD(){
 let display=document.getElementById('counter-progress');
 const text=COUNTER_STEP.enabled?counterItemProgress():'';
 if(!display&&!text)return;
 if(!display){
  display=document.createElement('div');
  display.id='counter-progress';
  display.style.cssText='font:bold 13px/1.5 Microsoft YaHei UI,sans-serif;color:#ffda83;padding:2px 8px;white-space:normal';
  document.getElementById('item-bar').after(display);
 }
 if(display.textContent!==text)display.textContent=text;
 display.hidden=!text;
}

function counterRunGun(dx,dy){
 if(SINGLE_STEP.bonus||arenaEffects.freeAction)return;
 const options=[];
 for(const [x,y]of STEP_CARDINAL){
  const ray=singleStepRay(player,x,y,playerStats.range,true);
  const target=ray.find(c=>monsters.some(m=>m.hp>0&&isInMonsterFootprint(m,c.col,c.row)));
  if(target)options.push({x,y,score:ray.indexOf(target)*2+Number(dx!==x||dy!==y)});
 }
 if(!options.length)return;
 const {x,y}=options.sort((a,b)=>a.score-b.score)[0];
 weaponShootRay(player,x,y,1,playerStats.range,{start:performance.now()});
}

function counterParryEffects(m,dir){
 const at=performance.now();
 const damage=playerStats.attack+Number(trialPassive('parryPower'));
 const hits=[m];
 if(trialPassive('parryPierce')){
  for(let i=1;i<=2;i++){
   const c=stepVariantCell(m,dir,i);
   if(singleStepBlocksBullet(c.col,c.row))break;
   const target=monsters.find(o=>o.hp>0&&isInMonsterFootprint(o,c.col,c.row));
   if(target&&!hits.includes(target))hits.push(target);
   counterFlashCell(c,at);
  }
 }
 for(const target of hits)if(target.hp>0)weaponDamageMonster(target,damage,at,0);
 if(trialPassive('parryPush')&&m.hp>0)arenaKnockback(m,dir.dx,dir.dy);
 if(trialPassive('parryShot')&&hasMonstersAlive())arenaEffects.shootCredit=1;
}

// 弹道在原站位转弯，第一格已消耗一次飞行距离。
function counterDeflection(b,cells){
 const old=arenaEffects.dodgeFrom;
 if(!old||!cells.length||!stepVariantCellMatches(cells[0],old)||!trialPassive('deflect'))return null;
 const dir={dx:old.col-player.col,dy:old.row-player.row};
 if(Math.abs(dir.dx)+Math.abs(dir.dy)!==1||dir.dx*b.dir.dx+dir.dy*b.dir.dy!==0||isMonsterAt(old.col,old.row))return null;
 singleStepVisualShot(b,old,false,b.dir,{impact:false});
 const shot=SINGLE_STEP.shots.at(-1);
 counterFlashRay(shot,[old]);
 const turn={...b,...old,dir};
 return {turn,cells:counterPath(turn,dir).slice(0,COUNTER_STEP.speed-1),start:shot.start+shot.travel};
}
