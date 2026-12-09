const assert=require('node:assert/strict'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('../tools/runtime-deps.cjs').runtimeDependency('playwright');
(async()=>{
 const browser=await chromium.launch({headless:true,channel:'chrome'});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:1000}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(pathToFileURL(path.resolve(__dirname,'../turnbased-shoot-demo-pack.html')).href+'?rules=realtime');
  await page.waitForFunction(()=>currentFloor&&rtRunState()&&RESOURCE_DB.rt_coin_13);
  await page.clock.install();await page.clock.pauseAt(new Date());
  await page.click('#btn-start-game');
  const report=await page.evaluate(()=>{
   const check=(v,m)=>{if(!v)throw Error(m);},tick=s=>{for(let left=s;left>1e-8;left-=.025)rtPlayerTick(Math.min(.025,left));};
   const finish=()=>{
    const state=rtRunState();let guard=0;
    while(!state.cleared&&guard++<6000){for(const m of [...monsters]){m._rtCoin=3;damageMonster(m,99999);}tick(.1);}
    check(state.cleared,'房间必须能完成所有波次 '+currentRoomId);
   };
   const floors=Object.values(allFloors);check(floors.length===25,'总计25房');
   for(let stage=1;stage<=3;stage++){
    const rooms=floors.filter(f=>f.stage===stage).map(f=>f.rooms[0]);
    check(rooms.filter(r=>r.type==='normal').length===5,'每大层5战斗房');
    check(rooms.filter(r=>r.type==='treasure').length===(stage===2?2:1),'宝箱房数量');
    check(rooms.filter(r=>r.type==='shop').length===1&&rooms.at(-1).type==='boss','商店与Boss数量');
    check(rooms[0].type==='normal'&&rooms.at(-2).type==='normal','首房与Boss前均战斗');
    rooms.forEach((r,i)=>{if(r.type==='shop')check(rooms[i-1]?.type!=='treasure'&&rooms[i+1]?.type!=='treasure','宝箱商店不相邻');});
   }
   check(getComputedStyle(document.getElementById('rt-move')).display==='none','隐藏移动间隔显示');
   check(RT_CONFIG.moveDuration===.05&&RT_CONFIG.moveCooldown===.05,'移动间隔与动画0.05秒');
   check(!ITEMS_DB.trial_weapon_bombBaby&&!ITEMS_DB.trial_weapon_remoteBomb,'炸弹专属道具移出新版');
   check(RES_LIMITS.coinMax===999,'金币上限999');
   check(monsters.length===0&&rtRunState().pending.length===1,'入场先预告、无实体');
   check(!rtRunAdvance(),'首波出现之前不能跳房');
   tick(.599);check(!monsters.length,'预告完整0.6秒');tick(.002);check(monsters.length===1,'预告结束才现身');
   const first=monsters[0];first._rtCoin=13;damageMonster(first,9999);
   check(!rtRunState().cleared&&inCombat,'清空一波不能提前清房');check(!rtRunAdvance(),'波间不能跳房');
   check(!rtRunState().ladder,'波间无梯子');finish();
   check(playerResources.coins===0,'清房不自动拾取金币');
   check(resourceWorldArt({cfgId:'rt_coin_4'})==='coin'&&resourceWorldArt({cfgId:'rt_coin_7'})==='coin-black'&&resourceWorldArt({cfgId:'rt_coin_13'})==='coin-silver','按实际金额分三种图标');
   check(resourcesOnGround.some(c=>RESOURCE_DB[c.cfgId]?.value===13)&&rtRunState().coins.length===0,'金币保持真实掉落，未生成虚影');
   check(!rtRunState().ladder,'清房瞬间梯子未出现');
   const coins=playerResources.coins;itemsOnGround=[];RT.ammo=3;RT.reload=.8;
   check(rtRunAdvance()&&currentFloor.floorNum===2,'G清房立即可用');
   check(playerResources.coins===coins+16,'G前进瞬间拾取13＋3金币，不丢不重复');
   check(RT_RUN.flights.length>0&&RT.ammo===3&&RT.reload===.8,'动画后置且弹药换弹状态保留');
   playerStats.hp=playerStats.maxHp=999;
   let completed=1;
   for(let number=2;number<=25;number++){
    check(currentFloor.floorNum===number,'单线顺序 '+number);const state=rtRunState();
    if(rtRunRoom().type==='shop')for(const slot of rtRunRoom()._shopSlots.filter(s=>s.cfgId))check(!isWall(slot.col,slot.row)&&(slot.type==='item'?itemsOnGround:resourcesOnGround).some(r=>r.col===slot.col&&r.row===slot.row),'商店商品不被模板障碍遮挡');
    if(state.waves.length){check(state.waves.length>=(rtRunRoom().type==='boss'?1:2)&&state.waves.length<=4,'波数限制');finish();}
    tick(2.01);check(state.ladder&&currentRoomGrid[state.ladder.col][state.ladder.row]===TILE.LADDER,'清房2秒后生成梯子 '+number);
    const old=playerResources.coins;rtRunDropCoin(7,player.col,player.row);check(playerResources.coins===old,'梯子出现后新增金币也不自动拾取');
    itemsOnGround=[];check(rtRunAdvance(),'允许去下一房 '+number);completed++;
   }
   check(gameOver&&document.getElementById('victory-modal').classList.contains('show'),'25房后通关');
   playerResources.coins=998;rtRunDropCoin(7,player.col,player.row);rtRunBankCoins();check(playerResources.coins===999,'金币实际入账不超过999');
   gameStarted=false;gameOver=false;rtSetMode(false);
   check(Object.keys(allFloors).length===3&&allFloors[3].rooms.length===12,'旧版恢复三层房间网络');
   check(ITEMS_DB.trial_weapon_bombBaby&&STEP_ENEMIES.fixed.hp===7&&RES_LIMITS.coinMax===99,'旧版目录、数值与金币上限恢复');
   scrapUpdateHUD();check(document.querySelectorAll('#scrap-res > span').length===3,'旧版恢复金币、炸弹和钥匙HUD');
   rtSetMode(true);resetGameToFloor1();check(currentFloor.floorNum===1&&playerResources.coins===0&&!rtRunState().cleared,'新局彻底重置');
   scrapUpdateHUD();check(document.querySelectorAll('#scrap-res > span').length===1,'新版只保留金币HUD');
   return {completed,types:floors.map(f=>f.rooms[0].type),templates:[...new Set(floors.map(f=>f.rooms[0].tplKey))]};
  });
  // 用真实键盘覆盖G与踩梯子，避免只验证直接调用推进函数。
  await page.evaluate(()=>{
   gameStarted=true;gameOver=false;document.getElementById('victory-modal').classList.remove('show');
   playerStats.hp=playerStats.maxHp=999;let guard=0;
   while(!rtRunState().cleared&&guard++<6000){for(const m of [...monsters])damageMonster(m,99999);rtPlayerTick(.1);}
   itemsOnGround=[];RT.gun='charge';RT.charge=.7;
  });
  await page.keyboard.press('g');
  assert.deepEqual(await page.evaluate(()=>[currentFloor.floorNum,RT.charge]),[2,.7]);
  const route=await page.evaluate(()=>{
   let guard=0;while(!rtRunState().cleared&&guard++<6000){for(const m of [...monsters])damageMonster(m,99999);rtPlayerTick(.1);}
   itemsOnGround=[];rtPlayerTick(2.01);const target=rtRunState().ladder,queue=[{...player,keys:[]}],seen=new Set([player.col+','+player.row]);
   for(const p of queue){if(p.col===target.col&&p.row===target.row)return p.keys;
    for(const [key,dc,dr]of [['w',0,-1],['s',0,1],['a',-1,0],['d',1,0]]){const col=p.col+dc,row=p.row+dr,k=col+','+row;if(seen.has(k)||isWall(col,row))continue;seen.add(k);queue.push({col,row,keys:[...p.keys,key]});}
   }throw Error('梯子必须可达');
  });
  for(const key of route){await page.keyboard.press(key);await page.clock.runFor(80);}
  assert.equal(await page.evaluate(()=>currentFloor.floorNum),3);
  assert.deepEqual(errors,[]);console.log('PASS: 单线25房、波次预告、金币即时结算、键盘G／踩梯子、通关与旧版恢复',JSON.stringify(report));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
