const assert=require('node:assert/strict'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('../tools/runtime-deps.cjs').runtimeDependency('playwright');
(async()=>{
 const browser=await chromium.launch({headless:true,channel:'chrome'});
 try{
  for(const file of ['turnbased-shoot-demo-pack','custom-arena']){
   const page=await browser.newPage({viewport:{width:1280,height:940}}),errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.goto(pathToFileURL(path.resolve(__dirname,'../'+file+'.html')).href);
   if(file==='custom-arena'){
    await page.waitForSelector('#arena-start:enabled');await page.click('#arena-start');
   }else{
    await page.waitForFunction(()=>rtRunState()&&MONSTER_DB.step_v5_fighter);await page.click('#btn-start-game');
   }
   const sample=await page.evaluate(()=>{
    const check=(v,s)=>{if(!v)throw Error(s);};
    playerInventory=[];recalcAllStats();counterProgressHUD();
    const labels=id=>[...document.querySelectorAll(id+' .scrap-stat-name')].map(e=>e.textContent).join(',');
    check(labels('#counter-core-stats')==='攻击力,射程,敏捷,幸运','四个核心属性顺序');
    check(labels('#counter-speed-stats')==='移速,射速','速度组顺序');
    check(document.getElementById('counter-speed-stats').getBoundingClientRect().left>document.getElementById('counter-core-stats').getBoundingClientRect().right,'速度组位于右边');
    applyItem('counter_move_speed');applyItem('counter_shoot_speed');counterProgressHUD();updateUI();
    check(document.getElementById('counter-move-rate').textContent==='125%'&&document.getElementById('step-fire-rate').textContent==='125%','两项速度即时更新');
    const q=gridToPixel(8,3);monsters.length=0;
    for(let c=0;c<COLS;c++)for(let r=0;r<ROWS;r++)currentRoomGrid[c][r]=TILE.FLOOR;
    initTileData();
    stepSpawnOriginal('step_v5_boss_jumper_i',[],null,{col:8,row:3});Object.assign(monsters[0],{px:q.x,py:q.y});
    updateTextOverlay();drawStepBossHealth(performance.now());
    check(![...document.querySelectorAll('.txt-monster-name')].some(e=>e.style.display!=='none'),'Boss无头顶名牌和生命徽标');
    check(!document.getElementById('boss-health').hidden&&document.getElementById('boss-health').textContent.includes('36'),'独立Boss血条保留');
    check(Object.keys(COUNTER_ITEMS.balance.items).length===53,'全部主包道具已评级');
    for(const [id,x] of Object.entries(ITEMS_DB)){
     if(COUNTER_ITEMS.arenaOnly.includes(id))continue;
     check(x.quality===COUNTER_ITEMS.balance.items[id]?.quality&&x.counterDropWeight>0,id+'评级与权重生效');
    }
    check(ITEMS_DB.trial_weapon_triple.quality==='legendary'&&ITEMS_DB.trial_weapon_dual.quality==='rare','倍数直伤区分等级');
    const oldRandom=Math.random;let state=791;
    Math.random=()=>((state=(Math.imul(1664525,state)+1013904223)>>>0)/4294967296);
    const results={};
    try{
     playerInventory=[];
     for(const [source,expected] of Object.entries({
      item_drop_default:[.60,.35,.05],item_drop_counter_reward:[.65,.32,.03],
      item_drop_treasure_room:[0,.85,.15],item_drop_boss_room:[0,.60,.40],
      item_drop_shop_stock:[.55,.40,.05]
     })){
      const counts={common:0,rare:0,legendary:0};
      for(let i=0;i<12000;i++){
       const id=rollItem(null,source);check(!!id,source+'不得空奖励');
       counts[ITEMS_DB[id].quality]++;
      }
      ['common','rare','legendary'].forEach((q,i)=>check(Math.abs(counts[q]/12000-expected[i])<.025,source+'品质概率 '+q));
      results[source]=counts;
     }
     const counts={};
     for(let i=0;i<10000;i++){const id=rollItem('common');counts[id]=(counts[id]||0)+1;}
     const ratio=counts.single_step_health/counts.trial_weapon_sticky;
     check(ratio>3&&ratio<5,'同品质按8比2权重抽取，实测'+ratio);
     playerInventory=['trial_weapon_triple'];
     for(let i=0;i<1000;i++)check(rollItem()!=='trial_weapon_dual'&&rollItem()!=='trial_weapon_triple','排除已拥有和直接劣化');
     playerInventory=Object.keys(ITEMS_DB).filter(id=>ITEMS_DB[id].quality==='legendary');
     for(let i=0;i<1000;i++)check(ITEMS_DB[rollItem(null,'item_drop_treasure_room')].quality==='rare','传说耗尽后归一到稀有');
    }finally{Math.random=oldRandom;}
    playerInventory=[];toSetMode('interrupt');recalcAllStats();counterProgressHUD();
    check(document.getElementById('counter-speed-stats').hidden&&ITEMS_DB.single_step_agility.quality==='legendary','旧模式布局与评级恢复');
    toSetMode('counter');recalcAllStats();counterProgressHUD();
    check(!document.getElementById('counter-speed-stats').hidden,'回切布局恢复');
    return results;
   });
   for(const width of [1280,740,480]){
    await page.setViewportSize({width,height:940});await page.waitForTimeout(120);
    const ok=await page.evaluate(()=>{
     const core=document.getElementById('counter-core-stats').getBoundingClientRect(),speed=document.getElementById('counter-speed-stats').getBoundingClientRect(),stats=document.querySelector('.scrap-stats').getBoundingClientRect();
     return speed.left>=core.right&&core.left>=stats.left&&speed.right<=stats.right+1&&core.top===speed.top;
    });
    assert.ok(ok,file+' 属性分组无互叠 '+width);
   }
   assert.deepEqual(errors,[]);console.log('PASS '+file+' HUD分组、Boss独立血条、53件评级、来源与单件抽样、耗尽回退及旧版隔离 '+JSON.stringify(sample));
   await page.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
