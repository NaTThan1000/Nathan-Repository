const assert=require('node:assert/strict'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('../tools/runtime-deps.cjs').runtimeDependency('playwright');
(async()=>{
 const browser=await chromium.launch({headless:true,channel:'chrome'});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:940}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(pathToFileURL(path.resolve(__dirname,'../turnbased-shoot-demo-pack.html')).href);
  await page.waitForFunction(()=>rtRunState()&&MONSTER_DB.step_v5_fighter);await page.click('#btn-start-game');
  const result=await page.evaluate(()=>{
   const check=(v,s)=>{if(!v)throw Error(s);};
   const order=['normal','normal','treasure','normal','normal','shop','normal','boss'];
   check(rtRunRoomCount()===24,'反制版共24房');
   const rooms=Object.values(allFloors).map(f=>f.rooms[0]);
   for(let i=0;i<3;i++)check(JSON.stringify(rooms.slice(i*8,i*8+8).map(r=>r.type))===JSON.stringify(order),'每层固定房间节奏');
   for(const [id,x] of Object.entries(COUNTER_ITEMS.balance.items)){
    if(COUNTER_ITEMS.disabled.includes(id))check(!ITEMS_DB[id],id+'保留定价但不进商店');
    else check(ITEMS_DB[id]?.price===x.price,id+'固定价格');
   }
   for(let stage=1;stage<=3;stage++){
    const room=allFloors[stage*8-2].rooms[0];
    rollShopSlots(room,stage*8-2);const stock=room._shopSlots;
    check(stock.length===5,'商店两道具三补给');
    const items=stock.filter(s=>s.type==='item');
    check(COUNTER_V5_CONFIG.economy.statItems.includes(items[0].cfgId),'保证属性强化');
    check(!COUNTER_V5_CONFIG.economy.statItems.includes(items[1].cfgId),'保证构筑道具');
    check(new Set(stock.map(s=>s.cfgId)).size===5,'商店无重复商品');
    check(items.every(s=>s.price===ITEMS_DB[s.cfgId].price),'道具不乘大层倍率');
    check(stock.filter(s=>s.type==='resource').map(s=>s.price).join(',')==='4,7,6','补给固定价格');
    rollShopSlots(room,stage*8-2);check(room._shopSlots===stock,'重新进入不重抽商品');
    // 结构检查结束后恢复未入场状态，避免提前生成的货物受后续宝箱拾取影响。
    room._shopSlots=null;
   }
   const finish=()=>{
    const room=rtRunRoom(),state=rtRunState(),before=itemsOnGround.length;
    for(let i=0;i<30&&!state.cleared;i++){
     for(const m of [...monsters])damageMonster(m,999999);
     updateRoomCombatState();counterAfterAction();
    }
    check(state.cleared&&state.ladder,'能完成房间 '+currentFloor.floorNum);
    if(room.type==='normal'||room.type==='boss'){
     check(itemsOnGround.length===before+(room.type==='boss'&&room.stage<3?1:0),'仅前两Boss生成一份攻击力 '+currentFloor.floorNum); if(room.type==='boss'&&room.stage<3)check(itemsOnGround.at(-1).cfgId==='single_step_attack','Boss固定加攻');
     const snapshot=JSON.stringify([itemsOnGround,resourcesOnGround]);rtRunClear();
     check(JSON.stringify([itemsOnGround,resourcesOnGround])===snapshot,'重复结算不叠发奖励');
    }
    return room;
   };
   const income=[];
   for(let n=1;n<=24;n++){
    const room=finish();
    check(currentFloor.floorNum===n,'顺序推进 '+n);
    if(room.type==='treasure'){
     check(itemsOnGround.length===2,'宝箱两候选');
     const choices=itemsOnGround.slice();check(new Set(choices.map(i=>i.cfgId)).size===2,'两个不同道具');
     check(choices.every(i=>COUNTER_V5_CONFIG.progression.treasurePool.includes(i.cfgId)),'宝箱仅直接构筑');
     saveTurnSnapshot();itemsOnGround=[];restoreTurnSnapshot();check(itemsOnGround.every(i=>i.counterChoice),'恢复快照保留二选一规则');
     const chosen=choices[room.stage%2],beforeCollected=itemsCollected.length;
     Object.assign(player,{col:chosen.col,row:chosen.row});singleStepPickup();
     check(itemsOnGround.length===0&&itemsCollected.length===beforeCollected+1&&playerInventory.includes(chosen.cfgId),'拾取任一只得一件');
     spawnTreasureRoomItem();check(itemsOnGround.length===0,'二选一不重生');
    }
    if(room.type==='shop'){
     income.push(playerResources.coins);
     check(playerResources.coins>=26,'不破木箱也买得起稀有');
     const slot=room._shopSlots.find(s=>s.type==='item');
     playerResources.coins=100;const gold=playerResources.coins,price=slot.price;
     check(tryBuyShopItem(slot.col,slot.row),'属性商品可购买 '+JSON.stringify({slot,bought:room._counterEquipmentBought,eligible:isEligibleItemDrop(slot.cfgId),coins:playerResources.coins}));
     check(playerResources.coins===gold-price&&slot.sold,'按固定价扣款一次');
     check(!tryBuyShopItem(slot.col,slot.row)&&playerResources.coins===gold-price,'售出后不重复扣款'); const other=room._shopSlots.filter(s=>s.type==='item')[1];check(!tryBuyShopItem(other.col,other.row),'同店第二件强化不可买');
     const medical=room._shopSlots.find(s=>s.cfgId==='heart_full');
     playerStats.hp=playerStats.maxHp;
     check(!tryBuyShopItem(medical.col,medical.row),'满血不购买医疗补给');
     playerResources.coins=100;playerStats.hp--;
     check(tryBuyShopItem(medical.col,medical.row)&&playerResources.coins===96,'医疗补给可用时按4金币购买');
    }
    check(rtRunAdvance()||rtRunAdvance(),'能够离开 '+n);
   }
   check(gameOver,'第24房后通关');resetGameToFloor1();startGameFromMenu();check(!rtRunRoom()._counterEquipmentBought,'新局不继承购买状态');
   check(income[0]===26,'首店四战26金币，实际'+income[0]);
   resetGameToFloor1();startGameFromMenu();
   // 给怪物附带必掉道具／宝箱旧数据，验证主流程不再执行这些副掉落。
   const victim=monsters[0],itemCount=itemsOnGround.length;
   victim._killLoot=[{type:'item',cfgId:'trial_weapon_triple'},{type:'resource_fixed',resId:'chest_normal'}];
   const coins=resourcesOnGround.filter(r=>RESOURCE_DB[r.cfgId]?.type==='coin').length;
   rollMonsterKillDrop(victim);rollMonsterKillDrop(victim);
   check(itemsOnGround.length===itemCount,'击杀不额外掉装备');
   check(!resourcesOnGround.some(r=>RESOURCE_DB[r.cfgId]?.type==='chest'),'击杀不额外掉宝箱');
   check(resourcesOnGround.filter(r=>RESOURCE_DB[r.cfgId]?.type==='coin').length===coins+1,'主体金币仅支付一次');
   const child={...victim,id:99999,_rtCoin:undefined,_rtCoinDropped:false};
   const dropCount=resourcesOnGround.length;rollMonsterKillDrop(child);
   check(resourcesOnGround.length===dropCount,'分裂召唤不刷经济');
   toSetMode('realtime');check(rtRunRoomCount()===25,'旧即时版保留25房');
   toSetMode('counter');check(rtRunRoomCount()===24,'回切反制版24房');
   return {income,rooms:24};
  });
  assert.deepEqual(errors,[]);console.log('PASS 临时投放、24房通关、商店分组和购买、单份奖励、首店购买力、防重复掉落与旧版隔离 '+JSON.stringify(result));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
