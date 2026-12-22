// 正式版与自定义场共用 Configs/item-db.json 的单步道具池。
const WEAPON_TRIAL_PREFIX = 'trial_weapon_';
const loadItemCatalog = loadItemDB;
loadItemDB = () => loadItemCatalog('singleStepItems');
isEligibleItemDrop = canPickupItem;
const stepTestHooks = {};
function trialPassive(effect) {
  return playerInventory.includes(WEAPON_TRIAL_PREFIX + effect);
}
function equippedWeaponTrial(slot) {
  return playerInventory.map(id => ITEMS_DB[id]?.weaponTrial).find(item => item?.slot === slot)?.effect;
}
function equippedBulletEffects(slot) {
  return [...new Set(playerInventory.map(id => ITEMS_DB[id]?.weaponTrial)
    .filter(item => item?.slot === slot).map(item => item.effect))];
}
const trialApplyItemBase = applyItem;
applyItem = function(cfgId) {
  const trial = ITEMS_DB[cfgId]?.weaponTrial;
  if (!trial) return trialApplyItemBase(cfgId);
  if (playerInventory.includes(cfgId)) return;
  if (trial.slot && !['shell','ammo'].includes(trial.slot)) {
    playerInventory = playerInventory.filter(id => ITEMS_DB[id]?.weaponTrial?.slot !== trial.slot);
  }
  if (trial.slot === 'trajectory'&&!COUNTER_STEP.enabled) SINGLE_STEP.weaponCharge = 0;
  trialApplyItemBase(cfgId);
  if (trial.effect === 'shield' && tryAddBlueHeart()) {
    playerResources.blueHearts += 1;
    updateResourceUI();
    updateUI();
  }
};

const WEAPON_DIRECTIONS = [[0,-1],[1,-1],[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1]];
const SHOTGUN_PELLETS = 20;
const BURST_INTERVAL = 130;
const SHOT_INTERVAL = 130;
let stepWeaponDamageTotals = null;
function weaponShotgunRange() {
  if(COUNTER_STEP.enabled)return 2;
  return Math.max(1,Math.min(6,Math.floor(playerStats.range*.5)));
}
function effectiveSingleStepRange(body, trajectory) {
  if(COUNTER_STEP.enabled&&body==='shotgun')return 2;
  const extraRange = stepTestHooks.rangeBonus?.(trajectory) ?? 0;
  return body === 'shotgun' ? Math.min(6,weaponShotgunRange()+extraRange)
    : Math.floor(playerStats.range) + (['laser','energy'].includes(body) ? 2 : 0) + extraRange;
}
function weaponVolley(pattern) {
  if (pattern === 'dual') return [[0,.65],[0,.65]];
  if (pattern === 'triple') return [[0,.5],[0,.5],[0,.5]];
  if (pattern === 'fork') return [[-1,1],[1,1]];
  if (pattern === 'trident') return [[0,1],[-1,1],[1,1]];
  if (pattern === 'twin') return [[0,1],[4,1]];
  if (pattern === 'random') {
    const pool = [1,2,3,4,5,6,7], rays = [[0,1]], count = Math.max(1, Math.min(7, 1 + Math.floor(playerStats.luck)));
    for (let i=0;i<count;i++) rays.push([pool.splice(Math.floor(Math.random()*pool.length),1)[0],1]);
    return rays;
  }
  return [[0,1]];
}
function weaponEnergyScale(trajectory, distance, range) {
  const progress = Math.max(0, Math.min(1, (distance - 1) / Math.max(1, range - 1)));
  if (trajectory === 'decay') return 1.45 - .9 * progress;
  if (trajectory === 'gain') return .55 + .9 * progress;
  return 1;
}
function weaponDamageMonster(m, damage, at, lane) {
  if (stepWeaponDamageTotals) {
    // 每个目标按本次行动的累计伤害取整，每次命中仍即时结算差额。
    const previous = stepWeaponDamageTotals.get(m) ?? 0;
    const total = previous + Math.round(damage * 100);
    stepWeaponDamageTotals.set(m, total);
    damage = Math.round(total / 100) - Math.round(previous / 100);
  }
  const firstNumber = damageNumbers.length, firstEvent = stepVisualEvents.length;
  damageMonster(m, damage, {at,lane});
  for (const number of damageNumbers.slice(firstNumber)) {
    number.showAt = at;
    if (lane) {
      number.x += lane * 3;
      number.vx = lane * 2;
    }
  }
  for (const event of stepVisualEvents.slice(firstEvent)) {
    if (event.type === 'death') {
      event.at = at;
      event.weaponHit = true;
    }
  }
  stepVisualEvents.push({type: 'weapon-hit', id: m.id, at});
}
function weaponDamageTerrain(col, row) {
  const terrain = tileData[col+','+row];
  if (terrain?.type === 'poop') hitTile(col,row,terrain.hp);
}
function weaponBlast(col, row, damage, at, lane, {breakRock=false,hurtPlayer=false}={}) {
  const blocked = new Set();
  const inBlast = p => Math.max(Math.abs(p.col-col), Math.abs(p.row-row)) <= 1 && !blocked.has(p.col+','+p.row);
  stepVisualEvents.push({type: 'blast', col, row, at});
  for (let dc = -1; dc <= 1; dc++) for (let dr = -1; dr <= 1; dr++) {
    const terrain = tileData[(col + dc) + ',' + (row + dr)];
    if (terrain) {
      blocked.add((col+dc)+','+(row+dr));
      if (terrain.type !== 'rock' || breakRock) hitTile(col+dc,row+dr,terrain.hp);
    }
  }
  for (const m of [...monsters]) {
    if (m.hp <= 0 || m.jumperVanished || !monsters.includes(m)) continue;
    if (monsterCells(m).some(p=>Math.max(Math.abs(p.col-col),Math.abs(p.row-row))<=1&&(!blocked.has(p.col+','+p.row)||m.movementTags?.includes('飞行')))) {
      weaponDamageMonster(m, damage, at, lane);
    }
  }
  if (hurtPlayer && inBlast(player)) damagePlayer(1);
}
function weaponTrackingDirection(cell, dx, dy, passesTerrain, hit) {
  const forward = WEAPON_DIRECTIONS.findIndex(([x,y]) => x === dx && y === dy);
  // 正交邻格优先，再按与当前方向的夹角排序。
  for (const diagonal of [false,true]) for (const offset of [0,-1,1,-2,2,-3,3,4]) {
    const [x,y] = WEAPON_DIRECTIONS[(forward+offset+8)%8];
    if (Boolean(x && y) !== diagonal) continue;
    const col = cell.col+x, row = cell.row+y;
    if (!passesTerrain && singleStepBlocksBullet(col,row)) continue;
    if (monsters.some(m => m.hp > 0 && !m.jumperVanished && !hit.has(m.id) && isInMonsterFootprint(m,col,row))) {
      return [x,y];
    }
  }
  return [dx,dy];
}
function weaponArcRoute(origin, direct, range) {
  const targets = monsters.filter(m => m !== direct && m.hp > 0 && !m.jumperVanished);
  const terrain = Object.keys(tileData).filter(key => key !== origin.col+','+origin.row).map(key => {
    const [col,row] = key.split(',').map(Number);
    return {col,row,key};
  });
  const nodes = targets.flatMap(m => monsterCells(m).map(cell => ({...cell,m,key:m.id}))).concat(terrain);
  for (let i = nodes.length-1; i > 0; i--) {
    const pick = Math.floor(Math.random()*(i+1));
    [nodes[i],nodes[pick]] = [nodes[pick],nodes[i]];
  }
  const neighbors = new Map(), visited = new Set(), route = [];
  let best = [], bestScore = 0;

  function search(from, hits) {
    const endsOnTerrain = route.length > 0 && !from.m;
    const score = hits*2 + Number(endsOnTerrain);
    if (score > bestScore) {
      bestScore = score;
      best = [...route];
    }
    const remaining = 4-route.length;
    const moreHits = Math.min(remaining,targets.length-hits);
    // 优先命中更多不同怪物；命中数相同时，可以再传到末端障碍。
    const upperBound = (hits+moreHits)*2 + Number(terrain.length > 0 && remaining > moreHits);
    if (!remaining || upperBound <= bestScore) return;
    if (!neighbors.has(from)) {
      neighbors.set(from,nodes.filter(node => Math.abs(node.col-from.col)+Math.abs(node.row-from.row) <= range));
    }
    for (const next of neighbors.get(from)) {
      if (visited.has(next.key)) continue;
      visited.add(next.key);
      route.push(next);
      search(next,hits+Number(!!next.m));
      route.pop();
      visited.delete(next.key);
      if (bestScore >= upperBound) break;
    }
  }
  search(origin,0);
  return best;
}
function weaponArc(origin, damage, direct, at, lane, range) {
  const route = weaponArcRoute(origin,direct,COUNTER_STEP.enabled?2:range);
  const arcDamage = COUNTER_STEP.enabled?1:Math.round(damage*50)/100;
  let from = origin;
  for (const next of route) {
    singleStepVisualShot(from,next,true,{dx:0,dy:0},{beam:true,start:at});
    if (next.m?.hp > 0) {
      if (tileData[next.col+','+next.row]) weaponDamageTerrain(next.col,next.row);
      if(!tileData[next.col+','+next.row]||next.m.movementTags?.includes('飞行'))weaponDamageMonster(next.m,arcDamage,at,lane);
    }
    from = next;
  }
  if (route.length && !from.m) weaponDamageTerrain(from.col,from.row);
}
function weaponShootRay(origin, dx, dy, base, range, {
  trajectory, shell, shells = shell ? [shell] : [], body, ammo, ammunition = ammo ? [ammo] : [],
  start, lane, size = 1, spreadStep, spreadSide = 0, previewHit,
}) {
  const ignoresTerrain = shells.includes('ghost');
  const passesTerrain = ignoresTerrain || body === 'energy';
  const counter=COUNTER_STEP.enabled;
  const pierces = shells.includes('pierce') || (!counter&&passesTerrain) || (!shells.length && player.hasPiercing);
  const hit = new Set();
  const lob = trajectory === 'lob' && stepTestHooks.lobTarget?.(origin,dx,dy,range);
  const beam = !lob && (body === 'laser' || body === 'energy');
  const forwardDx = dx, forwardDy = dy;
  let canTurn=shells.includes('tracking');
  if(counter&&canTurn){
    const direct=weaponShootRay(origin,dx,dy,0,range,{body,trajectory,shells:shells.filter(k=>k!=='tracking'),
      start:0,spreadStep,spreadSide,previewHit:()=>true});
    canTurn=!direct;
  }
  let short=counter&&!previewHit&&arenaEffects.shortReady;
  if(short)arenaEffects.shortReady=false;
  const directHit=(m,damage)=>{
    if(counter)damage=counterWeaponHit(m,damage,ammunition,short,at,lane);
    else weaponDamageMonster(m,damage,at,lane);
    short=false;
    stepTestHooks.onDirectWeaponHit?.(m,at,{dx,dy});
    if(ammunition.includes('poison')&&m.hp>0&&monsters.includes(m)){
      m.weaponPoison={steps:counter?2:3,firstStep:m.weaponPoison?.firstStep??SINGLE_STEP.step+1,
       damage:counter?1:Math.max(1,Math.round(damage*.25)),appliedAt:at};
    }
  };
  let segment = origin, cell = origin, at = start, wrapped = false, triggered = false;
  let segmentDistance = 0, distance = 0;
  const emit = (end, impact = true, endDistance = distance) => {
    if (previewHit) return;
    singleStepVisualShot(segment,end,true,{dx,dy},{
      beam,start,lane,impact,arcHeight:lob ? CELL : 0,
      fromScale:size*weaponEnergyScale(trajectory,segmentDistance,range),
      toScale:size*weaponEnergyScale(trajectory,endDistance,range),
    });
  };
  const trigger = (damage, direct, impactAt = at) => {
    if (previewHit || triggered) return;
    triggered = true;
    if (shells.includes('blast')&&(!counter||!arenaEffects.blastUsed)){
      if(counter)arenaEffects.blastUsed=true;
      weaponBlast(cell.col,cell.row,counter?1:Math.round(damage*150)/100,impactAt,lane,{breakRock:true,hurtPlayer:true});
    }
    if (shells.includes('arc')) weaponArc(cell,damage,direct,impactAt,lane,range*.5);
    if (counter&&shells.includes('splash')) {
      for(const sign of [-1,1])weaponShootRay(cell,-dy*sign,dx*sign,1,1,{shell:'fragment',body,start:impactAt,lane,size});
    }else if (shells.includes('splash')) {
      const pool = [...WEAPON_DIRECTIONS];
      const count = Math.max(1,Math.min(8,1+Math.floor(playerStats.luck)));
      const splashRange = Math.max(1,Math.floor(range*.4));
      for (let i = 0; i < count; i++) {
        const [x,y] = pool.splice(Math.floor(Math.random()*pool.length),1)[0];
        weaponShootRay(cell,x,y,Math.round(damage*50)/100,splashRange,{shell:'fragment',body,start:impactAt,lane,size});
      }
    }
  };
  const burstsOnExpiry = shells.includes('blast') || (!counter&&shells.includes('splash'));
  const damageAt = n => trajectory === 'decay' || trajectory === 'gain'
    ? counter?Math.max(1,base+Math.sign(3-n)*(trajectory==='decay'?1:-1)):Math.round(base*weaponEnergyScale(trajectory,n,range)*100)/100 : base;
  const flightRange = lob ? lob.steps : range;
  for (let n = 1; n <= flightRange; n++) {
    let nextDx = dx, nextDy = dy;
    if (!lob && spreadStep !== undefined) {
      const side = n === spreadStep ? spreadSide : 0;
      nextDx = forwardDx-forwardDy*side;
      nextDy = forwardDy+forwardDx*side;
    }
    if (!lob && canTurn && n > 1) {
      [nextDx,nextDy] = weaponTrackingDirection(cell,nextDx,nextDy,passesTerrain,hit);
      if(counter&&(nextDx!==dx||nextDy!==dy))canTurn=false;
    }
    if (dx !== nextDx || dy !== nextDy) {
      if (distance > segmentDistance) emit(cell,false);
      segment = cell;
      segmentDistance = distance;
      start = at;
      dx = nextDx;
      dy = nextDy;
    }
    const travel = beam ? 0 : Math.hypot(dx,dy) * CELL / CFG.BULLET_SPEED * 1000;
    const damage = damageAt(n);
    let col = cell.col+dx, row = cell.row+dy;
    const wall = col < 0 || col >= COLS || row < 0 || row >= ROWS;
    if (wall) {
      const edge = {col:cell.col+dx/2,row:cell.row+dy/2};
      if (burstsOnExpiry) {
        trigger(damageAt(Math.max(1,distance)),null,at+travel/2);
        if (!shells.includes('fold')) {
          emit(edge,false,n-.5);
          return;
        }
      }
      if (!shells.includes('fold')) break;
      emit(edge,false,n-.5);
      if (wrapped) return;
      col = (col + COLS) % COLS;
      row = (row + ROWS) % ROWS;
      segment = {col:col-dx/2,row:row-dy/2};
      segmentDistance = n-.5;
      start = at+travel/2;
      wrapped = true;
    }
    cell = {col,row};
    distance = n;
    at += travel;
    if (lob && n < flightRange) continue;
    if (ignoresTerrain && !counter && !previewHit) weaponDamageTerrain(col,row);
    const coveredTarget=monsters.find(m=>m.hp>0&&!m.jumperVanished&&!hit.has(m.id)&&m.movementTags?.includes('飞行')&&isInMonsterFootprint(m,col,row));
    if (!ignoresTerrain && singleStepBlocksBullet(col,row)) {
      const direct=coveredTarget&&(lob||body==='energy'||shells.includes('arc')||shells.includes('blast'))?coveredTarget:null;
      if (previewHit) {
        if (direct && previewHit(direct,dx,dy)) return true;
        if (direct) hit.add(direct.id);
        if (lob || !passesTerrain) return false;
        continue;
      }
      if(direct){
       hit.add(direct.id);directHit(direct,damage);
       for(const effect of ammunition)stepTestHooks.onWeaponHit?.(direct,cell,{dx,dy,damage,at,lane,ammo:effect});
      }
      if (!shells.includes('blast') || triggered) weaponDamageTerrain(col,row);
      trigger(damage,direct);
      if (lob || !passesTerrain) {
        emit(cell);
        return;
      }
      continue;
    }
    const m = monsters.find(unit => unit.hp > 0 && !unit.jumperVanished && !hit.has(unit.id) && isInMonsterFootprint(unit,col,row));
    if (!m) continue;
    if (!ignoresTerrain && tileData[col+','+row]) {
      if (!previewHit) weaponDamageTerrain(col,row);
      continue;
    }
    hit.add(m.id);
    // 预览只读地沿用实弹轨迹，不发射、不抽随机效果、不改变场景。
    if (previewHit) {
      if (previewHit(m,dx,dy)) return true;
      if (lob || !pierces) return false;
      continue;
    }
    directHit(m,damage);
    trigger(damage,m);
    for (const effect of ammunition) stepTestHooks.onWeaponHit?.(m,cell,{dx,dy,damage,at,lane,ammo:effect});
    if (lob || !pierces) {
      emit(cell);
      return;
    }
  }
  if (burstsOnExpiry && distance) trigger(damageAt(distance),null);
  emit(cell,!shells.includes('fold'));
}
const STEP_CHARGE_REQUIRED=6;
function weaponPrepareShot() {
  if(COUNTER_STEP.enabled)return counterPrepareShot();
  const trajectory=equippedWeaponTrial('trajectory');
  if(trajectory!=='burstCharge'&&trajectory!=='heavyCharge') {
    if(COUNTER_STEP.enabled)return {repetitions:1,scale:1,shotsPerFire:1};
    const total=(SINGLE_STEP.shotRemainder||0)+Math.max(1,playerStats.fireRate);
    const shotsPerFire=Math.floor(total+1e-9);
    SINGLE_STEP.shotRemainder=Math.max(0,total-shotsPerFire);
    return {repetitions:1,scale:1,shotsPerFire};
  }
  if(SINGLE_STEP.weaponCharge<STEP_CHARGE_REQUIRED) {
    SINGLE_STEP.weaponCharge+=COUNTER_STEP.enabled?STEP_BASE_STATS.fireRate:Math.max(1,playerStats.fireRate);
    stepTestHooks.onCharge?.();
    SINGLE_STEP.error='蓄力 '+SINGLE_STEP.weaponCharge+'/'+STEP_CHARGE_REQUIRED+'，满后再次射击释放';
    return null;
  }
  const cycles=Math.floor(SINGLE_STEP.weaponCharge/STEP_CHARGE_REQUIRED);
  SINGLE_STEP.weaponCharge-=cycles*STEP_CHARGE_REQUIRED;
  if(COUNTER_STEP.enabled)return trajectory==='burstCharge'
    ?{repetitions:3*cycles,scale:1,bonus:1,shotsPerFire:1}:{repetitions:cycles,scale:5,shotsPerFire:1};
  return trajectory==='burstCharge'?{repetitions:3*cycles,scale:2,shotsPerFire:1}:{repetitions:cycles,scale:6,shotsPerFire:1};
}
function weaponShotgunVolley(origin, {dx,dy}, damage, range, options, start) {
  if(COUNTER_STEP.enabled){
    const col=origin.col+dx,row=origin.row+dy;
    const contact=isMonsterAt(col,row)||singleStepBlocksBullet(col,row);
    for(const side of contact?[0]:[0,-1,1]){
      weaponShootRay(origin,dx,dy,contact?damage+2:side?1:damage,contact?1:2,
        {...options,trajectory:undefined,start,spreadStep:2,spreadSide:side});
    }
    return;
  }
  const pelletDamage = Math.round(damage*(2.75/SHOTGUN_PELLETS)*100)/100;
  for (let pellet = 0; pellet < SHOTGUN_PELLETS; pellet++) {
    weaponShootRay(origin,dx,dy,pelletDamage,range,{
      ...options,size:.3,spreadStep:Math.floor(range/2)+1,spreadSide:Math.floor(Math.random()*3)-1,
      start:start+pellet*2,lane:(pellet%5-2)*1.1,
    });
  }
}
function fireSingleStepWeapon(origin, direction, charge) {
  const pattern = equippedWeaponTrial('pattern'), body = equippedWeaponTrial('body'),
    trajectory = equippedWeaponTrial('trajectory');
  const shells = equippedBulletEffects('shell'), ammunition = equippedBulletEffects('ammo');
  const start = WEAPON_DIRECTIONS.findIndex(([dx,dy]) => direction.dx === dx && direction.dy === dy);
  const range = effectiveSingleStepRange(body, trajectory);
  const firedAt = performance.now();
  const parallel = pattern === 'dual' || pattern === 'triple';
  const charged = trajectory === 'burstCharge' || trajectory === 'heavyCharge';
  const shotsPerFire = charge.shotsPerFire ?? (charged ? 1 : Math.max(1, Math.floor(playerStats.fireRate)));
  for (let i=0;i<charge.repetitions;i++) {
    const volleyStart = firedAt+i*BURST_INTERVAL;
    const options = {trajectory,shells,body,ammunition};
    if (body === 'shotgun' && !pattern) {
      for(let shot=0;shot<shotsPerFire;shot++)weaponShotgunVolley(origin,direction,playerStats.attack*charge.scale+(charge.bonus||0),range,options,volleyStart+shot*SHOT_INTERVAL);
      continue;
    }
    const volley = weaponVolley(pattern);
    for (let shot = 0; shot < shotsPerFire; shot++) {
      for (const [index, [offset, scale]] of volley.entries()) {
        const aim = (start+offset+8)%8;
        const [dx,dy] = WEAPON_DIRECTIONS[aim];
        const fixed=COUNTER_STEP.enabled&&(pattern==='triple'||(pattern==='dual'||pattern==='trident')&&index>0);
        const damage = COUNTER_STEP.enabled?(fixed?1:playerStats.attack*charge.scale+(charge.bonus||0)):playerStats.attack*scale*charge.scale;
        const lane = parallel ? (index - (volley.length-1)/2) * 10 : 0;
        weaponShootRay(origin,dx,dy,scale===1&&charge.scale===1?damage:Math.round(damage*100)/100,range,
          {...options,trajectory:fixed&&['decay','gain'].includes(trajectory)?undefined:trajectory,start:volleyStart+shot*SHOT_INTERVAL,lane});
      }
    }
  }
}
function tickWeaponPoison() {
  for (const m of [...monsters]) {
    const poison = m.weaponPoison;
    if (!poison || SINGLE_STEP.step<poison.firstStep || m.hp <= 0 || m.jumperVanished || !monsters.includes(m)) continue;
    m.weaponPoisonFlashAt = performance.now();
    if (--poison.steps === 0) delete m.weaponPoison;
    damageMonster(m,poison.damage);
  }
}
