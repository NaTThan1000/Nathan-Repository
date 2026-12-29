const assert=require('node:assert/strict'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('../tools/runtime-deps.cjs').runtimeDependency('playwright');
(async()=>{const browser=await chromium.launch({headless:true,channel:'chrome'});try{
 for(const file of ['turnbased-shoot-demo-pack.html','custom-arena.html']){
  const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(pathToFileURL(path.resolve(__dirname,'../'+file)).href);
  await page.waitForFunction(()=>MONSTER_DB.step_v5_fixed&&scrapImages['time-freeze-board']?.naturalWidth);
  if(file==='custom-arena.html')await page.click('#arena-start');else await page.click('#btn-start-game');
  await page.evaluate(()=>{
   const check=(v,s)=>{if(!v)throw Error(s);};
   monsters=[];itemsOnGround=[];resourcesOnGround=[];bombs=[];playerInventory=[];arenaResetEffects();recalcAllStats();
   for(let c=0;c<COLS;c++)for(let r=0;r<ROWS;r++)currentRoomGrid[c][r]=TILE.FLOOR;initTileData();
   Object.assign(player,{col:5,row:3,...gridToPixel(5,3),targetPx:null,targetPy:null,invincibleSteps:0});
   stepSpawnOriginal('step_v5_fighter',['地面'],null,{col:4,row:3});
   stepSpawnOriginal('step_v5_fixed',['地面'],null,{col:5,row:4});
   singleStepReset();check(singleStepAct('move','left'),'实际闪避动作');
   check(SINGLE_STEP.bonus===2&&stepTimeFx.active,'规则与特效同时触发');
   check(stepTimeFx.precise&&stepTimeFx.enter.origin.col===4&&stepTimeFx.enter.durationMs===240,'从闪避落点快速扩散');
   const calls=[],draw=ctx.drawImage,hero=drawPlayer;
   stepTimeFx.enter.at-=60;
   try{
    drawPlayer=function(...args){calls.push('player');return hero(...args);};
    ctx.drawImage=function(...args){if(args[0]===stepTimeFx.surface)calls.push('field');return draw.apply(this,args);};
    render();
   }finally{ctx.drawImage=draw;drawPlayer=hero;}
   check(calls.lastIndexOf('field')>calls.indexOf('player'),'冻结场在世界角色之后绘制');
   let count=0;
   try{ctx.drawImage=function(...args){count++;return draw.apply(this,args);};stepTimeFx.precise.at=performance.now();stepDrawPreciseDodge();}finally{ctx.drawImage=draw;}
   check(count===8,'四段残影及四向亮边实际绘制');
   stepTimeFx.precise.at-=400;stepDrawPreciseDodge();check(!stepTimeFx.precise,'残影按时结束');
   const turn=arenaEffects.turn;singleStepAct('shoot','up');singleStepAct('shoot','up');
   check(!SINGLE_STEP.bonus&&!stepTimeFx.active&&stepTimeFx.release,'次数用完退出视觉');
   check(arenaEffects.turn===turn,'视觉不改变时停内的敌方回合');
   singleStepReset();check(!stepTimeFx.active&&!stepTimeFx.release&&!stepTimeFx.precise,'重开清理全部特效');
   for(let i=0;i<4;i++)applyItem('counter_shoot_speed');
   check(counterSpeed.shoot===1&&!counterShotFx.active,'200%开场不能预抽');
   singleStepAct('shoot','up');
   const speedTurn=arenaEffects.turn;
   check(counterSpeed.shoot===2,'双入口200%回合两枪');
   check(counterShotFx.active&&counterShotFx.popup.count===2&&!counterShotFx.shown,'回合判定产生独立黄色提示');
   render();check(counterShotFx.shown&&counterShotFx.enter.origin.col===player.col,'黄色冻结从角色位置入场');
   const pixels=counterShotTexture.getContext('2d').getImageData(0,0,counterShotTexture.width,counterShotTexture.height).data;
   let red=0,green=0,blue=0;for(let i=0;i<pixels.length;i+=4){if(pixels[i+3]<128)continue;red+=pixels[i];green+=pixels[i+1];blue+=pixels[i+2];}
   check(red>green*1.1&&green>blue*2,'原冻结纹理实际转换为黄色');
   const texts=[],fill=ctx.fillText;
   counterShotFx.popup.at=performance.now()-100;
   try{ctx.fillText=function(text,...args){texts.push(text);return fill.call(this,text,...args);};counterDrawShotPopup();}finally{ctx.fillText=fill;}
   check(texts.includes('额外射击')&&texts.includes('+1'),'头顶实际绘制两次射击弹出提示');
   const goldEnter=counterShotFx.enter;SINGLE_STEP.bonus=2;stepSetTimeEffect(true);render();
   check(counterShotFx.enter===goldEnter&&stepTimeFx.active,'精准闪避优先且不重置黄色预算');
   SINGLE_STEP.bonus=0;stepSetTimeEffect(false);
   singleStepAct('shoot','up');check(arenaEffects.turn===speedTurn&&counterSpeed.shoot===1,'双入口第一枪暂停敌方');
   check(!counterShotFx.active&&!counterShotFx.popup&&!counterDrawShotField(),'只剩普通射击时黄色冻结立即消失');
   singleStepAct('shoot','up');check(arenaEffects.turn===speedTurn+1&&counterSpeed.shoot===2,'双入口第二枪结算并重抽');
   check(!counterShotFx.shown&&counterShotFx.popup.count===2,'新回合再次获得两枪时重新弹出');
   singleStepAct('move','right');check(counterShotFx.active&&counterSpeed.shoot===2&&arenaEffects.turn===speedTurn+2,'直接移动保留射击并推进敌方');
   for(let i=0;i<4;i++)applyItem('counter_move_speed');
   singleStepReset();
   COUNTER_STEP.bullets.length=0;
   for(const m of monsters)SINGLE_STEP.plans.set(m.id,{type:'recover',cells:[]});
   const moveTurn=arenaEffects.turn;
   check(counterSpeed.move===1&&!counterMoveFx.active,'200%移速开场无蓝场');
   singleStepAct('move','right');
   check(arenaEffects.turn===moveTurn+1&&counterSpeed.move===2&&counterMoveFx.active,'普通移动后蓝场提示下回合两步');
   render();check(counterMoveFx.shown&&counterMoveFx.enter.origin.col===player.col,'蓝场从角色位置展开 '+JSON.stringify({fx:counterMoveFx,bonus:SINGLE_STEP.bonus,time:stepTimeFx.active,shoot:arenaEffects.shootCredit,move:arenaEffects.moveCredit,p:player.col,over:gameOver,alive:hasMonstersAlive()}));
   const blueTexture=counterTintTexture('move'),whiteTexture=counterTintTexture('white');
   const channels=image=>{
    const data=image.getContext('2d').getImageData(0,0,image.width,image.height).data,sum=[0,0,0];
    for(let i=0;i<data.length;i+=4)if(data[i+3]>128)for(let k=0;k<3;k++)sum[k]+=data[i+k];
    return sum;
   };
   const blueChannels=channels(blueTexture),whiteChannels=channels(whiteTexture);
   check(blueChannels[2]>blueChannels[1]&&blueChannels[1]>blueChannels[0]&&whiteChannels[0]>0&&whiteChannels.every(v=>v===whiteChannels[0]),'蓝色移速纹理与白色子弹时间纹理');
   const blueTexts=[];
   counterMoveFx.popup.at=performance.now()-100;
   try{ctx.fillText=function(text,...args){blueTexts.push({text,color:this.fillStyle});return fill.call(this,text,...args);};counterDrawSpeedPopup('move');}finally{ctx.fillText=fill;}
   check(blueTexts.some(t=>t.text==='+1'&&t.color==='#a4d8ff'),'头顶实际绘制蓝色移动次数');
   SINGLE_STEP.bonus=1;stepSetTimeEffect(true);render();
   check(stepTimeFx.active&&counterMoveFx.active&&!counterDrawSpeedField('move'),'白色时停优先于蓝场');
   singleStepAct('move','left');
   check(arenaEffects.turn===moveTurn+1&&counterSpeed.move===2,'白色时停移动保留蓝色预算');
   counterMoveFx.enter.at-=300;render();check(!counterDrawSpeedField('move')&&counterMoveFx.active,'充能扩散结束后只显示储备');
   singleStepAct('move','left');
   check(arenaEffects.turn===moveTurn+1&&counterSpeed.move===1&&!counterMoveFx.active&&!counterMoveFx.popup,'最后免费移动结束立即关闭蓝场');
   singleStepAct('move','right');
   check(arenaEffects.turn===moveTurn+2&&counterMoveFx.active,'普通移动后重新判定蓝场');
   singleStepAct('shoot','up');
   check(arenaEffects.turn===moveTurn+3&&counterMoveFx.active&&counterShotFx.active,'持有移动时普通射击推进敌方并独立获得射击机会');
   // 同格叠放冲锋落点、近战招架、激光首格，并在真实角色与黄场上检查最终层次。
   monsters=[];COUNTER_STEP.bullets.length=0;
   const pos=gridToPixel(5,3);
   Object.assign(player,{col:5,row:3,px:pos.x,py:pos.y,targetPx:null,targetPy:null});
   for(const [kind,col,row] of [['fighter',3,3],['small_mobile',5,4],['charger',8,3]]){
    stepSpawnOriginal('step_v5_'+kind,['地面'],null,{col,row});
   }
   singleStepReset();
   counterSpeed.shoot=2;counterShotCue();render();
   counterShotFx.enter.at-=100;counterShotFx.popup.at-=100;
   const layers=[],q=cellRect(5,3),rect=ctx.fillRect,parry=counterDrawParry,dodge=counterDrawDodge,art=scrapDraw;
   try{
    ctx.fillRect=function(x,y,...args){
     if(x===q.xL+2&&y===q.yT+2&&this.fillStyle.includes('55, 135, 255'))layers.push('blue');
     if(x===q.xL+1&&y===q.yT+1&&this.fillStyle.includes('255, 194, 56'))layers.push('yellow');
     return rect.call(this,x,y,...args);
    };
    scrapDraw=function(key,x,y,...args){if(key==='redGrid'&&x===q.xL&&y===q.yT)layers.push('red');return art(key,x,y,...args);};
    drawPlayer=function(...args){layers.push('hero');return hero(...args);};
    ctx.drawImage=function(image,...args){if(image===counterShotFx.surface)layers.push('gold');return draw.call(this,image,...args);};
    counterDrawParry=function(c,...args){if(stepVariantCellMatches(c,player))layers.push('arrow');return parry(c,...args);};
    counterDrawDodge=function(c,...args){if(stepVariantCellMatches(c,player))layers.push('white');return dodge(c,...args);};
    render();
   }finally{
    ctx.fillRect=rect;ctx.drawImage=draw;drawPlayer=hero;scrapDraw=art;
    counterDrawParry=parry;counterDrawDodge=dodge;
   }
   const sequence=['blue','red','hero','gold'];
   check(sequence.every((key,i)=>layers[i]===key)&&layers.slice(4).includes('white')&&layers.slice(4).filter(x=>x==='arrow').length===3&&!layers.includes('yellow'),'脚下预告叠层 '+layers);
   const surface=counterShotFx.surface;
   const rgba=surface.getContext('2d').getImageData(0,0,surface.width,surface.height).data;
   let peak=0;for(let i=3;i<rgba.length;i+=4)peak=Math.max(peak,rgba[i]);
   check(peak>0,'充能扩散时有实际绘制');
   counterShotFx.enter.at-=300;
   check(!counterDrawShotField()&&counterShotFx.active&&counterExtraCount('shoot')===1,'扩散结束不保留全屏冻结，射击仍存一发');
  });assert.deepEqual(errors,[]);await page.close();console.log('PASS '+file+' 反制子弹时间扩散、顶层冻结、残影亮边、退出及重开');
 }
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
