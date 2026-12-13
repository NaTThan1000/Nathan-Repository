// 海滩掉落、荣誉解锁、昼夜时间环及零金钱开局的离线浏览器检查。
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const {chromium}=require(process.env.BEACON_PLAYWRIGHT_MODULE||'playwright');
const {establishedGame}=require('../tests/fixtures.cjs');
const Sim=require('../src/simulation.js'),root=path.resolve(__dirname,'..');
async function main(){
 const browser=await chromium.launch({channel:'chrome',headless:true}),checks=[],errors=[],network=[];
 try{
  const page=await browser.newPage();await page.route(/^https?:/,route=>route.abort());
  page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>{if(/^https?:/.test(request.url()))network.push(request.url());});
  await page.goto(pathToFileURL(path.join(root,'demo.html')).href);await page.waitForFunction(()=>window.beaconGameUI&&window.beaconWorld);
  const state=()=>page.evaluate(()=>beaconGame.getState());
  const click=selector=>page.locator(selector).click();
  async function load(value){await page.evaluate(value=>localStorage.setItem('beaconman-game-v8',JSON.stringify(value)),value);await page.reload();await page.waitForFunction(()=>window.beaconGameUI&&window.beaconWorld);}
  async function interact(area,id){await page.evaluate(({area,id})=>{window.dispatchEvent(new CustomEvent('beacon:enter-zone',{detail:{id:area}}));window.dispatchEvent(new CustomEvent('beacon:interact',{detail:{area,id}}));},{area,id});}
  assert.equal((await state()).money,0);assert.equal(await page.locator('[data-resource="money"] .coin-amount').textContent(),'0');checks.push('首次打开零金钱开局，余额仍使用统一金币图标');
  for(const width of [1440,390]){
   await page.setViewportSize({width,height:width===390?844:1000});
   for(const slot of [0,3,4,6,7]){
    const value=establishedGame().getState();value.slot=slot;await load(value);
    const segments=await page.locator('.time-segment').evaluateAll(nodes=>nodes.map(node=>({period:node.dataset.period,status:node.dataset.status,current:node.classList.contains('current'),fill:getComputedStyle(node).fill})));
    assert.equal(segments.length,8);for(let i=0;i<8;i++){assert.equal(segments[i].period,i<4?'day':'night');assert.equal(segments[i].status,i<slot?'consumed':'available');assert.equal(segments[i].current,i===slot);}
    assert.notEqual(segments[3].fill,segments[4].fill);
    if(slot===0||slot===6)await page.screenshot({path:path.join(root,'tests','beach-time-'+width+'-'+slot+'.png')});
   }
   checks.push(width+'宽度：白天浅蓝、夜间较深蓝，当前格与已消耗格标记正确');
   for(let level=1;level<=6;level++){
    const value=establishedGame({seed:12345}).getState();value.slot=2;value.money=500;value.honorLevel=level;await load(value);const before=await state();await interact('dock','merchant');
    assert.equal(await page.locator('.honor-level').textContent(),'等级'+level);
    const visible=await page.locator('[data-shop-item]').evaluateAll(nodes=>nodes.map(node=>node.dataset.shopItem));
    const expected=Object.entries(Sim.merchantFor(value).stock).filter(([,count])=>count>0).map(([id])=>id);
    assert.deepEqual(visible.sort(),expected.sort());assert.equal(await page.locator('#game-modal-body').evaluate(node=>node.scrollWidth<=node.clientWidth+1),true);assert.deepEqual(await state(),before);
    if(level===1||level===6)await page.screenshot({path:path.join(root,'tests','beach-shop-'+width+'-level'+level+'.png')});
   }
   checks.push(width+'宽度：六个荣誉等级的商店供货逐项匹配，查看不改变进度');
   for(const [id,type]of [['fishing','fishing'],['salvage-safe','safe'],['salvage-deep','deep']])for(const level of [1,6]){
    const value=establishedGame({seed:12345}).getState();value.honorLevel=level;await load(value);const expected=establishedGame({state:value});const result=expected.act(type==='fishing'?'fish':'salvage',{difficulty:type});await interact('beach',id);
    assert.match(await page.locator('#game-modal-body').textContent(),/荣誉不影响掉落种类与概率/);await click('[data-action="'+(type==='fishing'?'fish':'salvage')+'"]');
    assert.deepEqual(await state(),expected.getState());const loot=await page.locator('.game-loot .item-tile').evaluateAll(nodes=>nodes.map(node=>({id:node.dataset.item,rarity:node.dataset.rarity})));
    assert.equal(loot.length,Object.keys(result.loot).length);for(const item of loot){assert.ok(Sim.lootPool(value,type).some(g=>g.items.includes(item.id)));assert.equal(item.rarity,(Sim.FOODS[item.id]||Sim.RESOURCES[item.id]).rarity);}
    assert.equal(await page.locator('.game-loot .item-kind').count(),0);if(type==='deep'&&level===6)await page.screenshot({path:path.join(root,'tests','beach-loot-'+width+'.png')});
   }
   checks.push(width+'宽度：三类海滩工作在荣誉1和6级的实际结算、方格稀有度和存档均匹配规则');
  }
  const legacy=establishedGame().getState();delete legacy.honorLevel;legacy.money=456;legacy.honor=12;legacy.unlocks.advancedShips=true;await load(legacy);assert.equal((await state()).money,456);assert.equal(await page.locator('.honor-level').textContent(),'等级2');checks.push('旧存档保留金钱，旧解锁标记不造成跳级');
  const opening=establishedGame().getState();await load(opening);await click('.right-top [data-action="help"]');await click('[data-action="restart"]');await click('[data-action="restart-confirm"]');assert.equal((await state()).money,0);assert.equal((await state()).day,1);checks.push('新一轮重置为第1天、0金钱');
  assert.deepEqual(errors,[]);assert.deepEqual(network,[]);const result={date:new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(new Date()),checks,scriptErrors:errors,externalRequests:network};fs.writeFileSync(path.join(root,'tests','beach-audit.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result,null,2));
 }finally{await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
