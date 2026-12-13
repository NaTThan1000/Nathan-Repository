// 六折卖价、仓库售价及各处金币金额的浏览器检查。
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const {chromium}=require(process.env.BEACON_PLAYWRIGHT_MODULE||'playwright');
const {establishedGame}=require('../tests/fixtures.cjs');
const Sim=require('../src/simulation.js');
const root=path.resolve(__dirname,'..');
async function main(){
 const browser=await chromium.launch({channel:'chrome',headless:true}),checks=[],errors=[],network=[];
 try{
  const page=await browser.newPage();await page.route(/^https?:/,route=>route.abort());
  page.on('pageerror',error=>errors.push(error.message));
  page.on('request',request=>{if(/^https?:/.test(request.url()))network.push(request.url());});
  await page.goto(pathToFileURL(path.join(root,'demo.html')).href);await page.waitForFunction(()=>window.beaconGameUI);
  const state=()=>page.evaluate(()=>beaconGame.getState());
  const click=selector=>page.locator(selector).click();
  async function load(value){await page.evaluate(value=>localStorage.setItem('beaconman-game-v8',JSON.stringify(value)),value);await page.reload();await page.waitForFunction(()=>window.beaconGameUI);}
  async function openTrade(){await page.evaluate(()=>{window.dispatchEvent(new CustomEvent('beacon:enter-zone',{detail:{id:'dock'}}));window.dispatchEvent(new CustomEvent('beacon:interact',{detail:{area:'dock',id:'merchant'}}));});}
  const amounts=selector=>page.locator(selector+' .coin-amount').evaluateAll(nodes=>nodes.map(node=>node.firstChild.textContent));
  for(const width of [1440,1024,390]){
   await page.setViewportSize({width,height:width===390?844:1000});
   const value=establishedGame({seed:12345}).getState();value.slot=2;value.money=500;value.honorLevel=6;
   for(const id of Object.keys(Sim.ITEMS))value.inventory[id]=3;
   await load(value);const before=await state(),merchant=Sim.merchantFor(before);await openTrade();
   assert.deepEqual(await amounts('[data-resource="money"] b'),['500']);
   assert.deepEqual(await amounts('#game-order-total'),['0']);
   assert.equal(await page.locator('.shop-item .coin-amount').count(),28);
   await click('[data-action="trade-tab"][data-tab="sell"]');
   const seen=[];
   for(const tab of ['materials','power','food']){
    await click('[data-action="inventory-tab"][data-tab="'+tab+'"]');
    while(true){
     const cells=await page.locator('button.inventory-cell').evaluateAll(nodes=>nodes.map(node=>{
      const price=node.querySelector('.slot-price'),name=node.querySelector('.slot-name'),count=node.querySelector('.slot-count');
      return {id:node.dataset.item,price:price?.dataset.sellPrice,coin:price?.querySelector('svg')?.dataset.resourceIcon,count:count.textContent,nameHeight:name.getBoundingClientRect().height,lineHeight:parseFloat(getComputedStyle(name).lineHeight),gap:price?price.getBoundingClientRect().top-name.getBoundingClientRect().bottom:null};
     }));
     for(const cell of cells){
      if(cell.id==='water'){assert.equal(cell.price,undefined);continue;}
      assert.equal(Number(cell.price),merchant.sellPrices[cell.id],cell.id);assert.equal(cell.coin,'money');assert.equal(cell.count,'3');
      assert.ok(cell.nameHeight>=cell.lineHeight-.5,'名称不能被压缩裁切 '+JSON.stringify(cell));assert.ok(cell.gap>=0,'售价不能遮挡名称 '+JSON.stringify(cell));seen.push(cell.id);
     }
     const next=page.locator('[data-action="inventory-page"][data-delta="1"]');if(!await next.count()||await next.isDisabled())break;await next.click();
    }
   }
   assert.equal(new Set(seen).size,Object.keys(Sim.ITEMS).length);
   await click('[data-action="inventory-tab"][data-tab="materials"]');await page.locator('#game-modal').evaluate(node=>node.scrollTop=0);
   await page.screenshot({path:path.join(root,'tests','sell-prices-'+width+'.png')});
   await click('[data-action="inventory-tab"][data-tab="power"]');await click('#warehouse-panel [data-action="sell-add"][data-item="wood"]');
   assert.deepEqual(await amounts('.sell-line'),['3','3']);assert.deepEqual(await amounts('#game-order-total'),['3']);
   await click('.sell-line [data-action="sell-add"][data-item="wood"]');assert.deepEqual(await amounts('.sell-line'),['3','6']);assert.deepEqual(await amounts('#game-order-total'),['6']);
   await click('[data-action="trade-tab"][data-tab="buy"]');assert.equal(await page.locator('.slot-price').count(),0);assert.deepEqual(await state(),before);
   checks.push('宽度'+width+'：全部'+seen.length+'种物品售价、金币图标、持有数量和名称可读性正确');
  }
  await page.setViewportSize({width:1440,height:1000});
  const value=establishedGame({seed:12345}).getState();value.slot=2;value.money=100;value.facilities.wall.condition=100;
  value.schedule=[{id:'money-ship',slot:2,rarity:'blue',name:'商贸货轮',base:35,color:'white'}];
  value.journal=[
   {day:1,slot:0,type:'action',text:'整单贸易完成，支付 28 金钱'},
   {day:1,slot:0,type:'voyage',text:'测试船：100分 / 安全通过，收入20，荣誉+2'},
   {day:1,slot:0,type:'action',text:'<b>旧记录</b>获得9金钱'},
   {day:1,slot:0,type:'error',text:'金钱不足，需要13，现有7。'},
   {day:1,slot:0,type:'action',text:'第3天：维护25点，当前75%，体力2，材料1份'}
  ];
  await load(value);assert.deepEqual(await amounts('.ship-next'),['35']);await openTrade();
  await click('[data-shop-item="food1"] [data-delta="1"]');assert.deepEqual(await amounts('#game-order-total'),['18']);await click('[data-action="trade"]');
  assert.deepEqual(await amounts('.game-report-title'),['18']);assert.equal((await state()).money,82);
  await page.evaluate(()=>beaconGameUI.close());await click('[data-action="wait"]');assert.deepEqual(await amounts('.game-reward'),['35','+35']);assert.equal(await page.locator('.game-score-lines .coin-amount').count(),0);
  await page.evaluate(()=>beaconGameUI.close());await click('[data-action="journal"]');await click('[data-action="journal-actions"]');
  const rows=page.locator('.game-journal-entry');
  for(let i=0;i<await rows.count();i++){
   const row=rows.nth(i),text=await row.textContent();
   if(text.includes('支付 28'))assert.deepEqual(await row.locator('.coin-amount').allTextContents(),['28']);
   if(text.includes('测试船'))assert.deepEqual(await row.locator('.coin-amount').allTextContents(),['20']);
   if(text.includes('旧记录')){assert.deepEqual(await row.locator('.coin-amount').allTextContents(),['9']);assert.equal(await row.locator('b').count(),0);}
   if(text.includes('金钱不足'))assert.deepEqual(await row.locator('.coin-amount').allTextContents(),['13','7']);
   if(text.includes('维护25点'))assert.equal(await row.locator('.coin-amount').count(),0);
  }
  checks.push('余额、预期收益、买入合计、卖出单价与小计、交易回执、行船结算及新旧日志的金额均追加金币，非金额数字不追加');
  const poor=establishedGame({seed:12345}).getState();poor.slot=2;poor.money=0;await load(poor);await openTrade();await click('[data-shop-item="food1"] [data-delta="1"]');
  await page.locator('[data-action="trade"]').evaluate(node=>node.disabled=false);await click('[data-action="trade"]');assert.deepEqual(await amounts('#game-error'),['18','0']);assert.equal((await state()).money,0);
  checks.push('金额不足提示按18／0显示金币，失败交易不改变余额');
  assert.deepEqual(errors,[]);assert.deepEqual(network,[]);
  fs.writeFileSync(path.join(root,'tests','money-audit.json'),JSON.stringify({date:new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(new Date()),checks,errors,network},null,2));
  console.log('六折卖价、仓库售价及统一金币显示专项检查通过。');
 }finally{await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
