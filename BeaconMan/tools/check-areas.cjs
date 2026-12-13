const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const {chromium}=require(process.env.BEACON_PLAYWRIGHT_MODULE||'playwright');
const {establishedGame}=require('../tests/fixtures.cjs');
const Sim=require('../src/simulation.js');
const root=path.resolve(__dirname,'..'),url=pathToFileURL(path.join(root,'demo.html')).href;
const checks=[],errors=[],network=[];
async function main(){
 const browser=await chromium.launch({channel:'chrome',headless:true});
 try{
  const context=await browser.newContext({viewport:{width:1440,height:1000},acceptDownloads:true});
  await context.route(/^https?:/,r=>r.abort());const p=await context.newPage();p.setDefaultTimeout(15000);
  p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url());});
  await p.goto(url);await p.waitForFunction(()=>window.beaconGame&&window.beaconWorld&&window.beaconGameUI);
  const state=()=>p.evaluate(()=>beaconGame.getState()),world=()=>p.evaluate(()=>beaconWorld.getState()),menu=()=>p.evaluate(()=>beaconGameUI.getState());
  const idle=async()=>{await p.waitForFunction(()=>!beaconGameUI.getState().busy);await p.evaluate(()=>{for(let i=0;i<100&&['ship','total'].includes(beaconGameUI.getState().settlement?.phase);i++)beaconGameUI.skipSettlement();});},click=async s=>{await p.locator(s).click();await idle();},esc=async()=>{await idle();await p.keyboard.press('Escape');};
  async function auditHud(){
   for(const selector of ['#game-clock .time-ring','#game-clock .energy-card','[data-resource="money"]','[data-resource="honor"]'])assert.equal(await p.locator(selector).isVisible(),true,selector);
   assert.equal(await p.locator('.game-resource').count(),2);assert.equal(await p.locator('.panel-energy,#game-panel-energy').count(),0);
   const layout=await p.evaluate(()=>{const h=document.querySelector('.game-hud'),r=h.getBoundingClientRect(),z=Number(getComputedStyle(h).zIndex),modal=Number(getComputedStyle(document.getElementById('game-modal')).zIndex);return{z,modal,right:r.right,bottom:r.bottom,width:innerWidth,height:innerHeight};});
   assert.ok(layout.z>layout.modal);assert.ok(layout.right<=layout.width&&layout.bottom<=layout.height);
  }
  async function load(change){const s=establishedGame().getState();change?.(s);await p.evaluate(s=>localStorage.setItem('beaconman-game-v8',JSON.stringify(s)),s);await p.reload();await p.waitForFunction(()=>window.beaconGame&&window.beaconWorld);}
  async function enter(id){if((await menu()).view)await p.evaluate(()=>beaconGameUI.close());await p.evaluate(id=>window.dispatchEvent(new CustomEvent('beacon:enter-zone',{detail:{id}})),id);assert.equal((await world()).area,id);}
  async function moveToward(x,z){const q=(await world()).position,yaw=await p.evaluate(()=>beaconDemo.getEditorState().camera.yaw*Math.PI/180),dx=x-q.x,dz=z-q.z,h=dx*Math.cos(yaw)-dz*Math.sin(yaw),v=-dx*Math.sin(yaw)-dz*Math.cos(yaw),keys=[];
   if(Math.abs(h)>Math.abs(v)*.38)keys.push(h>0?'ArrowRight':'ArrowLeft');if(Math.abs(v)>Math.abs(h)*.38)keys.push(v>0?'ArrowUp':'ArrowDown');
   for(const key of keys)await p.keyboard.down(key);await p.waitForTimeout(65);for(const key of keys)await p.keyboard.up(key);
  }
  async function walk(id){await p.locator('#scene').focus();const area=(await world()).area,t=await p.evaluate(({area,id})=>beaconWorld.getAreas().find(a=>a.id===area).targets.find(t=>t.id===id),{area,id});assert.ok(t&&t.enabled,'目标不可交互 '+id);
   for(let n=0;n<95;n++){if((await world()).nearFacility===id)return;await moveToward(t.x,t.z);}throw new Error('无法走到设施 '+area+'/'+id+' '+JSON.stringify(await world()));
  }
  async function use(id){await walk(id);await p.keyboard.press('Space');assert.ok((await menu()).view,'设施没有打开菜单 '+id);}
  async function adjustBuy(id,n){await confirm('[data-action="trade-tab"][data-tab="'+'buy'+'"]');for(let i=0;i<n;i++)await click('[data-action="trade-adjust"][data-item="'+id+'"][data-delta="1"]');}
  async function addSell(id,n){await confirm('[data-action="trade-tab"][data-tab="sell"]');await confirm('[data-action="inventory-tab"][data-tab="'+(Sim.FOODS[id]?'food':Sim.FUELS[id]?'power':'materials')+'"]');for(let i=0;i<n;i++)await click('#warehouse-panel [data-action="sell-add"][data-item="'+id+'"]');}
  async function confirm(selector,acceptNight=true){await auditHud();const before=await state();await p.locator(selector).first().focus();await p.keyboard.press('Enter');
   if((await menu()).view==='night-confirm'){
    assert.equal(await p.locator('.night-confirm-message').textContent(),'继续进入深夜将视为熬夜，次日下午1起床，醒来后健康下降一档，确认是否继续？');assert.deepEqual(await state(),before,'确认前不应改变经营状态');
    if(acceptNight){await p.locator('[data-action="night-proceed"]').focus();await p.keyboard.press('Enter');}
   }
   await idle();await auditHud();
  }
  async function check(name,fn){await fn();checks.push(name);console.log('PASS '+name);}
  await check('单HTML离线加载，主岛原视角、速度与三倍灯塔保留',async()=>{
   assert.equal((await menu()).view,'help');await esc();assert.equal((await menu()).view,null);
   const d=await p.evaluate(()=>({s:beaconDemo.getState(),e:beaconDemo.getEditorState(),l:beaconDemo.getLayout()}));assert.equal(d.e.camera.viewHeight,24);assert.equal(d.s.baseSpeed,7.68);assert.equal(d.l.objects['lighthouse-tower'].scale[0],3);
   assert.equal(await p.locator('#error').evaluate(e=>e.classList.contains('visible')),false);
  });
  await check('主界面仓库四个页签可查看；场景外不能进食，空格不会确认菜单',async()=>{
   const before=await state();await click('[data-action="inventory"]');assert.equal(await p.locator('.inventory-tabs button').count(),4);
   assert.equal(await p.locator('[data-action="eat"]').count(),0);await p.keyboard.press('Space');assert.deepEqual(await state(),before);
   await confirm('[data-action="inventory-tab"][data-tab="materials"]');assert.equal(await p.locator('.inventory-cell').count(),40);assert.equal(await p.locator('button.inventory-cell').count(),7);
   await confirm('[data-action="inventory-tab"][data-tab="items"]');assert.match(await p.locator('#warehouse-panel').textContent(),/尚未获得道具/);
   await esc();assert.equal((await menu()).view,null);assert.equal((await world()).area,null);assert.deepEqual(await state(),before);
  });
  await check('四项状态常驻弹窗上方，荣誉等级沿用里程碑，操作指引随菜单切换',async()=>{
   await load();await auditHud();assert.equal(await p.locator('.play-guide').isVisible(),true);assert.equal(await p.locator('.play-guide .guide-row').count(),3);assert.equal(await p.locator('.honor-level').textContent(),'等级1');
   await click('[data-action="help"]');await auditHud();assert.equal(await p.locator('.menu-guide').isVisible(),true);assert.equal(await p.locator('.play-guide').isVisible(),false);assert.equal(await p.locator('.menu-guide .guide-row').count(),2);await esc();
   for(const [honor,level]of [[12,2],[30,3],[70,4],[130,5],[220,6]]){await load(s=>{s.honor=honor;s.unlocks.specialTrade=true;s.unlocks.advancedShips=honor>=30;s.unlocks.level3=honor>=70;});assert.equal(await p.locator('.honor-level').textContent(),'等级'+level);}
   await load();
  });
  await check('右侧仓库为四列十行，可滚动拖动和翻页，拖动不误选或改变状态',async()=>{
   await load(s=>{for(let i=1;i<=45;i++)s.items['道具'+i]=i;});await click('[data-action="inventory"]');await confirm('[data-action="inventory-tab"][data-tab="items"]');const before=await state();
   assert.equal(await p.locator('.inventory-cell').count(),40);assert.equal(await p.locator('button.inventory-cell').count(),40);assert.equal(await p.locator('.inventory-grid').evaluate(e=>getComputedStyle(e).gridTemplateColumns.split(' ').length),4);
   const b=await p.locator('#warehouse-scroll').boundingBox(),selected=await p.locator('.inventory-cell.selected').getAttribute('data-item');await p.mouse.move(b.x+b.width/2,b.y+140);await p.mouse.down();await p.mouse.move(b.x+b.width/2,b.y+30,{steps:8});await p.mouse.up();await p.waitForTimeout(220);
   assert.ok(await p.locator('#warehouse-scroll').evaluate(e=>e.scrollTop)>50);assert.equal(await p.locator('.inventory-cell.selected').getAttribute('data-item'),selected);assert.deepEqual(await state(),before);
   await click('[data-action="inventory-page"][data-delta="1"]');assert.equal(await p.locator('.inventory-cell').count(),40);assert.equal(await p.locator('button.inventory-cell').count(),5);assert.deepEqual(await state(),before);await esc();
  });
  await check('真实移动靠近区域后空格进入子场景；空格交互、回车确认、Esc逐层返回',async()=>{
   await p.locator('#scene').focus();await p.keyboard.down('ArrowUp');try{await p.waitForFunction(()=>beaconDemo.getState().nearZone==='lighthouse');}finally{await p.keyboard.up('ArrowUp');}
   const old=(await world()).position;await p.keyboard.press('Space');assert.equal((await world()).area,'lighthouse');assert.equal((await menu()).view,null);
   await use('tower');assert.equal((await menu()).view,'tower');assert.equal(await p.locator('[data-action="tower-room"]').count(),3);
   await p.keyboard.press('Space');assert.equal((await menu()).view,'tower');await p.keyboard.press('Enter');assert.equal((await menu()).view,'room');assert.equal((await menu()).params.room,'wall');
   await esc();assert.equal((await menu()).view,'tower');await esc();assert.equal((await menu()).view,null);assert.equal((await world()).area,'lighthouse');await esc();assert.equal((await world()).area,null);
   const back=(await world()).position;assert.ok(Math.hypot(back.x-old.x,back.z-old.z)<.1);assert.equal((await state()).slot,0);
  });
  await check('四个子空间沿用原模型几何，家区为原房子透视；原方位与布局保留',async()=>{
   const expected={lighthouse:['lighthouse-tower','maintenance-shed'],home:['home-house'],dock:['dock-pier','boat-1'],beach:['beach-driftwood','tide-pool']};
   for(const id of Object.keys(expected)){await enter(id);const a=await p.evaluate(id=>beaconWorld.getAreas().find(a=>a.id===id),id);assert.ok(a.reuse.meshes>0);assert.equal(a.reuse.sharedGeometries,a.reuse.meshes);for(const model of expected[id])assert.ok(a.reusedModels.includes(model),model);if(id==='home')assert.ok(a.reuse.cutawayHidden>0);}
  });
  await check('返回入口遵循主岛连接：灯塔右下、家中原房门、码头右侧、沙滩上方；均可实走返回',async()=>{
   await load();
   for(const id of ['lighthouse','home','dock','beach']){
    const before=await state(),old=(await world()).position;await enter(id);
    const direction=await p.evaluate(id=>{const a=beaconWorld.getAreas().find(a=>a.id===id),t=a.targets.find(t=>t.id==='exit'),o=beaconDemo.projectMapPoint(0,0,0),e=beaconDemo.projectMapPoint(t.x,0,t.z);return{x:e.x-o.x,y:e.y-o.y};},id);
    if(id==='lighthouse')assert.ok(direction.x>0&&direction.y>0,'灯塔应往右下的主岛道路返回');
    if(id==='home')assert.ok(direction.x<0&&direction.y>0,'房门应保留在原房子的正面');
    if(id==='dock')assert.ok(direction.x>Math.abs(direction.y)*2,'码头应明显向右返回主岛');
    if(id==='beach')assert.ok(direction.y<0&&direction.x<0,'沙滩应往上方偏左的来路返回');
    await walk('exit');await p.keyboard.press('Space');assert.equal((await world()).area,null);
    const back=(await world()).position;assert.ok(Math.hypot(back.x-old.x,back.z-old.z)<.1);assert.deepEqual(await state(),before);
   }
  });
  await check('沙滩三处设施位于画面下方海岸，原漂流木随交互点平移，主岛原布局保持',async()=>{
   await load();const original=await p.evaluate(()=>beaconDemo.getLayout());await enter('beach');
   const layout=await p.evaluate(()=>{const a=beaconWorld.getAreas().find(a=>a.id==='beach'),origin=beaconDemo.projectMapPoint(0,0,0);return a.targets.filter(t=>t.id!=='exit').map(t=>{
    let shoreDistance=Infinity;for(let i=0;i<a.walkOutline.length;i++){const [ax,az]=a.walkOutline[i],[bx,bz]=a.walkOutline[(i+1)%a.walkOutline.length],dx=bx-ax,dz=bz-az,s=Math.max(0,Math.min(1,((t.x-ax)*dx+(t.z-az)*dz)/(dx*dx+dz*dz)));shoreDistance=Math.min(shoreDistance,Math.hypot(t.x-ax-s*dx,t.z-az-s*dz));}
    const q=beaconDemo.projectMapPoint(t.x,0,t.z);return{id:t.id,down:q.y-origin.y,shoreDistance};
   });});
   assert.equal(layout.length,3);for(const t of layout){assert.ok(t.down>60,t.id+' 应在下方');assert.ok(t.shoreDistance<2.3,t.id+' 应靠近海岸');}
   const safe=await p.evaluate(()=>beaconWorld.getAreas().find(a=>a.id==='beach').targets.find(t=>t.id==='salvage-safe'));assert.ok(Math.abs(safe.x-3.7)<.01&&Math.abs(safe.z-6)<.01);
   await esc();await enter('beach');assert.deepEqual(await p.evaluate(()=>beaconDemo.getLayout()),original);
  });
  await check('厨房打开同一背包食物页，可回车吃饭；外层背包仍只读',async()=>{
   await load(s=>{s.stamina=1;});await enter('home');await use('kitchen');assert.equal((await menu()).view,'inventory');assert.equal((await menu()).params.kitchen,true);
   const before=await state();assert.equal(await p.locator('button.inventory-cell').first().getAttribute('data-item'),'water');await click('.inventory-cell[data-item="food1"]');await p.locator('[data-action="eat"][data-food="food1"]').focus();await p.keyboard.press('Space');assert.deepEqual(await state(),before);
   await p.keyboard.press('Enter');assert.equal((await state()).stamina,2);assert.equal((await state()).slot,0);
   await esc();await click('[data-action="inventory"]');assert.equal(await p.locator('[data-action="eat"]').count(),0);await esc();
  });
  await check('八种食物格只显示图标名称数量，详情显示恢复效果，厨房食用海产',async()=>{
   await load(s=>{s.stamina=1;for(const id of Object.keys(Sim.FOODS))s.inventory[id]=2;});await enter('home');await use('kitchen');
   assert.equal(await p.locator('button.inventory-cell').count(),9);
   for(const [id,food]of Object.entries(Sim.FOODS)){
    const cell=p.locator('.inventory-cell[data-item="'+id+'"]');assert.equal(await cell.locator('.slot-name').textContent(),food.name);assert.equal(await cell.locator('.slot-effect').count(),0);assert.equal(await cell.locator('[data-resource-icon="'+id+'"]').count(),1);
    await click('.inventory-cell[data-item="'+id+'"]');assert.match(await p.locator('.warehouse-detail').textContent(),new RegExp(food.description));
   }
   assert.doesNotMatch(await p.locator('#warehouse-panel').textContent(),/炖汤|便当|热餐/);
   await p.screenshot({path:path.join(root,'tests','food-variants-1440.png')});
   await click('.inventory-cell[data-item="fish"]');await confirm('[data-action="eat"]');assert.equal((await state()).stamina,3);assert.equal((await state()).inventory.fish,1);assert.equal((await state()).slot,0);
   await click('.inventory-cell[data-item="conch"]');assert.equal(await p.locator('[data-action="eat"]').isDisabled(),true);await esc();await confirm('[data-action="wait"]');await esc();await use('kitchen');await click('.inventory-cell[data-item="conch"]');await confirm('[data-action="eat"]');assert.equal((await state()).foodEffect.active,true);assert.match(await p.locator('.food-effect-badge').textContent(),/持续饱腹/);
   await click('.inventory-cell[data-item="foodSlow"]');assert.equal(await p.locator('[data-action="eat"]').isDisabled(),true);
   await p.setViewportSize({width:390,height:844});assert.equal(await p.locator('#warehouse-panel').evaluate(e=>e.scrollWidth<=e.clientWidth+1),true);await p.screenshot({path:path.join(root,'tests','food-variants-390.png')});await p.setViewportSize({width:1440,height:1000});await esc();
  });
  await check('清水占食物格，厨房饮用后置灰，刷新与切页保留，次日恢复',async()=>{
   await load(s=>{s.stamina=2;});await click('[data-action="inventory"]');assert.equal(await p.locator('.inventory-cell[data-item="water"]').count(),1);await click('.inventory-cell[data-item="water"]');assert.equal(await p.locator('[data-action="water"]').count(),0);await esc();
   await enter('home');await use('kitchen');await click('.inventory-cell[data-item="water"]');const before=await state();await confirm('[data-action="water"]');const after=await state();assert.equal(after.stamina,3);assert.equal(after.slot,before.slot);assert.deepEqual(after.inventory,before.inventory);assert.equal(after.waterUsed,true);
   const cell=p.locator('.inventory-cell[data-item="water"]');assert.equal(await cell.isDisabled(),true);assert.match(await cell.getAttribute('class'),/daily-used/);assert.equal(await cell.locator('.slot-count').textContent(),'0/1');assert.equal(await cell.evaluate(e=>getComputedStyle(e).filter),'grayscale(1)');assert.equal(await p.locator('[data-action="water"]').isDisabled(),true);await p.screenshot({path:path.join(root,'tests','water-used.png')});
   await confirm('[data-action="inventory-tab"][data-tab="materials"]');assert.equal(await p.locator('[data-item="water"]').count(),0);await confirm('[data-action="inventory-tab"][data-tab="food"]');assert.equal(await cell.isDisabled(),true);
   await p.reload();await p.waitForFunction(()=>window.beaconGame&&window.beaconWorld);await click('[data-action="inventory"]');assert.equal(await cell.isDisabled(),true);await esc();
   while((await state()).slot<5){await confirm('[data-action="wait"]');await esc();}
   await enter('home');await use('bed');await confirm('[data-action="overnight"]');assert.equal((await state()).day,2);assert.equal((await state()).waterUsed,false);await esc();await use('kitchen');assert.equal(await cell.isDisabled(),false);assert.equal(await cell.locator('.slot-count').textContent(),'1/1');assert.equal(await cell.evaluate(e=>getComputedStyle(e).filter),'none');
   await click('.inventory-cell[data-item="water"]');assert.equal(await p.locator('[data-action="water"]').isDisabled(),true);assert.equal((await state()).waterUsed,false);await esc();
  });
  await check('食物用尽后清水仍保留一格；海产可卖，清水不可加入订单',async()=>{
   await load(s=>{for(const id of Object.keys(Sim.FOODS))s.inventory[id]=0;});await click('[data-action="inventory"]');assert.equal(await p.locator('button.inventory-cell').count(),1);assert.equal(await p.locator('.inventory-cell[data-item="water"]').count(),1);await esc();
   await load(s=>{s.slot=2;s.inventory.crab=2;});await enter('dock');await use('merchant');await addSell('crab',1);assert.equal(await p.locator('[data-quantity="crab"]').textContent(),'1');assert.equal(await p.locator('.inventory-cell[data-item="water"]').isDisabled(),true);const before=await state();await confirm('[data-action="trade"]');assert.equal((await state()).inventory.crab,1);assert.equal((await state()).money,before.money+25);assert.equal((await state()).waterUsed,false);await esc();await esc();
  });
  await check('原v3存档保留食物、饮水与持续效果，补齐海产并正常打开仓库',async()=>{
   await load(s=>{s.waterUsed=true;s.foodEffect={active:true,elapsed:1};s.inventory.food3=7;for(const stock of [s.inventory,...Object.values(s.market)])for(const id of ['kelp','fish','crab','conch'])delete stock[id];});
   const s=await state();assert.equal(s.inventory.food3,7);assert.equal(s.inventory.fish,0);assert.equal(s.waterUsed,true);assert.deepEqual(s.foodEffect,{active:true,elapsed:1});await click('[data-action="inventory"]');assert.equal(await p.locator('.inventory-cell[data-item="food3"] .slot-name').textContent(),'肉罐头');assert.equal(await p.locator('.inventory-cell[data-item="water"]').isDisabled(),true);await esc();
  });
  await check('床可达，小憩跳过两格恢复2点；结算完成后Esc直接返回场景',async()=>{
   await load(s=>{s.stamina=1;});await enter('home');await use('bed');assert.equal((await menu()).view,'bed');await confirm('[data-action="nap"]');assert.equal((await state()).stamina,3);assert.equal((await state()).slot,2);
   assert.equal((await menu()).view,'report');await esc();assert.equal((await menu()).view,null);assert.equal((await world()).area,'home');
  });
  await check('电视可达，今天明天同屏16张卡片，四列两日标题完整，查询免费',async()=>{
   await load();await enter('home');await use('tv');const before=await state();assert.equal((await menu()).view,'tv');assert.equal(await p.locator('[data-action="forecast"]').count(),0);assert.equal(await p.locator('.forecast-day').count(),2);assert.equal(await p.locator('.forecast-card').count(),16);assert.deepEqual(await p.locator('.forecast-day-head h3').allTextContents(),['今天（第1天）','明天（第2天）']);
   for(const section of await p.locator('.forecast-day').all()){assert.equal(await section.locator('.forecast-card').count(),8);assert.equal(await section.locator('.forecast-grid').evaluate(e=>getComputedStyle(e).gridTemplateColumns.split(' ').length),4);}await p.locator('.forecast-day').nth(1).scrollIntoViewIfNeeded();assert.deepEqual(await state(),before);await esc();
  });
  await check('发电站可步行交互；沿用检修升级，操作先于同格通航',async()=>{
   await load();await enter('lighthouse');await use('generator');assert.equal((await menu()).view,'generator');await confirm('[data-action="maintain"]');assert.equal((await state()).facilities.generator.condition,100);assert.equal((await state()).stamina,3);assert.equal((await state()).slot,0);await esc();assert.equal((await menu()).view,'generator');await esc();
  });
  await check('码头无船时无贸易交互，有船后沿原栈桥行走并整单交易',async()=>{
   await load();await enter('dock');let boat=await p.evaluate(()=>beaconWorld.getAreas().find(a=>a.id==='dock').targets.find(t=>t.id==='merchant'));assert.equal(boat.enabled,false);
   for(let i=0;i<22;i++){const pos=(await world()).position;if(Math.hypot(pos.x+1,pos.z-7.2)<.65)break;await moveToward(-1,7.2);}await p.keyboard.press('Space');assert.equal((await menu()).view,null);
   await load(s=>{s.slot=2;s.honorLevel=6;s.money=100;});await enter('dock');await use('merchant');assert.equal((await menu()).view,'trade');const before=await state();
   await adjustBuy('fuel',1);await adjustBuy('wood',1);await confirm('[data-action="trade"]');assert.equal((await state()).slot,2);assert.equal((await state()).stamina,before.stamina);assert.equal((await state()).inventory.fuel,before.inventory.fuel+1);assert.equal((await state()).inventory.wood,before.inventory.wood+1);await esc();await esc();
  });
  await check('傍晚免费交易后商队仍在港，推进至深夜1才离开且隐藏模型与交互',async()=>{
   await load(s=>{s.slot=4;});await enter('dock');await use('merchant');await addSell('wood',1);await confirm('[data-action="trade"]');assert.equal((await state()).slot,4);await esc();assert.equal((await menu()).view,'trade');assert.equal(await p.evaluate(()=>beaconWorld.getAreas().find(a=>a.id==='dock').targets.find(t=>t.id==='merchant').enabled),true);await esc();await confirm('[data-action="wait"]');await esc();assert.equal((await state()).slot,5);assert.equal((await world()).area,'dock');assert.equal(await p.evaluate(()=>beaconWorld.getAreas().find(a=>a.id==='dock').targets.find(t=>t.id==='merchant').enabled),false);
  });
  await check('买入与卖出清单分别保留；仓库点选加入卖单，中间点选减少，免费独立结算',async()=>{
   await load(s=>{s.slot=2;s.honorLevel=6;s.money=100;});await enter('dock');await use('merchant');assert.equal(await p.locator('.trade-tabs button').count(),2);assert.equal(await p.locator('[data-cart]').count(),0);
   const before=await state();await adjustBuy('fuel',2);await addSell('wood',2);assert.equal(await p.locator('[data-quantity="wood"]').textContent(),'2');
   await click('.sell-item-remove[data-item="wood"]');assert.equal(await p.locator('[data-quantity="wood"]').textContent(),'1');await click('.sell-line [data-action="sell-add"][data-item="wood"]');assert.equal(await p.locator('[data-quantity="wood"]').textContent(),'2');assert.deepEqual(await state(),before);
   await confirm('[data-action="trade-tab"][data-tab="buy"]');assert.equal(await p.locator('[data-quantity="fuel"]').textContent(),'2');await confirm('[data-action="trade"]');const bought=await state();assert.equal(bought.slot,2);assert.equal(bought.stamina,4);assert.equal(bought.inventory.fuel,before.inventory.fuel+2);assert.equal(bought.inventory.wood,before.inventory.wood);assert.equal(bought.money,before.money-30);await esc();
   await confirm('[data-action="trade-tab"][data-tab="sell"]');assert.equal(await p.locator('[data-quantity="wood"]').textContent(),'2');await p.screenshot({path:path.join(root,'tests','trade-sell-preview.png')});
   await confirm('[data-action="trade"]');const sold=await state();assert.equal(sold.slot,bought.slot);assert.equal(sold.stamina,4);assert.equal(sold.inventory.wood,bought.inventory.wood-2);assert.equal(sold.money,bought.money+6);assert.equal(await p.locator('[data-resource="money"] b').textContent(),String(sold.money));await esc();assert.equal(await p.locator('[data-action="trade"]').isDisabled(),true);await esc();
  });
  await check('贸易数量受库存和持有量限制，缺钱与空单不能提交，取消不扣资源',async()=>{
   await load(s=>{s.slot=2;s.honorLevel=6;s.money=1000;});await enter('dock');await use('merchant');const before=await state();await adjustBuy('fuel',Sim.CONFIG.stock.fuel);assert.equal(await p.locator('[data-action="trade-adjust"][data-item="fuel"][data-delta="1"]').isDisabled(),true);
   for(let i=0;i<Sim.CONFIG.stock.fuel;i++)await click('[data-action="trade-adjust"][data-item="fuel"][data-delta="-1"]');assert.equal(await p.locator('[data-action="trade-adjust"][data-item="fuel"][data-delta="-1"]').isDisabled(),true);assert.equal(await p.locator('[data-action="trade"]').isDisabled(),true);
   await addSell('wood',before.inventory.wood);assert.equal(await p.locator('#warehouse-panel [data-action="sell-add"][data-item="wood"]').isDisabled(),true);for(let i=0;i<before.inventory.wood;i++)await click('.sell-item-remove[data-item="wood"]');assert.equal(await p.locator('[data-action="trade"]').isDisabled(),true);await esc();assert.deepEqual(await state(),before);
   await load(s=>{s.slot=2;s.honorLevel=6;s.money=0;});await enter('dock');await use('merchant');const poor=await state();await adjustBuy('fuel',1);assert.equal(await p.locator('[data-action="trade"]').isDisabled(),true);assert.match(await p.locator('#game-order-label').textContent(),/金钱不足/);await esc();assert.deepEqual(await state(),poor);
  });
  await check('沙滩三个设施可分别步行交互；钓鱼与两档打捞成本正确',async()=>{
   for(const [id,action]of [['fishing','fish'],['salvage-safe','salvage'],['salvage-deep','salvage']]){
    await load();await enter('beach');await use(id);assert.equal((await menu()).params.facility,id);await confirm('[data-action="'+action+'"]');assert.equal((await state()).slot,0);assert.equal((await state()).stamina,3);await esc();await esc();
   }
  });
  await check('最后一点用完不推进时间，健康降档并保留在工作地点',async()=>{
   await load(s=>{s.stamina=1;});await enter('beach');await use('salvage-safe');await confirm('[data-action="salvage"]');assert.equal((await state()).slot,0);assert.equal((await state()).stamina,0);assert.equal((await state()).health,2);assert.equal((await world()).area,'beach');await esc();assert.equal(await p.locator('[data-action="salvage"]').isDisabled(),true);await esc();await enter('home');await use('bed');await confirm('[data-action="nap"]');assert.equal((await state()).slot,2);assert.equal((await state()).stamina,2);assert.equal((await state()).health,1);assert.equal((await world()).area,'home');
  });
  await check('控制室值班自动完成余夜，次日下午1醒满',async()=>{
   await load(s=>{s.slot=5;s.stamina=1;});await enter('lighthouse');await use('tower');await confirm('[data-action="tower-room"][data-room="control"]');await confirm('[data-action="watch"]');const s=await state();assert.equal(s.day,2);assert.equal(s.slot,2);assert.equal(s.stamina,4);assert.equal((await world()).area,'home');assert.ok(s.history.filter(v=>v.day===1&&v.slot>=5).every(v=>v.watch));await esc();await esc();
  });
  await check('傍晚推进先确认；空格不确认，取消、Esc和关闭不扣资源，回车只执行一次',async()=>{
   await load(s=>{s.slot=4;});const before=await state();await confirm('[data-action="wait"]',false);assert.equal((await menu()).view,'night-confirm');await p.keyboard.press('Space');assert.deepEqual(await state(),before);await esc();assert.equal((await menu()).view,null);
   await confirm('[data-action="wait"]',false);await click('[data-action="night-cancel"]');assert.deepEqual(await state(),before);await confirm('[data-action="wait"]',false);await click('#game-close');assert.deepEqual(await state(),before);
   await confirm('[data-action="wait"]',false);await p.screenshot({path:path.join(root,'tests','night-confirm-preview.png')});await confirm('[data-action="night-proceed"]');const after=await state();assert.equal(after.slot,5);assert.equal(after.health,1);assert.equal(after.nightPenaltyPending,true);assert.equal(after.stamina,4);assert.equal(after.actionCount,before.actionCount+1);assert.equal(after.nightWorked,true);
  });
  await check('深夜常规工作无重复熬夜确认；小憩直接结束当日',async()=>{
   for(const c of [{area:'beach',facility:'fishing',action:'fish'},{area:'beach',facility:'salvage-deep',action:'salvage'},{area:'lighthouse',facility:'generator',action:'maintain'},{area:'lighthouse',facility:'generator',action:'upgrade'},{area:'home',facility:'bed',action:'nap'}]){
    await load(s=>{s.money=1000;s.slot=5;for(const id of Object.keys(s.inventory))s.inventory[id]=100;});await enter(c.area);await use(c.facility);const before=await state();await confirm('[data-action="'+c.action+'"]',false);assert.equal((await menu()).view,'report',c.action);assert.equal((await state()).actionCount,before.actionCount+1);assert.equal((await state()).slot,c.action==='nap'?2:5);assert.equal((await state()).day,c.action==='nap'?2:1);
   }
  });
  await check('傍晚工作不进入深夜；进食查询不改变熬夜状态，傍晚睡觉次晨醒来',async()=>{
   await load(s=>{s.slot=4;});await enter('beach');await use('salvage-safe');await confirm('[data-action="salvage"]',false);assert.equal((await state()).slot,4);assert.equal((await state()).nightWorked,false);await load(s=>{s.slot=4;s.stamina=1;});await enter('home');await use('kitchen');await click('.inventory-cell[data-item="food1"]');await confirm('[data-action="eat"]');await esc();const before=await state();await use('tv');assert.deepEqual(await state(),before);await esc();await use('bed');await confirm('[data-action="overnight"]',false);assert.equal((await state()).day,2);assert.equal((await state()).slot,0);assert.equal((await state()).health,0);
  });
  await check('深夜3打捞后仍可安排，结束时段才补觉至次日下午1',async()=>{
   await load(s=>{s.slot=7;});await enter('beach');await use('salvage-safe');await confirm('[data-action="salvage"]');assert.equal((await state()).day,1);assert.equal((await state()).slot,7);assert.equal((await world()).area,'beach');await esc();await esc();await confirm('[data-action="wait"]');assert.equal((await state()).day,2);assert.equal((await state()).slot,2);assert.equal((await state()).stamina,4);assert.equal((await world()).area,'home');assert.equal(await p.locator('.time-ring-center strong').textContent(),'下午1');assert.deepEqual((await state()).history.filter(v=>v.day===2).map(v=>v.slot),[0]);await esc();assert.equal((await menu()).view,null);
  });
  await check('同一时段多次工作，跨设施连续消耗降档；精力充沛免下一次体力',async()=>{
   await load();await enter('beach');await use('salvage-safe');await confirm('[data-action="salvage"]');await esc();await esc();await enter('lighthouse');await use('generator');await confirm('[data-action="maintain"]');assert.equal((await state()).slot,0);assert.equal((await state()).stamina,2);assert.equal((await state()).health,2);await load(s=>{s.health=0;s.stamina=0;});await enter('lighthouse');await use('generator');assert.equal(await p.locator('[data-action="maintain"]').isDisabled(),false);await confirm('[data-action="maintain"]');assert.equal((await state()).stamina,0);assert.equal((await state()).health,1);assert.equal((await state()).inventory.metal1,0);
  });
  await check('急需休息禁用工作、等待和小憩，睡觉可恢复至疲惫',async()=>{
   await load(s=>{s.health=3;s.stamina=3;});assert.equal(await p.locator('[data-action="wait"]').isDisabled(),true);await enter('lighthouse');await use('generator');assert.equal(await p.locator('[data-action="maintain"]').isDisabled(),true);await esc();await enter('home');await use('bed');assert.equal(await p.locator('[data-action="nap"]').isDisabled(),true);assert.equal(await p.locator('[data-action="overnight"]').isDisabled(),false);await confirm('[data-action="overnight"]');assert.equal((await state()).day,2);assert.equal((await state()).slot,0);assert.equal((await state()).stamina,4);assert.equal((await state()).health,2);assert.equal(await p.locator('[data-action="wait"]').isDisabled(),false);
  });
  await check('深夜记录刷新保留；深夜小憩仅恢复2点，健康按熬夜处理',async()=>{
   await load(s=>{s.slot=4;s.stamina=1;});await confirm('[data-action="wait"]');await p.reload();await p.waitForFunction(()=>window.beaconGame&&window.beaconWorld);assert.equal((await state()).nightWorked,true);assert.equal((await state()).health,1);assert.equal((await state()).nightPenaltyPending,true);await enter('home');await use('bed');assert.match(await p.locator('[data-action="overnight"]').textContent(),/次日下午1/);await p.screenshot({path:path.join(root,'tests','night-sleep-preview.png')});await confirm('[data-action="nap"]');assert.equal((await state()).day,2);assert.equal((await state()).slot,2);assert.equal((await state()).stamina,3);assert.equal((await state()).health,2);assert.equal((await state()).nightWorked,false);await p.screenshot({path:path.join(root,'tests','night-wake-preview.png')});
  });
  await check('三个深夜时段均可小憩到次日下午1，低体力不被直接补满',async()=>{
   for(const slot of [5,6,7]){await load(s=>{s.slot=slot;s.stamina=0;s.health=2;});await enter('home');await use('bed');await confirm('[data-action="nap"]');assert.equal((await state()).day,2);assert.equal((await state()).slot,2);assert.equal((await state()).stamina,2);assert.equal((await state()).health,3);assert.equal((await state()).nightPenaltyPending,false);assert.equal((await world()).area,'home');}
  });
  await check('旧v2存档迁移为v8并保留库存；零体力存档不自动推进',async()=>{
   const old=establishedGame().getState();old.version=2;old.money=234;old.stamina=2;delete old.items;delete old.inventory.junk;for(const m of Object.values(old.market))delete m.junk;await p.evaluate(s=>{for(const n of [3,4,5,6,7,8])localStorage.removeItem('beaconman-game-v'+n);localStorage.setItem('beaconman-game-v2',JSON.stringify(s));},old);await p.reload();await p.waitForFunction(()=>window.beaconGame);assert.equal((await state()).version,8);assert.equal((await state()).money,234);assert.equal((await state()).inventory['junk-rope'],0);assert.equal((await state()).stamina,2);await load(s=>{s.stamina=0;});assert.equal((await state()).stamina,0);assert.equal((await state()).slot,0);assert.equal((await menu()).view,null);
  });
  await check('区域移动与仓库不推进时间，原布局编辑与单HTML导出继续可用',async()=>{
   await load();await enter('home');const before=await state();await walk('tv');assert.deepEqual(await state(),before);await esc();assert.equal((await world()).area,null);
   await p.keyboard.press('F2');assert.equal(await p.evaluate(()=>beaconDemo.getEditorState().open),true);const download=p.waitForEvent('download');await click('#ed-export-html');const d=await download,target=path.join(root,'tests','exported-gameplay.html');await d.saveAs(target);
   const child=await context.newPage();child.on('pageerror',e=>errors.push(e.message));await child.goto(pathToFileURL(target).href);await child.waitForFunction(()=>window.beaconGame&&window.beaconWorld);assert.equal(await child.evaluate(()=>beaconWorld.getAreas().length),4);await child.close();await p.keyboard.press('F2');assert.deepEqual(await state(),before);
  });
  await check('主岛编辑模型位置后，子空间再次进入会沿用新摆放，经营时间不变',async()=>{
   await load();const before=await state();await p.keyboard.press('F2');await p.locator('#ed-object').selectOption('maintenance-shed');const original=Number(await p.locator('#ed-x').inputValue());
   await p.locator('#ed-x').fill(String(original+1));await p.keyboard.press('F2');await enter('lighthouse');assert.ok(Math.abs(await p.evaluate(()=>beaconWorld.getAreas().find(a=>a.id==='lighthouse').targets.find(t=>t.id==='generator').x)-(original+1))<.01);
   await p.keyboard.press('F2');await p.locator('#ed-object').selectOption('maintenance-shed');await p.locator('#ed-x').fill(String(original));await p.keyboard.press('F2');assert.deepEqual(await state(),before);
  });
  await check('已购齐设施的零余额样例按新费用补购、升级并完成荣誉目标',async()=>{
   await load();await enter('lighthouse');await use('tower');await confirm('[data-action="tower-room"][data-room="wall"]');await confirm('[data-action="maintain"]');await esc();await esc();while((await menu()).view)await esc();for(let i=0;i<2;i++){await confirm('[data-action="wait"]');await esc();}await enter('dock');await use('merchant');
   await adjustBuy('wood',2);await confirm('[data-action="trade"]');await esc();await esc();
   let steps=0;
   while(!(await state()).goalComplete&&steps++<100){
    while((await menu()).view)await esc();const s=await state();
    const merchant=Sim.merchantFor(s),order={},extra=s.facilities.generator.level===1?1:0;let budget=s.money;
    if(merchant)for(const [material,target]of [['pigment1',5],['glass1',5],['wire1',5],['metal1',5],['plastic1',5]]){const n=Math.min(Math.max(0,target-s.inventory[material]),merchant.stock[material],Math.floor(budget/merchant.prices[material]));if(n){order[material]=n;budget-=n*merchant.prices[material];}}
    if(Object.keys(order).length){await enter('dock');await use('merchant');for(const [id,n]of Object.entries(order))await adjustBuy(id,n);await confirm('[data-action="trade"]');await esc();await esc();continue;}
    if(s.health===3||s.slot===4){await enter('home');await use('bed');await confirm('[data-action="overnight"]');continue;}
    if(s.slot<5&&s.stamina<=1&&s.health!==0){await enter('home');if(!s.foodUsed&&(!s.waterUsed||s.inventory.food1)){await use('kitchen');const item=!s.waterUsed?'water':'food1';await click('.inventory-cell[data-item="'+item+'"]');await confirm(item==='water'?'[data-action="water"]':'[data-action="eat"][data-food="food1"]');}else{await use('bed');await confirm('[data-action="nap"]');}continue;}
    const ids=['wall',...(s.day>=4?['lens','control','generator']:[])],id=ids.find(id=>s.facilities[id].condition<80&&Sim.maintenanceOptions(s,id).some(o=>s.inventory[o.material]>=o.quantity));
    if(s.day>=2&&s.facilities.generator.level===1&&Object.entries(Sim.upgradeCost('generator',1)).every(([id,n])=>(id==='money'?s.money:s.inventory[id])>=n)){await enter('lighthouse');await use('generator');await confirm('[data-action="upgrade"]');await esc();await esc();}
    else if(s.slot<5&&id){await enter('lighthouse');await use(id==='generator'?'generator':'tower');if(id!=='generator')await confirm('[data-action="tower-room"][data-room="'+id+'"]');const option=Sim.maintenanceOptions(s,id).find(o=>s.inventory[o.material]>=o.quantity);await confirm('[data-action="maintain"][data-material="'+option.material+'"]');await esc();await esc();}
    else if(s.slot>=5){if(s.schedule.some(v=>v.slot>=s.slot)){await enter('lighthouse');await use('tower');await confirm('[data-action="tower-room"][data-room="control"]');await confirm('[data-action="watch"]');}else{await enter('home');await use('bed');await confirm('[data-action="overnight"]');}await esc();await esc();}
    else{await confirm('[data-action="wait"]');await esc();}
   }
   const s=await state();assert.ok(s.day>=4&&s.day<=14,JSON.stringify({day:s.day,honor:s.honor,money:s.money,steps}));assert.equal(s.facilities.generator.level,2);assert.ok(s.honor>=30);assert.equal(s.goalComplete,true);
  });
  await check('当前场景与四页背包在窄屏可查看，退出与设置入口可见',async()=>{
   await load();await enter('home');await p.screenshot({path:path.join(root,'home-scene-preview.png')});await click('[data-action="inventory"]');
   await p.setViewportSize({width:390,height:844});assert.equal(await p.locator('#warehouse-panel').evaluate(e=>e.scrollWidth<=e.clientWidth+1),true);assert.equal(await p.locator('.inventory-grid').evaluate(e=>getComputedStyle(e).gridTemplateColumns.split(' ').length),4);await esc();assert.equal(await p.locator('#return-island').isVisible(),true);await p.setViewportSize({width:1440,height:1000});
   for(const id of ['lighthouse','beach','dock']){await enter(id);await p.screenshot({path:path.join(root,id+'-scene-preview.png')});}
   await esc();await p.screenshot({path:path.join(root,'gameplay-preview.png')});await click('[data-action="inventory"]');await p.screenshot({path:path.join(root,'inventory-preview.png')});await esc();
  });
  await check('桌面与窄屏弹窗均保留四项状态，仓库四列，买卖和确认按钮可操作',async()=>{
   for(const width of [1440,1024,390]){
    await p.setViewportSize({width,height:width===390?844:1000});await load(s=>{s.slot=6;s.foodEffect={active:true,elapsed:0};});await click('[data-action="inventory"]');await auditHud();
    const bounds=await p.evaluate(()=>{const h=document.querySelector('.game-hud').getBoundingClientRect(),w=document.getElementById('warehouse-panel').getBoundingClientRect();return{h:{l:h.left,r:h.right,t:h.top,b:h.bottom},w:{l:w.left,r:w.right,t:w.top,b:w.bottom},width:innerWidth,height:innerHeight,cols:getComputedStyle(document.querySelector('.inventory-grid')).gridTemplateColumns.split(' ').length};});
    assert.equal(bounds.cols,4);assert.ok(bounds.w.l>=0&&bounds.w.r<=bounds.width&&bounds.w.b<=bounds.height);assert.ok(bounds.w.l>=bounds.h.r||bounds.w.t>=bounds.h.b,'仓库不能遮挡常驻状态');await p.screenshot({path:path.join(root,'tests','warehouse-'+width+'.png')});await esc();
    await load(s=>{s.slot=2;s.honorLevel=6;s.money=100;});await enter('dock');await use('merchant');await adjustBuy('fuel',1);await p.locator('[data-action="trade"]').scrollIntoViewIfNeeded();const checkout=await p.locator('[data-action="trade"]').boundingBox();assert.ok(checkout.y>=0&&checkout.y+checkout.height<=((width===390)?844:1000));
    await addSell('wood',1);await auditHud();assert.equal(await p.locator('[data-quantity="wood"]').textContent(),'1');await p.screenshot({path:path.join(root,'tests','trade-'+width+'.png')});await esc();
   }
   await p.setViewportSize({width:1440,height:1000});
  });
  await check('通用材料与垃圾可分页查看，供能材料独立归入发电页，名称、图标和四档底色完整',async()=>{
   await load(s=>{for(const id of Object.keys(Sim.RESOURCES))s.inventory[id]=1;});await click('[data-action="inventory"]');await confirm('[data-action="inventory-tab"][data-tab="materials"]');
   const expected={green:'rgb(211, 232, 198)',blue:'rgb(205, 226, 243)',purple:'rgb(226, 212, 239)',orange:'rgb(243, 217, 179)'},seen=[];
   for(let page=0;page<2;page++){
    await p.mouse.move(0,0);const cells=await p.locator('button.inventory-cell').evaluateAll(cells=>cells.map(e=>({id:e.dataset.item,name:e.querySelector('.slot-name').textContent,rarity:e.dataset.rarity,color:getComputedStyle(e).backgroundColor,icon:e.querySelector('svg').dataset.resourceIcon})));
    assert.equal(cells.length,page?21:40);for(const c of cells){assert.equal(c.name,Sim.ITEMS[c.id]);assert.equal(c.icon,c.id);assert.equal(c.rarity,Sim.RESOURCES[c.id].rarity);assert.equal(c.color,expected[c.rarity]);seen.push(c.id);}
    if(!page){await p.screenshot({path:path.join(root,'tests','materials-page1.png')});await click('[data-action="inventory-page"][data-delta="1"]');}
   }
   assert.equal(new Set(seen).size,61);await confirm('[data-action="inventory-tab"][data-tab="power"]');const fuels=await p.locator('button.inventory-cell').evaluateAll(cells=>cells.map(e=>e.dataset.item));assert.deepEqual(fuels,Object.keys(Sim.FUELS));await confirm('[data-action="inventory-tab"][data-tab="materials"]');await click('[data-action="inventory-page"][data-delta="1"]');await p.screenshot({path:path.join(root,'tests','materials-page2.png')});await esc();
  });
  await check('四设施维护与升级菜单开放，可按配方逐级升至4级，升级不恢复状态',async()=>{
   for(const id of ['lens','control','wall','generator']){
    await load(s=>{s.money=10000;s.health=0;s.facilities[id].condition=60;for(const key of Object.keys(Sim.MATERIALS))s.inventory[key]=10;});await enter('lighthouse');await use(id==='generator'?'generator':'tower');if(id!=='generator')await confirm('[data-action="tower-room"][data-room="'+id+'"]');
    for(let level=1;level<=3;level++){const cost=Sim.upgradeCost(id,level);for(const key of Object.keys(cost))assert.match(await p.locator('#game-modal-body').textContent(),new RegExp(key==='money'?'金钱':Sim.ITEMS[key]));await confirm('[data-action="upgrade"]');assert.equal((await state()).facilities[id].level,level+1);assert.equal((await state()).facilities[id].condition,60);await esc();}
    assert.equal(await p.locator('[data-action="upgrade"]').isDisabled(),true);assert.equal(await p.locator('[data-action="maintain"]').count(),3);
   }
   await p.screenshot({path:path.join(root,'tests','facility-level4.png')});await esc();
  });
  await check('维护可选择低级和当前级材料，墙体石块修补后切换颜料',async()=>{
   await load(s=>{s.facilities.generator={level:2,condition:10};s.inventory.metal2=4;});await enter('lighthouse');await use('generator');assert.equal(await p.locator('[data-action="maintain"]').count(),2);await confirm('[data-action="maintain"][data-material="metal2"]');assert.equal((await state()).facilities.generator.condition,30);assert.equal((await state()).inventory.metal2,1);await esc();await p.screenshot({path:path.join(root,'tests','maintenance-tiers.png')});await esc();
   await load(s=>{s.facilities.wall.condition=25;});await enter('lighthouse');await use('tower');await confirm('[data-action="tower-room"][data-room="wall"]');assert.equal(await p.locator('[data-action="maintain"]').getAttribute('data-material'),'stone1');await confirm('[data-action="maintain"]');assert.equal((await state()).facilities.wall.condition,40);assert.equal((await state()).inventory.stone1,0);await esc();assert.equal(await p.locator('[data-action="maintain"]').getAttribute('data-material'),'pigment1');await esc();
  });
  await check('维护按5／3／2份恢复15／20／30点，缺一份禁用，桌面窄屏扣料与回执正确',async()=>{
   for(const width of [1440,390])for(const [tier,quantity,recovery]of [[1,5,15],[2,3,20],[3,2,30]]){
    await p.setViewportSize({width,height:width===390?844:1000});const material='metal'+tier,selector='[data-action="maintain"][data-material="'+material+'"]';
    await load(s=>{s.facilities.generator={level:3,condition:70};s.inventory[material]=quantity-1;});await enter('lighthouse');await use('generator');const blocked=await state();assert.equal(await p.locator(selector).isDisabled(),true);assert.match(await p.locator(selector).textContent(),new RegExp('使用'+quantity+'份'));assert.deepEqual(await state(),blocked);
    await load(s=>{s.facilities.generator={level:3,condition:70};s.inventory[material]=quantity;});await enter('lighthouse');await use('generator');assert.equal(await p.locator(selector).isDisabled(),false);const before=await state();await confirm(selector);const after=await state();assert.equal(after.inventory[material],0);assert.equal(after.facilities.generator.condition,70+recovery);assert.equal(after.slot,before.slot);assert.equal(after.stamina,before.stamina-1);assert.match(await p.locator('#game-modal-body').textContent(),new RegExp(quantity+'份，恢复'+recovery+'点状态'));await esc();
    assert.equal(await p.locator('#game-modal-body').evaluate(e=>e.scrollWidth<=e.clientWidth+1),true);if(tier===3)await p.screenshot({path:path.join(root,'tests','maintenance-532-'+width+'.png')});await esc();
   }
   await p.setViewportSize({width:1440,height:1000});
  });
  await check('发电站预约煤炭不日中扣料，刷新保留；次日开始前仅投入一次',async()=>{
   await load();await enter('lighthouse');await use('generator');const before=await state();await confirm('[data-action="refuel"][data-material="coal"]');assert.equal((await menu()).view,'generator');assert.equal((await state()).fuelChoice,'coal');assert.equal((await state()).powerDays,before.powerDays);assert.equal((await state()).inventory.coal,before.inventory.coal);assert.equal((await state()).slot,before.slot);assert.equal((await state()).stamina,before.stamina);await p.screenshot({path:path.join(root,'tests','generator-fuels.png')});
   const after=await state();await p.reload();await p.waitForFunction(()=>window.beaconGame);assert.deepEqual(await state(),after);for(let i=0;i<4;i++){await confirm('[data-action="wait"]');await esc();}await enter('home');await use('bed');await confirm('[data-action="overnight"]');const dawn=await state();assert.equal(dawn.day,2);assert.equal(dawn.powerDays,2);assert.equal(dawn.inventory.coal,before.inventory.coal-1);assert.equal(dawn.inventory.wood,before.inventory.wood);assert.equal(dawn.fuelChoice,null);
  });
  await check('垃圾显示固定随机卖价，只能出售，不出现在购买清单中',async()=>{
   await load(s=>{s.slot=2;s.inventory['junk-rope']=2;s.inventory['junk-captainwatch']=1;});await enter('dock');await use('merchant');assert.equal(await p.locator('[data-shop-item^="junk-"]').count(),0);await addSell('junk-rope',1);const before=await state(),price=before.junkPrices['junk-rope'];assert.match(await p.locator('.warehouse-detail').textContent(),/仅可出售/);await confirm('[data-action="trade"]');assert.equal((await state()).inventory['junk-rope'],1);assert.equal((await state()).money,before.money+price);await esc();await confirm('[data-action="trade-tab"][data-tab="buy"]');assert.equal(await p.locator('[data-shop-item^="junk-"]').count(),0);await esc();
  });
  await check('真实v3存档迁移保留旧键原件，旧材料转入新目录，布局独立保留',async()=>{
   const old=establishedGame().getState();old.version=3;old.inventory={fuel:7,wood:5,parts:9,paint:6,junk:4,...Object.fromEntries(Object.keys(Sim.FOODS).map(id=>[id,2]))};for(const id of Object.keys(old.market))old.market[id]={...old.inventory};delete old.powerDays;delete old.junkPrices;old.fuelPaid=true;old.money=456;old.waterUsed=true;
   const layout=await p.evaluate(()=>beaconDemo.getLayout());await p.evaluate(s=>{localStorage.removeItem('beaconman-game-v8');localStorage.removeItem('beaconman-game-v4');localStorage.setItem('beaconman-game-v3',JSON.stringify(s));},old);await p.reload();await p.waitForFunction(()=>window.beaconGame);const s=await state();assert.equal(s.version,8);assert.equal(s.money,456);assert.equal(s.inventory.metal1,9);assert.equal(s.inventory.pigment1,6);assert.equal(s.inventory['junk-rope'],4);assert.equal(s.inventory.fuel,7);assert.equal(s.powerDays,1);assert.equal(s.waterUsed,true);assert.deepEqual(await p.evaluate(()=>JSON.parse(localStorage.getItem('beaconman-game-v3'))),old);assert.deepEqual(await p.evaluate(()=>beaconDemo.getLayout()),layout);
  });
  await check('窄屏四级维护与供能按钮可滚动操作，材料分页无横向溢出',async()=>{
   await p.setViewportSize({width:390,height:844});await load(s=>{s.facilities.generator={level:4,condition:20};s.inventory.metal3=2;});await enter('lighthouse');await use('generator');await p.locator('[data-action="maintain"][data-material="metal3"]').scrollIntoViewIfNeeded();assert.equal(await p.locator('#game-modal-body').evaluate(e=>e.scrollWidth<=e.clientWidth+1),true);await p.screenshot({path:path.join(root,'tests','maintenance-390.png')});await confirm('[data-action="maintain"][data-material="metal3"]');assert.equal((await state()).facilities.generator.condition,50);await esc();await esc();
   await click('[data-action="inventory"]');await confirm('[data-action="inventory-tab"][data-tab="materials"]');assert.equal(await p.locator('#warehouse-panel').evaluate(e=>e.scrollWidth<=e.clientWidth+1),true);await p.screenshot({path:path.join(root,'tests','materials-390.png')});await esc();await p.setViewportSize({width:1440,height:1000});
  });
  await check('前期从纯日间船期递进，时间表图标和下一航次船名以底色显示稀有度',async()=>{
   for(const [day,maxSlot]of [[1,3],[5,4],[7,5]]){await load(s=>{s.day=day;s.weather='clear';s.schedule=Sim.scheduleFor(day,false,'clear',s.worldSeed);});assert.ok((await state()).schedule.every(v=>v.slot<=maxSlot));await enter('home');await use('tv');assert.equal(await p.locator('.forecast-day').first().locator('.forecast-ship').count(),(await state()).schedule.length);assert.equal(await p.locator('.forecast-card').count(),16);await esc();}
   await load();await enter('home');await use('tv');await p.screenshot({path:path.join(root,'tests','ship-progression-forecast.png')});await esc();
  });
  await check('实际结算显示130分和1.3倍，错灯65分、停电75分均无收入，窄屏无溢出',async()=>{
   for(const [color,power,score,money]of [['white',true,130,26],['red',true,65,0],['white',false,75,0]]){
    await load(s=>{s.day=7;s.slot=5;s.color=color;s.powerReady=power;s.schedule=[{id:'audit-night',slot:5,rarity:'green',name:'沿岸渔船',base:20,color:'white'}];for(const f of Object.values(s.facilities))f.condition=100;});await confirm('[data-action="wait"]');const v=(await state()).history[0];assert.equal(v.score,score);assert.equal(v.money,money);assert.equal(await p.locator('.settlement-score-value').textContent(),String(score));assert.equal(await p.locator('.settlement-ship[data-rarity="green"] header h3').textContent(),'沿岸渔船');assert.equal(await p.locator('.settlement-score-track').getAttribute('aria-valuemax'),'130');assert.equal(await p.locator('.settlement-ship-money .amount-number').textContent(),String(money));assert.equal(v.terms.length,5);
    if(score===130){await p.screenshot({path:path.join(root,'tests','voyage-scoring.png')});await p.setViewportSize({width:390,height:844});assert.equal(await p.locator('#game-modal-body').evaluate(e=>e.scrollWidth<=e.clientWidth+1),true);await p.screenshot({path:path.join(root,'tests','voyage-scoring-390.png')});await p.setViewportSize({width:1440,height:1000});}await esc();
   }
  });
  await check('控制室手动换色先于同格行船，故障时按钮禁用但保持原灯光',async()=>{
   await load(s=>{s.slot=4;s.schedule=[{id:'audit-color',slot:4,rarity:'blue',name:'商贸货轮',base:35,color:'red'}];});await enter('lighthouse');await use('tower');await confirm('[data-action="tower-room"][data-room="control"]');await confirm('[data-action="color"][data-color="red"]');assert.equal((await state()).color,'red');assert.equal((await state()).history.length,0);assert.equal((await state()).stamina,3);await esc();await esc();await esc();await confirm('[data-action="wait"]');assert.equal((await state()).history[0].lightState,'correct');await esc();
   await load(s=>{s.facilities.control.condition=19;});await enter('lighthouse');await use('tower');await confirm('[data-action="tower-room"][data-room="control"]');assert.equal(await p.locator('[data-action="color"]:disabled').count(),3);assert.equal(Sim.hasPower(await state()),true);await p.screenshot({path:path.join(root,'tests','control-color-fault.png')});await esc();await esc();
  });
  await check('发电站日中修好保持未亮；末格先按旧状态结船，再按当天天气扣损耗',async()=>{
   await load(s=>{s.powerReady=false;s.facilities.generator.condition=19;});await enter('lighthouse');await use('generator');await confirm('[data-action="maintain"]');assert.equal((await state()).facilities.generator.condition,34);assert.equal(Sim.hasPower(await state()),false);await esc();assert.match(await p.locator('#game-modal-body').textContent(),/今天射灯未亮/);await esc();
   await load(s=>{s.day=9;s.slot=7;s.weather='typhoon';s.schedule=[{id:'audit-final',slot:7,rarity:'orange',name:'科考船',base:80,color:'white'}];for(const f of Object.values(s.facilities))f.condition=100;});await click('[data-action="wait"]');assert.equal((await menu()).view,'report');const after=await state(),final=after.history.find(v=>v.id==='audit-final');assert.equal(final.score,130);assert.equal(final.money,104);assert.deepEqual(['lens','control','wall','generator'].map(id=>after.facilities[id].condition),[80,90,85,95]);assert.ok(after.journal.some(row=>row.type==='decay'&&row.text.includes('第9天日末按台风损耗')));await p.screenshot({path:path.join(root,'tests','daily-weather-decay.png')});await esc();
  });
  await check('真实v4存档迁移到v8，保留旧键、余能和财产，载入不日中自动投料',async()=>{
   const old=establishedGame().getState();old.version=4;old.weather='fog';old.powerDays=0;old.money=345;old.waterUsed=true;delete old.worldSeed;delete old.powerReady;delete old.fuelChoice;old.schedule=[{id:'old-boat',slot:5,name:'夜航渔船',base:30,color:'white'}];await p.evaluate(s=>{localStorage.removeItem('beaconman-game-v8');localStorage.setItem('beaconman-game-v4',JSON.stringify(s));},old);await p.reload();await p.waitForFunction(()=>window.beaconGame);const out=await state();assert.equal(out.version,8);assert.equal(out.money,345);assert.equal(out.weather,'smog');assert.equal(out.powerDays,0);assert.equal(out.powerReady,false);assert.equal(out.inventory.wood,old.inventory.wood);assert.equal(out.schedule[0].rarity,'blue');assert.equal(out.waterUsed,true);assert.deepEqual(await p.evaluate(()=>JSON.parse(localStorage.getItem('beaconman-game-v4'))),old);await p.reload();await p.waitForFunction(()=>window.beaconGame);assert.deepEqual(await state(),out);
  });
  assert.deepEqual(errors,[]);assert.deepEqual(network,[]);checks.push('无脚本错误与外部网络请求');
  fs.writeFileSync(path.join(root,'tests','browser-audit.json'),JSON.stringify({date:new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(new Date()),version:8,checks,errors,network},null,2));console.log('完成 '+checks.length+' 项子场景交互审计。');
 }finally{await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
