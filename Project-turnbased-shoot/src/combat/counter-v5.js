// V5 定义独立克隆。旧版怪物、图像和道具继续使用自己的配置。
function counterSourceId(m){
 return MONSTER_DB[m.cfgId]?.counterSource||m.cfgId;
}
function counterIsV5(m){return m.cfgId?.startsWith('step_v5_');}
function counterV5Id(id){
 if(id.startsWith('step_v5_'))return id;
 return 'step_v5_'+id.replace(/^step_/,'');
}
function counterRegisterV5(){
 for(const entry of COUNTER_V5_CONFIG.monsters){
  const source='step_'+entry.source,id='step_v5_'+entry.key;
  const d={...cloneHistoryValue(STEP_ENEMIES[entry.source]),id,name:entry.name,
   hp:COUNTER_V5_CONFIG.healthByLevel[entry.key][0],counterVersion:5,counterSource:source,counterKind:entry.key};
  STEP_ENEMIES['v5_'+entry.key]=d;
  MONSTER_DB[id]={...cloneHistoryValue(MONSTER_DB[source]),...d};
  MONSTER_POOL_ALL.push(id);
 }
 for(const [id,d]of Object.entries(MONSTER_DB)){
  if(!id.startsWith('step_v5_')&&d.aiType?.startsWith('boss_')){
   const copy=counterV5Id(id);
   MONSTER_DB[copy]={...cloneHistoryValue(d),id:copy,name:'V5-'+d.name,hp:COUNTER_V5_CONFIG.bossHp[id]??d.hp,counterVersion:5,counterSource:id};
   MONSTER_POOL_ALL.push(copy);
  }
 }
}
function counterV5Help(m){
 const kind=stepEnemyDefinition(m)?.counterKind;
 return ({
  small:'可招架的一格近战。',
  big:'一格和两格近战均可招架。两格攻击出手后生成小史莱姆，招架可阻止生成。死亡仍分裂。',
  fighter:'同行／同列两格内预告直线斩，可招架，攻击后休息一回合。',
  elite_fighter:'两格直线斩与 3+3 重击各 100 权重。两招均可招架，均在同行／同列两格内触发。',
  fixed:'同排同列无遮挡时发射飞弹，每回合三格。首发第一格也能精准闪避。飞弹命中其他怪物造成当前角色攻击力的伤害。发射后休息一回合。',
  small_mobile:'同行／同列三格内发动瞬发远程攻击，攻击后休息一回合。',
  mobile:'同行／同列三格内，在瞬发远程与 1+3 扇形近战中各按 100 权重抽选。两招均可招架，攻击后休息一回合。',
  charger:'同行／同列无遮挡时冲锋，每回合三格，迎射使下一段少走一格，不叠加。招架可阻停，仅本段最远格标白框，从该格闪开可触发子弹时间。'
 })[kind]||'沿用来源 Boss 的行动序列。';
}
function counterV5Shape(m,dir,shape){
 if(shape==='wide'||shape==='fan'){
  const lanes=shape==='wide'?[[-1,0,1],[-1,0,1]]:[[0],[-1,0,1]];
  return lanes.flatMap((list,i)=>list.map(lane=>stepVariantCell(m,dir,i+1,lane)))
   .filter(c=>!singleStepBlocksBullet(c.col,c.row));
 }
 const range=shape==='melee'?1:shape==='laser'?3:2,cells=[];
 for(let depth=1;depth<=range;depth++){
  const c=stepVariantCell(m,dir,depth);
  if(c.col<0||c.row<0||c.col>=COLS||c.row>=ROWS)break;
  cells.push(c);
  if(singleStepBlocksBullet(c.col,c.row)||monsters.some(o=>o.id!==m.id&&o.hp>0&&isInMonsterFootprint(o,c.col,c.row)))break;
 }
 return cells;
}
function counterV5BlockedByMonster(m,target){
 const dc=target.col-m.col,dr=target.row-m.row;
 if(dc&&dr||!dc&&!dr)return false;
 const dir={dx:Math.sign(dc),dy:Math.sign(dr)};
 for(let depth=1;depth<Math.abs(dc)+Math.abs(dr);depth++){
  const c=stepVariantCell(m,dir,depth);
  if(monsters.some(o=>o.id!==m.id&&o.hp>0&&!o.jumperVanished&&isInMonsterFootprint(o,c.col,c.row)))return true;
 }
 return false;
}
function counterV5CanAttack(m,target){
 const kind=stepEnemyDefinition(m)?.counterKind;
 const dc=target.col-m.col,dr=target.row-m.row,distance=Math.abs(dc)+Math.abs(dr);
 if(dc&&dr||!distance)return false;
 const range=kind==='small'?1:['big','fighter','elite_fighter'].includes(kind)?2:
  ['small_mobile','mobile'].includes(kind)?3:Math.max(COLS,ROWS);
 return distance<=range&&singleStepRay(m,Math.sign(dc),Math.sign(dr),distance).some(c=>stepVariantCellMatches(c,target));
}
function counterV5Attack(m,target){
 const d=stepEnemyDefinition(m),kind=d.counterKind;
 const dc=target.col-m.col,dr=target.row-m.row;
 if(!counterV5CanAttack(m,target))return null;
 const distance=Math.abs(dc)+Math.abs(dr),dir={dx:Math.sign(dc),dy:Math.sign(dr)};
 const clear=singleStepRay(m,dir.dx,dir.dy,distance).some(c=>stepVariantCellMatches(c,target));
 let choices;
 if(kind==='fixed'||kind==='charger'){
  if(!clear)return null;
  const rush=kind==='charger';
  return {type:rush?'charge':'shot',counter:rush?'rush':'projectile',v5:true,dir,
   cells:counterPath(m,dir,rush),origin:{col:m.col,row:m.row},attackColor:'red',recover:true};
 }
 if(kind==='small')choices=distance===1?['melee']:[];
 if(kind==='big')choices=distance===1?['melee','split']:distance===2?['split']:[];
 if(kind==='fighter'||kind==='elite_fighter')choices=distance<=2?(kind==='fighter'?['parry']:['parry','wide']):[];
 if(kind==='small_mobile'||kind==='mobile')choices=distance<=3&&clear?(kind==='small_mobile'||distance>2?['laser']:['laser','fan']):[];
 if(!choices?.length)return null;
 const shape=choices.length===1?choices[0]:choices[monsterActionRandom()<.5?0:1];
 const counter=shape==='split'||shape==='parry'?'parry':shape==='laser'?'laser':'melee';
 return {type:shape==='laser'?'shot':'strike',counter,v5:true,shape,dir,
  cells:counterV5Shape(m,dir,shape),origin:{col:m.col,row:m.row},spawnSmall:shape==='split',
  recover:shape!=='melee'||kind!=='small'&&kind!=='big',attackColor:'red'};
}
function counterV5SpawnSmall(m,p){
 let hit;
 for(const c of p.cells){
  if(stepVariantCellMatches(c,player)||singleStepBlocksBullet(c.col,c.row)||
     monsters.some(o=>o!==m&&o.hp>0&&isInMonsterFootprint(o,c.col,c.row))){hit=c;break;}
 }
 const choices=hit?STEP_CARDINAL.map(([dx,dy])=>({col:hit.col+dx,row:hit.row+dy})):[p.cells.at(-1)];
 const legal=choices.filter(c=>c&&currentRoomGrid[c.col]?.[c.row]===TILE.FLOOR&&
  !stepVariantCellMatches(c,player)&&!monsters.some(o=>o.hp>0&&isInMonsterFootprint(o,c.col,c.row)));
 if(!legal.length)return;
 const cell=singleStepPick(legal);
 stepSpawnChild(m,cell.col,cell.row);
}
