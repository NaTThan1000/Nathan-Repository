// 先记录直击叠层，再判死亡，以便致命的一枪也能引爆寄生弹。
function counterWeaponHit(m,damage,ammo,short,at,lane){
 const plan=SINGLE_STEP.plans.get(m.id);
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
  if(COUNTER_ITEMS.disabled.includes(id)&&!(RT_IS_ARENA&&COUNTER_ITEMS.arenaOnly.includes(id)))continue;
  ITEMS_DB[id]={...base[id],...cloneHistoryValue(changes)};
 }
 for(const item of COUNTER_ITEMS.added)if(!COUNTER_ITEMS.disabled.includes(item.id))ITEMS_DB[item.id]=cloneHistoryValue(item);
 for(const [id,balance] of Object.entries(COUNTER_ITEMS.balance.items)){
  if(ITEMS_DB[id])ITEMS_DB[id]={...ITEMS_DB[id],quality:balance.quality,counterDropWeight:balance.weight,price:balance.price};
 }
}
const counterEligibleBase=isEligibleItemDrop;
isEligibleItemDrop=function(id){
 if(COUNTER_STEP.enabled&&id==='trial_weapon_dual'&&playerInventory.includes('trial_weapon_triple'))return false;
 return counterEligibleBase(id);
};

// 先按来源抽品质，再在合格品质内按道具权重抽取。
// 已耗尽品质退出本次抽取，其余品质按原比例归一。
function counterWeightedPick(entries,random=Math.random()){
 const total=entries.reduce((sum,[,weight])=>sum+weight,0);
 if(total<=0)return null;
 let roll=Math.min(.999999999999,Math.max(0,random))*total;
 return (entries.find(([,weight])=>(roll-=weight)<0)||entries.at(-1))?.[0]??null;
}
function counterRollItem(qualityOverride,source='item_drop_default',ids=ITEM_POOL_ALL){
 const eligible=ids.filter(id=>ITEMS_DB[id]&&isEligibleItemDrop(id)&&
  (RT_IS_ARENA||id!=='single_step_attack'));
 const groups=Object.fromEntries(['common','rare','legendary'].map(quality=>[quality,
  eligible.filter(id=>ITEMS_DB[id].quality===quality).map(id=>[id,ITEMS_DB[id].counterDropWeight??1])]));
 const weights=COUNTER_ITEMS.balance.sources[source]||COUNTER_ITEMS.balance.sources.item_drop_default;
 const available=Object.entries(weights).filter(([quality,weight])=>weight>0&&groups[quality]?.length);
 const quality=qualityOverride&&groups[qualityOverride]?.length?qualityOverride:counterWeightedPick(available);
 return quality?counterWeightedPick(groups[quality]):null;
}
const counterOriginalRollItem=rollItem;
rollItem=function(quality,source){
 return COUNTER_STEP.enabled?counterRollItem(quality,source):counterOriginalRollItem(quality,source);
};

function counterBuildShop(room){
 if(room._shopSlots)return;
 room._counterEquipmentBought=false;
 const config=COUNTER_V5_CONFIG.economy;
 const stats=counterRollItem(null,'item_drop_shop_stock',config.statItems);
 const builds=ITEM_POOL_ALL.filter(id=>!config.statItems.includes(id)&&id!==stats);
 const build=counterRollItem(null,'item_drop_shop_stock',builds)||
  counterRollItem(null,'item_drop_shop_stock',config.statItems.filter(id=>id!==stats));
 const slots=[stats,build].filter(Boolean).map((id,i)=>({
  col:4+i*4,row:2,type:'item',cfgId:id,sold:false,priceCol:4+i*4,priceRow:3,price:ITEMS_DB[id].price
 }));
 config.shopResources.forEach(({id,price},i)=>{
  if(RESOURCE_DB[id])slots.push({col:3+i*3,row:4,type:'resource',cfgId:id,sold:false,priceCol:3+i*3,priceRow:5,price});
 });
 room._shopSlots=slots;
}

// 宝箱只提供能独立改变当前射击的候选，选一件后收回另一件。
function counterSpawnTreasureChoice(room){
 const ids=COUNTER_V5_CONFIG.progression.treasurePool.filter(id=>ITEMS_DB[id]&&isEligibleItemDrop(id));
 const choices=[];
 for(let i=0;i<2;i++){
  const id=counterRollItem(null,'item_drop_treasure_room',ids.filter(id=>!choices.includes(id)));
  if(id)choices.push(id);
 }
 for(const [i,id] of choices.entries()){
  spawnItemOnGrid(i?8:4,3,id);
  const item=itemsOnGround.at(-1);if(item)item.counterChoice=true;
 }
 room.itemSpawned=true;
 arenaEffectNotice('宝箱二选一 · 拾取后另一件消失');
}
function counterPickupChoice(item){
 if(!COUNTER_STEP.enabled||!item.counterChoice)return false;
 applyItem(item.cfgId);
 itemsOnGround=itemsOnGround.filter(i=>!i.counterChoice);
 updateItemBar();return true;
}

function counterArrangeStats(){
 const stats=document.querySelector('.scrap-stats');
 if(!stats)return;
 let core=document.getElementById('counter-core-stats'),speed=document.getElementById('counter-speed-stats');
 if(!core){
  core=document.createElement('div');core.id='counter-core-stats';stats.append(core);
  speed=document.createElement('div');speed.id='counter-speed-stats';stats.append(speed);
  const move=document.createElement('div');move.className='scrap-stat';move.id='counter-move-stat';
  move.innerHTML=scrapIcon('mp')+'<span class="scrap-stat-name">移速</span><span id="counter-move-rate"></span>';
  speed.append(move);
 }
 if(stats.dataset.counterLayout!==String(COUNTER_STEP.enabled)){
  core.hidden=speed.hidden=!COUNTER_STEP.enabled;
  if(COUNTER_STEP.enabled){
   for(const id of ['scrap-atk','scrap-range','step-agility','step-luck'])core.append(document.getElementById(id).parentElement);
   speed.append(document.getElementById('counter-move-stat'),document.getElementById('step-fire-rate').parentElement);
  }else{
   for(const id of ['scrap-atk','scrap-range','step-fire-rate','step-agility','step-luck'])stats.append(document.getElementById(id).parentElement);
  }
  stats.dataset.counterLayout=String(COUNTER_STEP.enabled);
 }
 const value=document.getElementById('counter-move-rate');
 if(COUNTER_STEP.enabled&&value.textContent!==counterRate('move')+'%')value.textContent=counterRate('move')+'%';
 const shoot=document.getElementById('step-fire-rate');
 if(COUNTER_STEP.enabled&&shoot.textContent!==counterRate('shoot')+'%')shoot.textContent=counterRate('shoot')+'%';
}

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
 const weapon=playerInventory.map(id=>ITEMS_DB[id]).filter(item=>['pattern','body','trajectory'].includes(item?.weaponTrial?.slot));
 parts.push(COUNTER_STEP.parryWait?'招架 0/1 · 还需'+COUNTER_STEP.parryWait+'回合':'招架 1/1 · 就绪');
 parts.push('武器 '+(weapon.map(item=>item.name).join('＋')||'普通枪'));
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
 counterArrangeStats();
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
 weaponShootRay(player,x,y,playerStats.attack,playerStats.range,{start:performance.now()});
}

function counterParryEffects(targets,dir,at,movingBoss){
 const damage=playerStats.attack;
 const adjacent=monsters.find(m=>m.hp>0&&!stepBossKind(m)&&m.col===player.col+dir.dx&&m.row===player.row+dir.dy);
 for(const m of targets){
  if(!m||m.hp<=0)continue;
  const hits=new Set();
  if(trialPassive('parryPierce')){
   for(let i=1;i<=2;i++){
    const c=stepVariantCell(m,dir,i);
    if(singleStepBlocksBullet(c.col,c.row))break;
    const target=monsters.find(o=>o!==m&&o.hp>0&&isInMonsterFootprint(o,c.col,c.row));
    if(target)hits.add(target);
    counterFlashCell(c,at);
   }
  }
  weaponDamageMonster(m,damage*(trialPassive('parryPower')?2:1),at,0);
  for(const target of hits)if(target.hp>0)weaponDamageMonster(target,damage,at,0);
 }
 if(adjacent?.hp>0&&targets.includes(adjacent)){
  for(let i=0;i<1+Number(trialPassive('parryPush'));i++)arenaKnockback(adjacent,dir.dx,dir.dy);
 }
 const col=player.col+dir.dx,row=player.row+dir.dy;
 if(!movingBoss&&currentRoomGrid[col]?.[row]===TILE.FLOOR&&!isMonsterAt(col,row)){
  player.col=col;player.row=row;
  const q=gridToPixel(col,row);player.targetPx=q.x;player.targetPy=q.y;player.animTime=0;
 }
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
