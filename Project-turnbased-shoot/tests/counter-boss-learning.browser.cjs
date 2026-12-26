const assert=require('node:assert/strict'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('../tools/runtime-deps.cjs').runtimeDependency('playwright');
(async()=>{const browser=await chromium.launch({headless:true,channel:'chrome'});try{
 for(const file of ['turnbased-shoot-demo-pack.html','custom-arena.html']){
  const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(pathToFileURL(path.resolve(__dirname,'../'+file)).href);
  await page.waitForFunction(()=>MONSTER_DB.step_v5_boss_jumper_i&&STEP_BOSSES.jumper);
  await page.evaluate(()=>{
   const check=(v,s)=>{if(!v)throw Error(s);};
   check(COUNTER_STEP.enabled,'默认反制版');
   check(MONSTER_DB.step_v5_boss_jumper_i.hp===36,'首Boss36血');
   check(MONSTER_DB.step_v5_duke_fly.hp===26&&MONSTER_DB.step_v5_boss_jumper_iii.hp===54,'后两Boss保持待测参数');
   currentRoomGrid=Array.from({length:COLS},()=>Array(ROWS).fill(TILE.FLOOR));initTileData();
   Object.assign(player,{col:2,row:3});
   const m={...MONSTER_DB.step_v5_boss_jumper_i,id:9999,cfgId:'step_v5_boss_jumper_i',col:8,row:3,hp:36,maxHp:36};monsters=[m];
   const random=monsterActionRandom;monsterActionRandom=()=>0;
   try{
    for(let round=0;round<4;round++){
     const actions=Array.from({length:3},()=>stepBossChoose(m).sequence.action);
     check(new Set(actions).size===3,'固定随机数下每轮仍含三个不同招式');
    }
    const before=[...m._counterBossUsed],saved=captureMonsterSnapshot(m),restored=restoreMonsterSnapshot(JSON.parse(JSON.stringify(saved)));
    check(JSON.stringify(restored._counterBossUsed)===JSON.stringify(before),'快照保存抽取进度');
    restored._counterBossUsed.push('test');check(m._counterBossUsed.length===before.length,'快照数组隔离');
    m._counterBossUsed=['move'];
    const phase=stepBossSequence(m,'move');SINGLE_STEP.plans.set(m.id,phase);
    const recover=stepTestHooks.nextEnemyPlan(m,phase);check(recover.stage==='recover','跳跃后休息');
    const prepare=stepTestHooks.nextEnemyPlan(m,recover);check(prepare.stage==='prepare','休息后独立准备');
    const next=stepTestHooks.nextEnemyPlan(m,prepare);check(next.sequence.action!=='move','整套完成后抽取未用招式');
    m._counterBossUsed=['move','slam'];player.row=0;
    const conditional=stepBossChoose(m);check(conditional.sequence.action!=='shot','不满足射程条件不强制射击且不堵塞');
    player.row=3;
    const fly={...MONSTER_DB.step_v5_duke_fly,id:9998,cfgId:'step_v5_duke_fly',col:8,row:3,hp:26,maxHp:26,_counterBossUsed:['move','shot']};
    const count=stepBossSummonCount;stepBossSummonCount=()=>999;
    try{check(stepBossChoose(fly).sequence.action!=='summon','召唤满额时跳过且能开启下一轮');}finally{stepBossSummonCount=count;}
    monsters=[fly];SINGLE_STEP.plans.clear();
    const summon=stepBossSequence(fly,'summon');
    singleStepApplyPlan(fly,summon);
    const first=monsters.find(o=>o._bossSummoned);
    check(first?.hp===2&&first.maxHp===2&&first.displayHp===2&&MONSTER_DB.step_v5_mobile.hp===3,'召唤射手单独使用2血');
    const rest=stepTestHooks.nextEnemyPlan(fly,summon);
    const ready=stepTestHooks.nextEnemyPlan(fly,rest);
    check(rest.stage==='recover'&&ready.stage==='prepare'&&stepTestHooks.nextEnemyPlan(fly,ready).sequence,'召唤后休息和准备各占一个敌方回合');
    stepBossSummon(fly);stepBossSummon(fly);
    check(stepBossSummonCount()===2,'强制多次召唤也不能超过上限');
    monsters=monsters.map(o=>restoreMonsterSnapshot(captureMonsterSnapshot(o)));
    check(stepBossSummonCount()===2,'恢复后召唤计数保留');
    const restoredFly=monsters[0];restoredFly._counterBossUsed=['move','shot'];
    check(stepBossChoose(restoredFly).sequence.action!=='summon','达到两只后不得排队');
    monsters[1].hp=0;restoredFly._counterBossUsed=['move','shot'];
    check(stepBossChoose(restoredFly).sequence.action==='summon','击杀一只后可以补位');
    stepBossSummon(restoredFly);check(stepBossSummonCount()===2,'只补回到两只');
   }finally{monsterActionRandom=random;}
   if(!RT_IS_ARENA){
    check(counterRollItem(null,'item_drop_shop_stock',['single_step_attack'])===null,'商店候选不能漏出永久加攻');
    for(const source of Object.keys(COUNTER_ITEMS.balance.sources))for(let i=0;i<200;i++)check(counterRollItem(null,source)!=='single_step_attack','所有随机来源排除加攻 '+source);
   }
  });assert.deepEqual(errors,[]);await page.close();console.log('PASS '+file+' Boss轮次、合法条件、完整序列、快照与随机加攻来源');
 }
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
