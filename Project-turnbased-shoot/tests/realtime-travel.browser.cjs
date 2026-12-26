// 通过真实方向键穿门，不能以直接 finishTransition() 代替过渡循环。
const assert=require('node:assert/strict'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('../tools/runtime-deps.cjs').runtimeDependency('playwright');
(async()=>{
 const browser=await chromium.launch({headless:true,channel:'chrome'});
 try{
  for(const gun of ['magazine','recharge','charge']){
   const page=await browser.newPage({viewport:{width:1280,height:1000}}),errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.goto(pathToFileURL(path.resolve(__dirname,'../turnbased-shoot-demo-pack.html')).href+'?rules=realtime');
   await page.waitForFunction(()=>currentFloor&&MONSTER_DB.step_fixed);
   await page.selectOption('#rt-weapon',gun);await page.evaluate(()=>startGameFromMenu());
   const start=await page.evaluate(()=>currentRoomId);
   let returnDirection;
   for(let i=0;i<4;i++){
    const travel=await page.evaluate(preferred=>{
     // 清房只为隔离门禁条件；穿门和过渡仍使用正式输入与真实帧循环。
     monsters.length=0;updateRoomCombatState();updateDoorsLocked();
     const room=currentFloor.rooms.find(r=>r.id===currentRoomId);
     const direction=preferred||Object.keys(room.doors).find(d=>room.doors[d]?.open&&!currentFloor.rooms.find(r=>r.id===room.doors[d].targetRoomId)?.locked);
     const door=room.doors[direction],cell=DOOR_POS[direction],q=gridToPixel(cell.col,cell.row);
     Object.assign(player,{...cell,px:q.x,py:q.y,targetPx:null,targetPy:null});
     RT.motion=null;RT.moveReady=RT.clock;RT.freeze=0;RT.ammo=3;RT.recharge=.4;RT.charge=.7;
     return {direction,from:currentRoomId,to:door.targetRoomId};
    },i%2?returnDirection:null);
    returnDirection={left:'right',right:'left',up:'down',down:'up'}[travel.direction];
    await page.keyboard.press({left:'a',right:'d',up:'w',down:'s'}[travel.direction]);
    await page.waitForFunction(target=>!transition&&currentRoomId===target,travel.to,{timeout:2500});
    assert.notEqual(travel.from,travel.to);
    const arrived=await page.evaluate(()=>({room:RT.room,current:currentRoomId,charge:RT.charge,ammo:RT.ammo,world:RT.world}));
    assert.equal(arrived.room,arrived.current,'新房间调度完成初始化');
    assert.equal(arrived.charge,.7,'换房保留蓄力');
    assert.equal(arrived.ammo,3,'过渡不改变弹药');
    await page.waitForFunction(world=>RT.world>world+.1,arrived.world,{timeout:1500});
    await page.waitForTimeout(500);
    const shot=await page.evaluate(()=>{const before=totalShots;if(RT.gun==='charge')RT.charge=1;return {before};});
    if(gun==='charge'){await page.keyboard.down('ArrowUp');await page.keyboard.up('ArrowUp');}
    else await page.keyboard.press('ArrowUp');
    assert.equal(await page.evaluate(()=>totalShots),shot.before+1,'换房后仍能射击');
    if(i%2)assert.equal(await page.evaluate(()=>currentRoomId),start,'可以沿原门返回起点');
   }
   const fast=await page.evaluate(()=>{
    monsters.length=0;updateRoomCombatState();updateDoorsLocked();
    const room=currentFloor.rooms.find(r=>r.id===currentRoomId);
    const target=Object.values(room.doors).find(d=>d&&visitedRooms.has(d.targetRoomId)&&stepClearedRooms.has(currentFloor.rooms.find(r=>r.id===d.targetRoomId)))?.targetRoomId;
    if(!target||!stepFastTravel(target))throw Error('未能开始快速旅行');return target;
   });
   await page.waitForFunction(target=>!transition&&currentRoomId===target,fast,{timeout:1500});
   // 设置等用户暂停仍冻结世界，不能为了修换房而一并放开。
   await page.evaluate(()=>stepSettings.showModal());const paused=await page.evaluate(()=>RT.world);
   await page.waitForTimeout(100);assert.equal(await page.evaluate(()=>RT.world),paused);
   assert.deepEqual(errors,[]);await page.close();
   console.log('PASS: '+gun+' 四次真实穿门、往返、状态保留、恢复计时/射击及设置暂停');
  }
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
