const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('../tools/runtime-deps.cjs').runtimeDependency('playwright');

async function verifyItems(page){
 await page.evaluate(()=>{
  const check=(value,message)=>{if(!value)throw Error(message);};
  const id=effect=>effect.startsWith('single_step_')?effect:'trial_weapon_'+effect;
  const equip=(...names)=>{for(const n of names){check(ITEMS_DB[id(n)],n+' 不在目录');applyItem(id(n));}};
  function load(...units){
   arena.start={col:5,row:3};
   arena.placements=new Map(units.map(([kind,col,row=3,level=0])=>[arenaKey(col,row),{kind:'monster',id:'step_v5_'+kind,col,row,level}]));
   arenaLoad(false);
   return monsters.slice();
  }
  const plan=m=>SINGLE_STEP.plans.get(m.id);
  const step=(type,dir)=>check(singleStepAct(type,dir),type+' '+dir+' 未执行');
  const move=dir=>step('move',dir),shoot=dir=>step('shoot',dir);
  const dummy=['fixed',10,6];
  check(Object.keys(ITEMS_DB).length===62&&ITEMS_DB.trial_weapon_boots&&ITEMS_DB.trial_weapon_jet,'自定义场保留地形道具');
  check(!isEligibleItemDrop(id('triple')),'无叠层时三管不进入随机池');
  equip('sticky');check(isEligibleItemDrop(id('triple')),'叠层解锁三管');
  equip('single_step_attack','single_step_attack');check(playerStats.attack===3&&!canPickupItem('single_step_attack'),'整数攻击且限一件');
  let [a,b,c]=load(['fighter',3],['fighter',1]);equip('parryPower','parryPush','parryPierce','parryShot');
  move('left');
  check(a.hp===8&&b.hp===8&&a.col===2&&plan(a).type==='recover'&&arenaEffects.shootCredit===1,'强化、反震、贯穿、赠射');
  shoot('left');check(a.hp===6&&!arenaEffects.shootCredit&&plan(a).type==='recover','赠射不消耗敌方休息');
  [a]=load(['charger',3]);equip('tacticalMove','weakPoint');move('up');shoot('down');
  check(a.hp===4&&arenaEffects.moveCredit===1&&plan(a).remaining===2,'打断首击不吃弱点');
  move('up');check(plan(a).remaining===2&&!arenaEffects.moveCredit,'战术转移不消耗眩晕');
  shoot('down');check(a.hp===1&&plan(a).remaining===1,'弱点追射');
  [a,b]=load(['fixed',4],['fighter',5,5]);equip('deflect','friendlyFire','slipStep','bulletBonus','single_step_agility');move('up');
  check(b.hp===7&&SINGLE_STEP.bonus===3&&player.row===2,'首发第一格拐弯、误伤、敏捷');
  check(counterMonsterName(a).includes('追猎'),'追猎目标标记');
  move('down');check(SINGLE_STEP.bonus===3,'首步闪回免费');
  move('up');move('down');check(SINGLE_STEP.bonus===1,'之后不再免费');
  [a,b]=load(['fixed',4],['fixed',6]);equip('single_step_agility');move('up');check(SINGLE_STEP.bonus===5,'双闪敏捷只加一步');
  [a]=load(dummy);equip('deflect');COUNTER_STEP.bullets.push({col:4,row:3,dir:{dx:1,dy:0},id:-1,v5:true});move('up');
  const bullet=COUNTER_STEP.bullets[0];
  check(bullet?.row===5&&bullet.col===5&&bullet.dir.dy===1,'在途转弯仍共飞三格');
  [a]=load(['charger',3]);equip('brace');move('right');move('left');
  check(arenaEffects.braceUsed&&a.hp===5,'防冲姿态首次触发');
  check(!stepTestHooks.blockPush(a,true)&&a.hp===5,'本波不能再挡');
  [a,b,c]=load(['small',4,3,1],['small',6,3,1],dummy);equip('killShot');
  shoot('left');check(arenaEffects.shootCredit===1,'普通击杀返射');shoot('right');
  check(b.hp===0&&!arenaEffects.shootCredit,'赠射击杀不续返');
  [a,b]=load(['fighter',3,3,1],dummy);equip('killShot');move('left');check(!arenaEffects.shootCredit,'招架不触发弹药回收');
  [a,b]=load(['fixed',3,2],['fixed',9,2]);equip('runGun','trident','blast','poison');move('up');
  check(a.hp===6&&b.hp===7&&!a.weaponPoison,'普通移动只补射最近目标一伤');
  SINGLE_STEP.bonus=2;move('down');move('up');check(a.hp===6,'额外移动不补射');
  for(const [item,damage]of [['dual',3],['triple',3],['decay',3],['gain',1],['blast',3],['shotgun',4]]){
   [a]=load(['fighter',4]);equip(item);shoot('left');check(a.hp===11-damage,item+' 伤害 '+(11-a.hp));
  }
  [a,b,c]=load(['fighter',3],['fighter',3,2],['fighter',3,4]);equip('shotgun');shoot('left');
  check(a.hp===9&&b.hp===10&&c.hp===10,'霰弹第二排 1+2+1');
  [a,b,c]=load(['fighter',3],['fighter',3,2],['fighter',3,4]);equip('splash');shoot('left');
  check(a.hp===9&&b.hp===10&&c.hp===10,'溅射固定左右各一格');
  [a,b,c]=load(['fighter',3],['fighter',3,1],['fighter',3,5]);equip('trident');shoot('left');
  check(a.hp===9&&b.hp===10&&c.hp===10,'三叉管中央正常伤害');
  [a]=load(['fighter',3]);equip('triple','blast');shoot('left');check(a.hp===7,'三发只引爆一次');
  [a,b]=load(['fighter',3],['fighter',2]);equip('ghost');shoot('left');check(a.hp===9&&b.hp===11,'灵体弹只穿地形');
  [a,b]=load(['fighter',1],['fighter',4,2]);equip('tracking');shoot('left');check(a.hp===9&&b.hp===11,'追踪优先原直线');
  [a,b]=load(['fighter',3],['fighter',3,2]);equip('triple','parasite');shoot('left');
  check(a.hp===5&&b.hp===8&&!a.arenaParasite,'三层寄生引爆');
  [a,b]=load(['fighter',3,3,1],['fighter',3,2]);equip('parasite');shoot('left');check(b.hp===10,'致死直击也能叠层引爆');
  for(const [item,damage]of [['heavyCharge',10],['burstCharge',9]]){
   [a]=load(['fighter',3]);equip(item);SINGLE_STEP.weaponCharge=6;shoot('left');check(a.hp===11-damage,item+' 蓄力倍率');
  }
  [a]=load(['fighter',3]);equip('short');arenaEffects.shortCount=2;shoot('left');check(playerStats.hp===10&&!arenaEffects.shortCount,'短路取消攻击');
  [a]=load(['fighter',2]);equip('dual','sticky');shoot('left');check(a.col===2&&!a.arenaSkipMove,'粘液两层停步');
  [a]=load(['fighter',2]);equip('poison');shoot('left');shoot('up');shoot('up');check(a.hp===7&&!a.weaponPoison,'两回合毒');
  [a]=load(dummy);equip('killPill','hurtPill');
  for(let i=0;i<14;i++)arenaRecordKill(a);
  check(playerStats.attack===4,'狂暴药丸上限');
  for(let i=0;i<5;i++){player.invincibleSteps=0;damagePlayer(1);}
  check(playerStats.attack===6,'浴血药丸上限');
  arenaLoad(false,'room');check(playerStats.attack===6,'同大层保留药丸');
  arenaLoad(false,'floor');check(playerStats.attack===2&&!arenaEffects.killPill&&!arenaEffects.hurtPill,'跨大层清空药丸');
  load();equip('timedShield');damagePlayer(1);move('left');check(arenaEffects.timedCharge===0,'空场不能刷盾');
  load(dummy);equip('bombBaby');playerResources.bombs=6;
  for(let i=0;i<4;i++)step('bomb','up');
  check(playerResources.bombs===3&&!arenaEffects.bombCount,'消耗四颗返一颗');
 });
}
(async()=>{
 const browser=await chromium.launch({headless:true,channel:'chrome'});
 try{
  const errors=[];
  for(const arena of [true,false]){
   const page=await browser.newPage();
   page.on('pageerror',e=>errors.push(e.message));
   await page.goto(pathToFileURL(path.resolve(__dirname,'../'+(arena?'custom-arena':'turnbased-shoot-demo-pack')+'.html')).href);
   if(arena){
    await page.waitForSelector('#arena-start:enabled');
    await page.selectOption('#arena-rules','counter');await page.click('#arena-start');
    await verifyItems(page);
   }else{
    await page.waitForFunction(()=>rtRunState()&&MONSTER_DB.step_fixed);
    for(const mode of ['counter','interrupt','realtime','onslaught','counter']){
     await page.selectOption('#rt-mode',mode);
     const s=await page.evaluate(()=>[Object.keys(ITEMS_DB).length,ITEMS_DB.single_step_attack.effects.attack,!!ITEMS_DB.trial_weapon_deflect,!!ITEMS_DB.realtime_magazine,!!ITEMS_DB.trial_weapon_luck]);
     if(mode==='counter')assert.deepEqual(s,[60,1,true,false,false]);
     else {
      assert.deepEqual([s[1],s[2],s[4]],[.5,false,true],mode);
      if(mode==='realtime'||mode==='onslaught')assert.equal(s[3],mode==='realtime',mode);
     }
    }
   }
   await page.close();
  }
  assert.deepEqual(errors,[]);
  console.log('PASS: 反制版道具池隔离、招架/打断/偏转、赠送行动、弹药、状态与跨层成长');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
