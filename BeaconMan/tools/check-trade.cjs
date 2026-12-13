// 联合商队的分类、买入与卖出订单草稿与免费交易专项检查。
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const {chromium}=require(process.env.BEACON_PLAYWRIGHT_MODULE||'playwright');
const {establishedGame}=require('../tests/fixtures.cjs');
const Sim=require('../src/simulation.js');
const root=path.resolve(__dirname,'..');

async function main(){
 const browser=await chromium.launch({channel:'chrome',headless:true});
 const checks=[],errors=[],network=[];
 try{
  const page=await browser.newPage();
  await page.route(/^https?:/,route=>route.abort());
  page.on('pageerror',error=>errors.push(error.message));
  page.on('request',request=>{if(/^https?:/.test(request.url()))network.push(request.url());});
  await page.goto(pathToFileURL(path.join(root,'demo.html')).href);
  await page.waitForFunction(()=>window.beaconGameUI&&window.beaconWorld);
  const state=()=>page.evaluate(()=>beaconGame.getState());
  const tab=id=>page.locator('[data-action="trade-tab"][data-tab="'+id+'"]').click();
  const select=id=>page.locator('[data-action="inventory-tab"][data-tab="'+id+'"]').click();
  async function load(value){
   await page.evaluate(value=>localStorage.setItem('beaconman-game-v8',JSON.stringify(value)),value);
   await page.reload();await page.waitForFunction(()=>window.beaconGameUI&&window.beaconWorld);
  }
  async function dock(){await page.evaluate(()=>window.dispatchEvent(new CustomEvent('beacon:enter-zone',{detail:{id:'dock'}})));}
  async function openTrade(){
   await dock();await page.evaluate(()=>window.dispatchEvent(new CustomEvent('beacon:interact',{detail:{area:'dock',id:'merchant'}})));
   assert.equal(await page.evaluate(()=>beaconGameUI.getState().view),'trade');
  }
  async function checkout(){
   await page.locator('[data-action="trade"]').click();
   assert.equal(await page.evaluate(()=>beaconGameUI.getState().view),'report');
   assert.match(await page.locator('#game-modal-body').textContent(),/当前时段的行船尚未结算/);
   await page.keyboard.press('Escape');
  }
  for(const width of [1440,390]){
   await page.setViewportSize({width,height:width===390?844:1000});
   const value=establishedGame({seed:12345}).getState();value.slot=2;value.money=300;value.honorLevel=6;value.stamina=1;value.foodEffect={active:true,elapsed:1};value.inventory['junk-rope']=2;
   await load(value);const before=await state();await openTrade();
   assert.deepEqual(await page.locator('.trade-tabs button').allTextContents(),['买入','卖出']);
   let goods=await page.locator('[data-category="food"] [data-shop-item]').evaluateAll(nodes=>nodes.map(node=>node.dataset.shopItem));
   assert.ok(goods.length>0&&goods.every(id=>Sim.FOODS[id]));
   await page.locator('[data-action="trade-adjust"][data-item="food1"][data-delta="1"]').click();
   await page.screenshot({path:path.join(root,'tests','trade-food-'+width+'.png')});
   await tab('buy');goods=await page.locator('[data-category="materials"] [data-shop-item]').evaluateAll(nodes=>nodes.map(node=>node.dataset.shopItem));
   assert.equal(goods.length,24);assert.ok(goods.every(id=>Sim.MATERIALS[id]));
   await page.locator('[data-action="trade-adjust"][data-item="coal"][data-delta="1"]').click();
   await page.screenshot({path:path.join(root,'tests','trade-materials-'+width+'.png')});
   await tab('sell');await select('power');await page.locator('#warehouse-panel [data-action="sell-add"][data-item="wood"]').click();
   await select('materials');await page.locator('#warehouse-panel [data-action="sell-add"][data-item="junk-rope"]').click();
   assert.deepEqual(await state(),before);
   await page.screenshot({path:path.join(root,'tests','trade-acquirer-'+width+'.png')});
   assert.equal(await page.locator('#game-modal-body').evaluate(node=>node.scrollWidth<=node.clientWidth+1),true);
   await tab('buy');assert.equal(await page.locator('[data-quantity="food1"]').textContent(),'1');assert.equal(await page.locator('[data-quantity="coal"]').textContent(),'1');assert.equal(await page.locator('#game-order-total').textContent(),'支付 28');await checkout();
   await tab('sell');assert.equal(await page.locator('[data-quantity="wood"]').textContent(),'1');assert.equal(await page.locator('[data-quantity="junk-rope"]').textContent(),'1');await checkout();
   const after=await state();
   for(const key of ['day','slot','stamina','foodEffect','powerDays','powerReady','facilities','history','actionCount','seed','schedule'])assert.deepEqual(after[key],before[key],key);
   assert.equal(after.money,before.money-18-10+3+before.junkPrices['junk-rope']);
   for(const [id,delta]of [['food1',1],['coal',1],['wood',-1],['junk-rope',-1]])assert.equal(after.inventory[id],before.inventory[id]+delta);
   await page.reload();await page.waitForFunction(()=>window.beaconGameUI);assert.deepEqual(await state(),after);
   await openTrade();await tab('buy');assert.match(await page.locator('[data-shop-item="food1"]').textContent(),/库存 5/);
   await page.evaluate(()=>beaconGameUI.close());await page.locator('[data-action="wait"]').click();
   const advanced=await state(),pending=before.schedule.find(ship=>ship.slot===2);
   assert.equal(advanced.slot,3);assert.equal(advanced.history.filter(voyage=>voyage.id===pending.id).length,1);
   checks.push('宽度'+width+'：食品材料分类、买卖两份草稿、免费结算、刷新库存和随后行船结算通过');
  }
  for(let slot=0;slot<8;slot++){
   const value=establishedGame().getState();value.slot=slot;value.unlocks.specialTrade=true;
   await load(value);await dock();
   assert.equal(await page.evaluate(()=>beaconWorld.getAreas().find(area=>area.id==='dock').targets.find(target=>target.id==='merchant').enabled),[2,3,4].includes(slot));
  }
  checks.push('八时段的码头商队交互只在下午1、下午2、傍晚1出现');
  assert.deepEqual(errors,[]);assert.deepEqual(network,[]);
  fs.writeFileSync(path.join(root,'tests','trade-audit.json'),JSON.stringify({date:new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(new Date()),checks,errors,network},null,2));
  console.log('联合商队商品分类与买卖专项检查通过；脚本错误0，外部请求0。');
 }finally{await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
