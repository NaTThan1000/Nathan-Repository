// 独立测试入口。布置记录与试玩状态分离，每次开测从原布置复原。
const arena = { editing: true, start: {col: 2, row: 3}, placements: new Map(), hits: 0, total: 0, last: 0, floor:1, room:1 };
const arenaSetup = {maxHp:playerStats.maxHp,hp:playerStats.hp,blueHearts:0,coins:0,bombs:0,keys:0};
const arenaSetupLabels = {maxHp:'血量上限',hp:'当前血量',blueHearts:'护盾',coins:'金币',bombs:'炸弹',keys:'钥匙'};
const arenaRoomId = 'custom-arena';
const arenaKey = (col, row) => col + ',' + row;
const arenaInside = (col, row) => col >= 0 && col < COLS && row >= 0 && row < ROWS;
const arenaPanel = document.createElement('section');
arenaPanel.id = 'arena-tools';
arenaPanel.setAttribute('aria-label', '自定义场布置与测试');
arenaPanel.innerHTML = `
  <h1>自定义战斗场</h1>
  <p>布置时左键点棋盘放置，右键删除。开始测试后，用 WASD 移动、方向键攻击、E 放炸弹。R 从原布置重试。</p>
  <div class="arena-controls">
    <label>玩法<select id="arena-rules" disabled>
      <option value="counter" selected>单步反制版</option>
      <option value="classic">红格闪避版</option>
      <option value="interrupt">黄格打断红格闪避版</option>
      <option value="realtime">即时走格版</option>
    </select></label>
    <label>新版枪械<select id="arena-gun"><option value="magazine">弹匣枪</option><option value="recharge">回充枪</option><option value="charge">蓄力枪</option><option value="pistol">手枪（无限弹药）</option></select></label>
    <label>类别<select id="arena-kind" disabled>
      <option value="dummy">无限生命木桩</option><option value="item">道具</option><option value="terrain">地形／障碍</option>
      <option value="monster">怪物</option><option value="resource">补给</option><option value="start">玩家起点</option>
      <option value="erase">删除</option>
    </select></label>
    <label id="arena-entry-label" hidden>对象<select id="arena-entry"></select></label>
    <label id="arena-level-label" hidden>怪物等级<select id="arena-level"></select></label>
    <button id="arena-start" disabled>开始测试</button><button id="arena-edit" disabled>返回布置</button>
    <button id="arena-restart" disabled>重试本场</button><button id="arena-clear" disabled>清空布置</button>
    <button id="arena-zero" disabled>清零伤害</button>
    <button id="arena-next-room" disabled>下一间（同布局）</button><button id="arena-next-floor" disabled>下一层（同布局）</button>
  </div>
  <label class="arena-boss-picker">Boss 试玩<select id="arena-boss" disabled><option value="">自由布置</option></select></label>
  <p id="arena-boss-help" hidden></p>
  <details id="arena-setup">
    <summary>资源与血量配置</summary>
    <p id="arena-setup-hint"></p>
    <div class="arena-setup-fields">
      ${Object.entries(arenaSetupLabels).map(([key,label])=>`
        <label>${label}<input id="arena-setup-${key}" type="number" inputmode="numeric"></label>
      `).join('')}
    </div>
  </details>
  <p id="arena-details"></p><p id="arena-status" role="status">正在加载战斗配置…</p>
  <p id="arena-damage">木桩命中 0 次 · 总伤害 0 · 最近一次 0</p>
  <p id="arena-effects" aria-live="polite"></p>`;
document.body.classList.add('custom-arena-page');
document.getElementById('top-content-row').append(arenaPanel);
stepMoveSidebarControls(arenaPanel);
stepTestHooks.restartRun=()=>arenaLoad(false);
arenaPanel.querySelector('h1').after(document.getElementById('scrap-floor'));
const arenaControl = id => document.getElementById('arena-' + id);
const arenaTerrain = new Map([[TILE.ROCK,'岩石'],[TILE.POOP,'可破坏障碍'],[TILE.PIT,'深坑'],[TILE.SPIKE,'尖刺']]);
const arenaStatus = message => { arenaControl('status').textContent = message; };

function arenaCurrentSetup() {
  const {hp,maxHp} = playerStats;
  const {blueHearts,coins,bombs,keys} = playerResources;
  return {maxHp,hp,blueHearts,coins,bombs,keys};
}
function arenaSetupBounds(maxHp) {
  const capacity = heartCapacity();
  return {
    maxHp:[1,capacity,1],hp:[1,maxHp,1],blueHearts:[0,shieldCapacity,1],
    coins:[0,RES_LIMITS.coinMax||99,1],bombs:[0,RES_LIMITS.bombMax||99,1],keys:[0,RES_LIMITS.keyMax||99,1],
  };
}
function arenaSyncSetupInputs(force = false) {
  const values = arena.editing ? arenaSetup : arenaCurrentSetup();
  for (const [key,[min,max,step]] of Object.entries(arenaSetupBounds(values.maxHp))) {
    const input = arenaControl('setup-'+key);
    if (!force && input === document.activeElement) continue;
    input.min = min;
    input.max = max;
    input.step = step;
    input.value = values[key];
  }
}
function arenaApplySetup({maxHp,hp,blueHearts,coins,bombs,keys}) {
  if (maxHp !== playerStats.maxHp) {
    const itemHp = playerInventory.reduce((total,id)=>total+(ITEMS_DB[id]?.effects?.maxHp||0),0);
    arenaBaseMaxHp = maxHp-itemHp;
    recalcAllStats();
    buildHearts(playerStats.maxHp);
  }
  playerStats.hp = hp;
  Object.assign(playerResources,{blueHearts,coins,bombs,keys});
  updateUI();
  scrapUpdateHUD();
}
function arenaChangeSetup(key, number) {
  const values = arena.editing ? {...arenaSetup} : arenaCurrentSetup();
  if (Number.isFinite(number)) {
    const [min,max,step] = arenaSetupBounds(values.maxHp)[key];
    values[key] = Math.max(min,Math.min(max,Math.round(number/step)*step));
    values.hp = Math.min(values.hp,values.maxHp);
    if (arena.editing) Object.assign(arenaSetup,values);
    arenaApplySetup(values);
  }
  arenaSyncSetupInputs(true);
}

function arenaOptions() {
  const kind = arenaControl('kind').value, entry = arenaControl('entry');
  const entries = kind === 'terrain' ? [...arenaTerrain] :
    kind === 'monster' ? MONSTER_POOL_ALL.filter(id=>COUNTER_STEP.enabled?MONSTER_DB[id].counterVersion===5:MONSTER_DB[id].counterVersion!==5).map(id => [id, MONSTER_DB[id].name]) :
    Object.entries({item: ITEMS_DB, resource: RESOURCE_DB}[kind] || {})
      .filter(([id, cfg]) => !id.startsWith('_') && cfg?.name).map(([id, cfg]) => [id, cfg.name]);
  entry.replaceChildren(...entries.map(([id, name]) => new Option(name, id)));
  arenaControl('entry-label').hidden = !entries.length;
  arenaDescribe();
}
function arenaDescribe() {
  const id = arenaControl('entry').value, kind = arenaControl('kind').value;
  const levels = COUNTER_STEP.enabled && kind==='monster' && COUNTER_V5_CONFIG.healthByLevel[MONSTER_DB[id]?.counterKind];
  arenaControl('level-label').hidden = !levels;
  if (levels) {
    const options = levels.map((hp,i)=>new Option('Lv.'+(i+1)+' · '+hp+' 血',i+1));
    if (id!=='step_v5_charger') options.unshift(new Option('对照 · '+MONSTER_DB[id].hp+' 血',0));
    arenaControl('level').replaceChildren(...options);
  }
  arenaControl('details').textContent = kind === 'item' ? (ITEMS_DB[id]?.desc || '') :
    kind === 'monster' ? (COUNTER_STEP.enabled && counterMonsterHelp(id) || (MONSTER_DB[id]?.size > 1 ? '多格单位以点击格为左上角。' : '')) :
    kind === 'dummy' ? '木桩保持原地，记录每次收到的伤害。' : '';
}
function arenaDamageText() {
  const format = n => n.toLocaleString('zh-CN', {maximumFractionDigits: 2});
  arenaControl('damage').textContent = '木桩命中 '+arena.hits+' 次 · 总伤害 '+format(arena.total)+' · 最近一次 '+format(arena.last);
}
function arenaResetDamage() {
  arena.hits = arena.total = arena.last = 0;
  arenaDamageText();
}
function arenaEffectReadout() {
  const effects = [];
  if (trialPassive('backArmor')) effects.push('背甲 '+Number(arenaEffects.armorReady)+'/1');
  if (trialPassive('timedShield')) effects.push('充能护盾 '+arenaEffects.timedCharge+'/'+arenaShieldLimit());
  if (trialPassive('rageShield')) effects.push('狂暴护盾 '+(arenaEffects.rageReady?'就绪':arenaEffects.rageKills+'/10'));
  if (trialPassive('killMove')) effects.push('额外移动 '+arenaEffects.moveCredit);
  if (trialPassive('killShot')) effects.push('额外射击 '+arenaEffects.shootCredit);
  if (trialPassive('supplyDrone')) effects.push('补给无人机 '+arenaEffects.roomsCleared+'/3');
  if (COUNTER_STEP.enabled) effects.push(counterItemProgress());
  else {
    if (trialPassive('hurtPill') || trialPassive('killPill')) effects.push('本层攻击 +'+arenaEffects.floorAttack.toFixed(1));
    if (equippedWeaponTrial('body')==='unstable') effects.push('不稳定的枪 '+arenaEffects.unstableShots+'/4');
  }
  if (trialPassive('luck')) effects.push('幸运 0');
  if (arenaEffects.notice) effects.push(arenaEffects.notice);
  const element = arenaControl('effects'), text = effects.join(' · ');
  if (element.textContent !== text) element.textContent = text;
}

function arenaOccupant(col, row) {
  return [...arena.placements.values()].find(p =>
    col >= p.col && col < p.col + p.size && row >= p.row && row < p.row + p.size);
}
function arenaPlace(col, row, remove = false) {
  const kind = remove ? 'erase' : arenaControl('kind').value, id = arenaControl('entry').value;
  if (!arenaInside(col, row)) return;
  const occupant = arenaOccupant(col, row);
  if (kind === 'erase') {
    if (!occupant) return;
    arena.placements.delete(arenaKey(occupant.col, occupant.row));
  } else if (kind === 'start') {
    if (occupant) return arenaStatus('请把玩家起点放到空格。');
    arena.start = {col, row};
  } else {
    const size = kind === 'monster' ? (MONSTER_DB[id]?.size || 1) : 1;
    for (let x = col; x < col + size; x++) for (let y = row; y < row + size; y++) {
      if (!arenaInside(x, y) || arenaOccupant(x, y) || (arena.start.col === x && arena.start.row === y)) {
        return arenaStatus('位置越界或已被占用。请选空格，或先删除原对象。');
      }
    }
    const level = kind==='monster' && !arenaControl('level-label').hidden ? Number(arenaControl('level').value) : 0;
    arena.placements.set(arenaKey(col, row), {kind, id, col, row, size, level});
  }
  arenaLoad(true);
}
function arenaLoad(editing, advance) {
  const preset = arenaBossEncounter;
  const placements = preset ? arenaBossPlacements(preset) : [...arena.placements.values()];
  arenaBossFlash = [];
  const carry = advance && {
    weaponCharge:SINGLE_STEP.weaponCharge,
    inventory:[...playerInventory], resources:{...playerResources}, hp:playerStats.hp,
    kills:monstersKilled, collected:[...itemsCollected], stats:{...runStats},
  };
  if (carry) {
    if (advance==='floor') {
      arena.floor++;
      arena.room = 1;
      counterResetPills();
    } else arena.room++;
  } else {
    arena.floor = arena.room = 1;
    arenaBaseMaxHp = preset ? STEP_STARTING_HP : arenaSetup.maxHp;
    arenaResetEffects();
  }
  arena.editing = editing;
  document.body.classList.toggle('arena-editing', editing);
  const grid = Array.from({length: COLS}, () => Array(ROWS).fill(TILE.FLOOR));
  for (const p of placements) if (p.kind === 'terrain') grid[p.col][p.row] = Number(p.id);
  const room = {id: arenaRoomId, type: 'start', tplKey: preset?.name || '自定义场', grid, doors: {}};
  allFloors[1] = {floorNum: arena.floor, name: '战斗测试', rooms: [room], startRoomId: room.id, layout: {[room.id]: {gx: 0, gy: 0}}};
  resetGameToFloor1({preserveItemEffects:true});
  if (carry) {
    playerInventory = carry.inventory;
    Object.assign(playerResources,carry.resources);
    recalcAllStats();
    playerStats.hp = Math.min(carry.hp,playerStats.maxHp);
    monstersKilled = carry.kills;
    itemsCollected = carry.collected;
    runStats = carry.stats;
    updateItemBar();
  } else arenaApplySetup(preset ? {...arenaSetup,maxHp:STEP_STARTING_HP,hp:STEP_STARTING_HP,blueHearts:0,coins:0,keys:0,bombs:preset.bombs||0} : arenaSetup);
  pendingBossLanding = null;
  floorFadeBusy = false;
  document.getElementById('floor-fade').style.opacity = '0';
  document.getElementById('floor-banner').classList.remove('show');
  for (const id of ['start-menu-modal', 'death-modal', 'victory-modal']) document.getElementById(id).classList.remove('show');
  if (worldMapOpen) toggleWorldMap(false);
  const {col, row} = preset?.start || arena.start, q = gridToPixel(col, row);
  Object.assign(player, {col, row, px: q.x, py: q.y});
  for (const p of placements) {
    if (p.kind === 'item' && !carry) spawnItemOnGrid(p.col, p.row, p.id);
    if (p.kind === 'resource') spawnResourceOnGrid(p.col, p.row, p.id);
    if (p.kind === 'monster') {
      const spawned = stepSpawnOriginal(p.id, MONSTER_DB[p.id].aiType==='boss_duke'?['飞行']:MONSTER_DB[p.id].movementTags, null, p);
      if (spawned && COUNTER_STEP.enabled && counterIsV5(monsters.at(-1))) {
        const level = p.level || 1;
        if (level) counterSetLevel(monsters.at(-1),level);
      }
    }
    if (p.kind === 'dummy') {
      const pos = gridToPixel(p.col, p.row);
      monsters.push({id: ++monsterIdCounter, cfgId: 'arena-dummy', arenaDummy: true, name: '训练木桩',
        col: p.col, row: p.row, px: pos.x, py: pos.y, hp: 1, maxHp: 1, displayHp: 1, size: 1,
        hitFlash: 0, shakeX: 0, shakeY: 0});
    }
  }
  gameStarted = true;
  if (!editing) startRunTimer();
  inCombat = monsters.some(m => !m.arenaDummy);
  resetItemRoomEffects();
  singleStepReset();
  if(carry&&COUNTER_STEP.enabled)SINGLE_STEP.weaponCharge=carry.weaponCharge;
  if(RT.enabled){RT.clock=0;RT.moveReady=RT.reload=RT.recharge=RT.charge=0;RT.pistolCharge=1;RT.ammo=RT_CONFIG.magazine;RT.healthUntil=0;rtClearHeld();rtNewRoom();}
  updateUI();
  updateActionBar();
  arenaResetDamage();
  for (const id of ['kind', 'entry', 'level', 'clear', 'start']) arenaControl(id).disabled = !editing;
  for (const id of ['edit', 'restart', 'zero','next-room','next-floor']) arenaControl(id).disabled = editing;
  for (const id of ['next-room','next-floor']) arenaControl(id).disabled = editing || Boolean(preset);
  arenaControl('rules').disabled = Boolean(preset);
  const bossHelp=arenaControl('boss-help');
  bossHelp.hidden=!preset;
  bossHelp.textContent=preset?.help || '';
  arenaStatus(preset ? '测试中 · '+preset.name : editing ? '布置中 · 已放置 '+arena.placements.size+' 个对象' : '测试中 · 第 '+arena.floor+' 层 · 第 '+arena.room+' 间');
  arenaControl('setup-hint').textContent = editing
    ? '修改开局值，开始测试与重试时使用。'
    : '修改即时生效，重试恢复布置时的开局值。';
  arenaSyncSetupInputs(true);
  arenaEffectReadout();
}

const arenaPlanOriginal = singleStepPlan;
hasMonstersAlive = () => monsters.some(m => !m.arenaDummy && m.hp > 0);
singleStepPlan = function() {
  for (const m of monsters) if (m.arenaDummy) SINGLE_STEP.plans.set(m.id, {type: 'wait', cells: []});
  arenaPlanOriginal();
};
const arenaDamageOriginal = damageMonster;
damageMonster = function(m, amount, ...args) {
  if (!m.arenaDummy) return arenaDamageOriginal(m, amount, ...args);
  amount = Math.round(amount);
  if (!Number.isFinite(amount) || amount < 0) return;
  arena.hits++;
  arena.last = amount;
  arena.total += amount;
  m.arenaHitUntil = performance.now() + 180;
  if (amount > 0) damageNumbers.push({x: m.px, y: m.py, text: '-'+amount, color: '#f4c96c', life: .65, maxLife: .65, vx: 0, vy: -30});
  SFX.hit();
  arenaDamageText();
};
const arenaDrawOriginal = drawMonsters;
drawMonsters = function() {
  const all = monsters, dummies = all.filter(m => m.arenaDummy);
  monsters = all.filter(m => !m.arenaDummy);
  try { arenaDrawOriginal(); } finally { monsters = all; }
  ctx.save();
  const now = performance.now();
  for (const m of dummies) {
    const p = project(m.px, m.py), s = CELL, hit = m.arenaHitUntil > now;
    ctx.fillStyle = '#38271f';ctx.fillRect(p.x-s*.24,p.y+s*.12,s*.48,s*.16);
    ctx.fillStyle = '#855233';ctx.fillRect(p.x-s*.10,p.y-s*.19,s*.20,s*.36);
    ctx.fillStyle = hit ? '#ffdf95' : '#be874d';ctx.fillRect(p.x-s*.22,p.y-s*.28,s*.44,s*.31);
    const poison = stepPoisonAlpha(m,now);
    if (poison) {
      ctx.save();ctx.globalAlpha = poison;ctx.fillStyle = '#68e742';
      ctx.fillRect(p.x-s*.10,p.y+s*.03,s*.20,s*.14);
      ctx.fillRect(p.x-s*.22,p.y-s*.28,s*.44,s*.31);
      ctx.restore();
    }
    ctx.font = 'bold '+Math.round(s*.28)+'px sans-serif';
    ctx.textAlign = 'center';ctx.fillStyle = '#fff3cc';ctx.fillText('∞',p.x,p.y-s*.34);
  }
  ctx.restore();
  arenaDrawTrialStatuses();
};
const arenaActBase = singleStepAct;
singleStepAct = function(type,dir) {
  const result = arenaActBase(type,dir);
  if (result) {
    arenaEffectReadout();
    if (arenaControl('setup').open) arenaSyncSetupInputs();
  }
  return result;
};

arenaControl('setup').addEventListener('toggle',() => {
  if (arenaControl('setup').open) arenaSyncSetupInputs();
});
for (const key of Object.keys(arenaSetupLabels)) {
  const input = arenaControl('setup-'+key);
  input.addEventListener('change',() => arenaChangeSetup(key,input.valueAsNumber));
  input.addEventListener('keydown',event => {
    if (event.key === 'Enter') input.blur();
  });
}
arenaControl('rules').addEventListener('change', selectArenaAttackRules);
arenaControl('gun').addEventListener('change',event=>{RT.gun=event.target.value;arenaLoad(arena.editing);});
arenaControl('kind').addEventListener('change', arenaOptions);
arenaControl('entry').addEventListener('change', arenaDescribe);
arenaControl('start').addEventListener('click', () => arenaLoad(false));
arenaControl('restart').addEventListener('click', () => arenaLoad(false));
arenaControl('edit').addEventListener('click', () => openArenaBossEncounter(''));
arenaControl('clear').addEventListener('click', () => {
  arena.placements.clear();
  arenaLoad(true);
});
arenaControl('zero').addEventListener('click', arenaResetDamage);
arenaControl('next-room').addEventListener('click', () => arenaLoad(false,'room'));
arenaControl('next-floor').addEventListener('click', () => arenaLoad(false,'floor'));
function arenaBoardClick(event, remove) {
  if (!arena.editing || arenaControl('kind').disabled) return;
  event.preventDefault();
  const bounds = canvas.getBoundingClientRect();
  const p = pixelToGrid((event.clientX-bounds.left)*GAME_W/bounds.width, (event.clientY-bounds.top)*GAME_H/bounds.height);
  arenaPlace(p.col, p.row, remove);
}
canvas.addEventListener('click', event => arenaBoardClick(event, false));
canvas.addEventListener('contextmenu', event => arenaBoardClick(event, true));
window.addEventListener('keydown', event => {
  if(RT.enabled&&!arena.editing)return;
  if (stepSettings.open || stepHistoryDialog.open || document.getElementById('help-modal').classList.contains('open')) return;
  if (event.target.closest?.('input,select,textarea')) return;
  const gameplayKey = /^(Key[WASDERM]|Arrow(Up|Down|Left|Right))$/.test(event.code);
  if (!gameplayKey || (!arena.editing && event.code !== 'KeyR')) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  if (event.code === 'KeyR' && !event.repeat && !arena.editing) arenaLoad(false);
}, true);
document.getElementById('btn-retry-death').addEventListener('click', event => {
  event.stopImmediatePropagation();
  arenaLoad(false);
}, true);

// 正式入口异步加载内嵌配置；使用原入口完成后再替换场地。
function arenaReady() {
  if (!currentFloor || !MONSTER_DB.step_fixed || !Object.keys(ITEMS_DB).length) {
    requestAnimationFrame(arenaReady);
    return;
  }
  registerArenaStageEnemies();
  registerArenaBossEncounters();
  arenaControl('rules').disabled = false;
  if(Array.from(arenaControl('rules').options).some(option=>option.value===STEP_INITIAL_RULES)){
    arenaControl('rules').value=STEP_INITIAL_RULES;
  }
  selectArenaAttackRules();
}
requestAnimationFrame(arenaReady);
