const assert=require('node:assert/strict'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('../tools/runtime-deps.cjs').runtimeDependency('playwright');
(async()=>{const browser=await chromium.launch({headless:true,channel:'chrome'});try{
 const page=await browser.newPage({viewport:{width:1280,height:1000}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));await page.goto(pathToFileURL(path.resolve(__dirname,'../turnbased-shoot-demo-pack.html')).href+'?rules=realtime');
 await page.waitForFunction(()=>rtRunState()&&MONSTER_DB.step_fixed);await page.clock.install({time:new Date(0)});await page.clock.pauseAt(new Date(60000));await page.click('#btn-start-game');
 const report=await page.evaluate(()=>{
  const check=(v,m)=>{if(!v)throw Error(m);};
  function scene(ids,cells){
   enterFloor(4);currentRoomGrid=parseGrid(BUILTIN_TEMPLATES().open.tiles);rtRunRoom().grid=currentRoomGrid;initTileData();
   Object.assign(player,{col:6,row:5});const p=gridToPixel(6,5);player.px=p.x;player.py=p.y;RT.world=0;
   const s=rtRunState();s.waves=[ids];s.nextWave=1;s.gapUntil=null;
   s.pending=ids.map((id,index)=>({id,cell:{...cells[index]},start:index*.2,due:.6+index*.2}));return s;
  }
  const s=scene(['step_fixed','step_fixed'],[{col:0,row:3},{col:6,row:0}]);
  RT.world=.3;const arc=ctx.arc,hints=[];try{ctx.arc=function(...args){hints.push(args);return arc.apply(this,args);};render();}finally{ctx.arc=arc;}
  check(hints.filter(p=>p[2]===7).length===2,'同屏显示两个生成提示');
  RT.world=.6;rtRunTick();check(monsters.length===1,'第一只按时生成');
  // 玩家只是靠近到四格以内，没有站上第二个生成格。
  Object.assign(player,{col:6,row:4});RT.world=.8;rtRunTick();
  check(monsters.length===2&&s.pending.length===0,'玩家靠近预告点时，两只仍应按两个预告完整生成');
  check(monsters.some(m=>m.col===6&&m.row===0),'第二只严格使用原预告位置');
  let waves=0;
  for(const count of [2,3])for(const kinds of [['step_fixed','step_fighter','step_mobile'],['step_mobile','step_fixed','step_fighter']]){
   const cells=[{col:0,row:1},{col:6,row:0},{col:12,row:1}],state=scene(kinds.slice(0,count),cells);
   Object.assign(player,{col:6,row:3});RT.world=1.001;rtRunTick();
   check(monsters.length===count&&state.pending.length===0,'交错生成不能少怪 '+count);
   check(monsters.every(m=>cells.slice(0,count).some(c=>c.col===m.col&&c.row===m.row)),'所有实体与预告逐一对应');waves++;
  }
  const blocked=scene(['step_fixed','step_fixed'],[{col:0,row:3},{col:6,row:0}]);
  RT.world=.6;rtRunTick();Object.assign(player,{col:6,row:0});RT.world=.8;rtRunTick();
  check(monsters.length===1&&blocked.pending.length===1,'玩家真正占住预告格时保留未生成条目');
  const retry=blocked.pending[0];check(retry.cell&&Math.abs(retry.due-1.4)<1e-8,'换点后重新完整预告0.6秒');
  RT.world=retry.due;rtRunTick();check(monsters.length===2&&blocked.pending.length===0,'受阻重试也不能丢失第二只');
  return {visibleHints:2,spawned:2,mixedWaves:waves,blockedRetry:true};
 });assert.deepEqual(errors,[]);console.log('PASS: 多个生成提示逐一生成、靠近不取消、真正占格重试不丢怪',JSON.stringify(report));
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
