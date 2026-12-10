const assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
const {chromium}=require('../tools/runtime-deps.cjs').runtimeDependency('playwright');
(async()=>{const browser=await chromium.launch({headless:true,channel:'chrome'});try{
 const errors=[];
 for(const file of ['turnbased-shoot-demo-pack.html','custom-arena.html'])for(const mode of ['onslaught','realtime']){
  const page=await browser.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{window.dodgeAudio=[];const proto=(window.AudioContext||window.webkitAudioContext).prototype,create=proto.createOscillator;proto.createOscillator=function(){const osc=create.call(this),set=osc.frequency.setValueAtTime;osc.frequency.setValueAtTime=function(value,...args){window.dodgeAudio.push({value,type:osc.type});return set.call(this,value,...args);};return osc;};});
  await page.addInitScript(()=>{window.dodgeGains=[];const proto=(window.AudioContext||window.webkitAudioContext).prototype,create=proto.createGain;proto.createGain=function(){const gain=create.call(this),set=gain.gain.setValueAtTime;gain.gain.setValueAtTime=function(value,...args){window.dodgeGains.push(value);return set.call(this,value,...args);};return gain;};});
  await page.goto(pathToFileURL(path.resolve(__dirname,'..',file)).href);
  if(file==='custom-arena.html'){await page.waitForFunction(()=>!document.querySelector('#arena-start').disabled);await page.selectOption('#arena-rules',mode);await page.click('#arena-start');}
  else{await page.waitForFunction(()=>!document.querySelector('#btn-start-game').disabled);await page.selectOption('#rt-mode',mode);await page.click('#btn-start-game');}
  await page.waitForFunction(()=>['time-freeze-board','hero-down-move1'].every(key=>scrapImages[key]?.complete&&scrapImages[key].naturalWidth>0));
  await page.clock.install({time:new Date(0)});await page.clock.pauseAt(new Date(60000));
  await page.evaluate(()=>{
   const check=(v,m)=>{if(!v)throw Error(m);};
   window.dodgeScene=function(){
    toCloseEvent();currentRoomGrid=parseGrid(BUILTIN_TEMPLATES().open.tiles);monsters=[];bullets=[];bombs=[];itemsOnGround=[];resourcesOnGround=[];initTileData();arenaResetEffects();
    gameStarted=true;gameOver=false;floorFadeBusy=false;playerInventory=[];recalcAllStats();playerStats.hp=playerStats.maxHp=1000;player.invincibleSteps=0;
    Object.assign(player,{col:2,row:3});const q=gridToPixel(2,3);player.px=q.x;player.py=q.y;
    RT.world=RT.clock=0;RT.nextBeat=1;RT.freeze=RT.freezeLead=0;RT.motion=null;RT.moveReady=0;RT.enemyMotions=[];RT.plans.clear();SINGLE_STEP.plans.clear();SINGLE_STEP.shots=[];rtClearHeld();
    stepTimeFx.active=false;stepTimeFx.enter=stepTimeFx.release=stepTimeFx.precise=null;
    stepSpawnOriginal('step_mobile',['飞行'],null,{col:6,row:3});const m=monsters[0];m.hp=m.maxHp=1000;
    if(toActive()){TO.room=toMakeState(['step_mobile'],1,1);TO.room.remaining=1000;toResetAmmo();}else{RT.gun='magazine';RT.ammo=6;RT.reload=0;}
    const p={type:'shot',attackColor:'red',cells:[{col:2,row:3}],origin:{col:6,row:3},dir:{dx:-1,dy:0}};SINGLE_STEP.plans.set(m.id,p);RT.plans.set(m.id,rtPlanState(p,0,m));return m;
   };
   let m=dodgeScene();RT.world=.699;Object.assign(player,{col:2,row:4});rtDodge({col:2,row:3});check(!stepTimeFx.precise&&!RT.freeze,'窗口前不播放成功反馈');
   m=dodgeScene();dodgeAudio.length=dodgeGains.length=0;RT.world=.7;Object.assign(player,{col:2,row:4});const pos=gridToPixel(2,4);player.px=pos.x;player.py=pos.y;
   rtDodge({col:2,row:3});check(stepTimeFx.precise&&RT.freeze===RT_CONFIG.bulletTimeSeconds&&!stepTimeFx.active,'成功瞬间反馈，仍保留攻击先播放的顺序');
   check(dodgeAudio.some(n=>n.value===1568&&n.type==='triangle')&&dodgeAudio.some(n=>n.value===125&&n.type==='sine'),'真实WebAudio生成清脆音与低频冲击');
   check(dodgeGains.includes(.2)&&dodgeGains.includes(.24),'两层触发音效实际采用加大后的增益');
   const event=stepTimeFx.precise,audioCount=dodgeAudio.length;rtDodge({col:2,row:3});check(stepTimeFx.precise===event&&dodgeAudio.length===audioCount,'冻结中不重复触发声画反馈');
   let draws=0;const draw=ctx.drawImage;try{ctx.drawImage=function(...a){draws++;return draw.apply(this,a);};stepDrawPreciseDodge();}finally{ctx.drawImage=draw;}check(draws===8,'实际绘制4段残影与4向角色亮边');
   rtPlayerTick(.07);check(stepTimeFx.active&&stepTimeFx.enter?.duration===.12&&stepTimeFx.enter.origin.col===2&&stepTimeFx.enter.origin.row===4,'冻结从闪避落点进入，时长0.12秒');
   render();const c=stepTimeFx.surface.getContext('2d'),gradient=c.createRadialGradient,centers=[];
   try{c.createRadialGradient=function(...a){centers.push(a);return gradient.apply(this,a);};render();}finally{c.createRadialGradient=gradient;}
   check(centers.some(a=>a[0]===pos.x-FLOOR_L&&a[1]===pos.y-FLOOR_T),'真实蒙版从角色位置而非棋盘中心扩散');
   check(centers.length>=2,'入场实际绘制扩散蒙版与加重的独立波前');
   const world=RT.world,shots=totalShots;check(rtMove('right'),'入场时允许移动');if(RT.motion)rtPlayerTick(.051);check(player.col===3,'移动真实生效');check(rtShoot('right')&&totalShots===shots+1,'入场时允许立即开火');check(RT.world===world,'反馈不改变世界冻结规则');
  });
  await page.keyboard.press('Escape');const clock=await page.evaluate(()=>RT.clock);await page.clock.runFor(350);assert.equal(await page.evaluate(()=>RT.clock),clock,'菜单暂停反馈时钟');assert.equal(await page.evaluate(()=>Boolean(stepTimeFx.precise)),true,'暂停不吞掉短暂残影');await page.keyboard.press('Escape');
  await page.evaluate(()=>{
   const check=(v,m)=>{if(!v)throw Error(m);};rtPlayerTick(.2);render();stepDrawPreciseDodge();check(!stepTimeFx.enter&&stepTimeFx.precise,'原0.18秒之后残影继续停留，入场已完成');
   rtPlayerTick(.09);render();stepDrawPreciseDodge();check(!stepTimeFx.precise,'0.35秒后残影按时消退');
   dodgeScene();const muted=SFX.isMuted();if(!muted)SFX.toggle();dodgeAudio.length=0;RT.world=.7;Object.assign(player,{col:2,row:4});rtDodge({col:2,row:3});check(stepTimeFx.precise&&dodgeAudio.length===0,'静音时仍有视觉反馈且不创建音效节点');if(!muted)SFX.toggle();
   singleStepReset();check(!stepTimeFx.precise&&!stepTimeFx.enter,'重置清理触发反馈');
  });
  await page.close();console.log('PASS:',file,mode,'精准闪避音效／静音、亮边残影、角色中心快速入场、暂停、连续输入及重置');
 }
 assert.deepEqual(errors,[]);
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
