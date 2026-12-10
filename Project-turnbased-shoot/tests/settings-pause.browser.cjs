const assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
const {chromium}=require('../tools/runtime-deps.cjs').runtimeDependency('playwright');
(async()=>{const browser=await chromium.launch({headless:true,channel:'chrome'});try{
 const errors=[];
 for(const file of ['turnbased-shoot-demo-pack.html','custom-arena.html'])for(const mode of ['onslaught','realtime']){
  const page=await browser.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto(pathToFileURL(path.resolve(__dirname,'..',file)).href);
  if(file==='custom-arena.html'){await page.waitForFunction(()=>!document.querySelector('#arena-start').disabled);await page.selectOption('#arena-rules',mode);await page.click('#arena-start');}
  else{await page.waitForFunction(()=>!document.querySelector('#btn-start-game').disabled);await page.selectOption('#rt-mode',mode);await page.click('#btn-start-game');}
  await page.clock.install({time:new Date(0)});await page.clock.pauseAt(new Date(60000));
  await page.evaluate(()=>{playerStats.hp=playerStats.maxHp=1000;RT.ammo=0;RT.recharge=0;RT.reload=1;RT.held.add('ArrowRight');if(toActive()){TO.room.remaining=1000;TO.room.combo=5;TO.room.lastHit=RT.clock;}});
  await page.keyboard.press('Escape');assert.equal(await page.evaluate(()=>stepSettings.open&&rtPaused()&&RT.held.size===0),true,'Esc打开设置，暂停并清除持续输入');
  await page.evaluate(()=>document.dispatchEvent(new KeyboardEvent('keydown',{code:'Escape',key:'Escape',repeat:true,bubbles:true,cancelable:true})));
  assert.equal(await page.evaluate(()=>stepSettings.open),true,'长按重复不反复切换菜单');
  const snapshot=()=>page.evaluate(()=>({clock:RT.clock,world:RT.world,ammo:RT.ammo,recharge:RT.recharge,reload:RT.reload,freeze:RT.freeze,player:[player.col,player.row],shots:totalShots,monsters:monsters.map(m=>[m.id,m.col,m.row,m.hp]),plans:[...RT.plans].map(([id,s])=>[id,s.start,s.due]),timed:toActive()?[TO.room.remaining,TO.room.elapsed,TO.room.combo]:null}));
  const before=await snapshot();await page.keyboard.press('w');await page.keyboard.press('ArrowRight');await page.clock.runFor(1200);assert.deepEqual(await snapshot(),before,'设置期间移动射击、怪物、自然计时、弹药恢复及Combo均暂停');
  await page.keyboard.press('Escape');assert.equal(await page.evaluate(()=>stepSettings.open||rtPaused()),false,'再按Esc返回游戏');
  await page.clock.runFor(250);const after=await snapshot();assert.ok(after.world>before.world&&after.world-before.world<.4,'恢复后继续计时，不补算暂停的1.2秒');
  await page.keyboard.press('Escape');await page.getByRole('button',{name:'返回游戏',exact:true}).click();assert.equal(await page.evaluate(()=>stepSettings.open||rtPaused()),false,'返回游戏按钮恢复');
  if(file==='turnbased-shoot-demo-pack.html'){await page.keyboard.press('m');assert.equal(await page.evaluate(()=>worldMapOpen),true);await page.keyboard.press('Escape');assert.deepEqual(await page.evaluate(()=>[worldMapOpen,stepSettings.open]),[false,false],'地图内Esc优先关闭地图');}
  await page.close();console.log('PASS:',file,mode,'Esc开关设置、重复按键、完整暂停、恢复无时间补算及菜单优先级');
 }
 assert.deepEqual(errors,[]);
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
