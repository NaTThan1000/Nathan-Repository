const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const {chromium}=require(process.env.BEACON_PLAYWRIGHT_MODULE||'playwright');
const Sim=require('../src/simulation.js'),{establishedGame}=require('../tests/fixtures.cjs'),{purchasePlaythrough}=require('../tests/purchase-playthrough.cjs');
const root=path.resolve(__dirname,'..');
async function main(){
 const browser=await chromium.launch({channel:'chrome',headless:true}),checks=[],errors=[],network=[];
 try{
  const p=await browser.newPage({viewport:{width:1440,height:1000}});p.setDefaultTimeout(15000);await p.route(/^https?:/,r=>r.abort());p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url());});
  await p.goto(pathToFileURL(path.join(root,'demo.html')).href);await p.waitForFunction(()=>window.beaconGameUI);
  const state=()=>p.evaluate(()=>beaconGame.getState()),view=()=>p.evaluate(()=>beaconGameUI.getState().view),click=async s=>{await p.locator(s).first().click();await p.waitForFunction(()=>!beaconGameUI.getState().busy);await p.evaluate(()=>{for(let i=0;i<100&&['ship','total'].includes(beaconGameUI.getState().settlement?.phase);i++)beaconGameUI.skipSettlement();});};
  async function load(value){await p.evaluate(s=>localStorage.setItem('beaconman-game-v8',JSON.stringify(s)),value);await p.reload();await p.waitForFunction(()=>window.beaconGameUI);}
  async function use(area,id,room){await p.evaluate(({area,id})=>{beaconGameUI.close();window.dispatchEvent(new CustomEvent('beacon:enter-zone',{detail:{id:area}}));window.dispatchEvent(new CustomEvent('beacon:interact',{detail:{area,id}}));},{area,id});if(room)await click('[data-action="tower-room"][data-room="'+room+'"]');}
  async function asset(id){if(id==='tv'||id==='board')await use('home','tv');else await use('lighthouse',id==='generator'?'generator':'tower',id==='generator'?null:id);if(id==='tv'&&await p.locator('[data-action="feature-info"][data-feature="tv"]').count())await click('[data-action="feature-info"][data-feature="tv"]');}
  async function check(name,fn){await fn();checks.push(name);console.log('PASS '+name);}
  await check('真实新开局免费使用墙体、仓库、厨房和床；电视预告与未来时段标记受购买限制',async()=>{
   const initial=Sim.createGame({seed:12112026}).getState();await load(initial);assert.deepEqual(await state(),initial);assert.equal(initial.money,0);assert.equal(initial.inventory.wood,3);assert.equal(initial.powerDays,0);
   await asset('wall');assert.equal(await p.locator('[data-action="maintain"]').isEnabled(),true);await use('home','kitchen');assert.equal(await view(),'inventory');await use('home','bed');assert.equal(await p.locator('[data-action="overnight"]').isEnabled(),true);await asset('tv');assert.equal(await p.locator('.forecast-card').count(),0);assert.equal(await p.locator('[data-locked-id="tv"]').count(),1);assert.equal(await p.locator('#game-clock [data-time-voyage]').evaluateAll(nodes=>nodes.every(el=>Number(el.dataset.timeVoyage)<=0)),true);
  });
  for(const width of [1440,390]){
   await p.setViewportSize({width,height:width===390?844:1000});
   await check(width+'宽度四项购买只扣140／160／200／80金币，功能即时开放且刷新不重复收费',async()=>{
    const initial=Sim.createGame({seed:12345}).getState();initial.honorLevel=6;initial.day=3;initial.owned.board=true;initial.money=580;initial.health=0;initial.stamina=0;await load(initial);let spent=0;
    for(const [id,price]of [['lens',140],['control',160],['generator',200],['tv',80]]){
     await asset(id);assert.equal(await p.locator('.facility-purchase').getAttribute('data-purchase-id'),id);assert.equal(await p.locator('.facility-purchase .cost-resource').count(),1);assert.deepEqual(await p.locator('.facility-purchase .cost-resource .coin-amount').allTextContents(),[String(price)]);const before=await state();assert.equal(await p.locator('[data-action="purchase"]').isEnabled(),true);assert.equal(await p.locator('#game-modal-body').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);if(id==='tv')await p.screenshot({path:path.join(root,'tests','purchase-tv-'+width+'.png')});await click('[data-action="purchase"]');const after=await state();spent+=price;assert.equal(after.money,580-spent);assert.equal(after.owned[id],true);assert.equal(after.stamina,0);assert.equal(after.health,0);assert.equal(after.slot,before.slot);assert.deepEqual(after.inventory,before.inventory);assert.deepEqual(after.facilities,before.facilities);await p.keyboard.press('Escape');assert.equal(await p.locator('[data-action="purchase"]').count(),0);if(id==='tv')assert.equal(await p.locator('.forecast-card').count(),16);if(id==='control')assert.equal(await p.locator('[data-action="color"]').count(),3);await p.reload();await p.waitForFunction(()=>window.beaconGameUI);assert.deepEqual(await state(),after);
    }
   });
   await check(width+'宽度缺钱禁用购买，强行启用按钮仍被拒绝且不扣材料；未购房间不开放其他操作',async()=>{
    const initial=Sim.createGame({seed:1000}).getState();initial.honorLevel=6;initial.money=139;await load(initial);await asset('lens');assert.equal(await p.locator('[data-action="maintain"],[data-action="upgrade"]').count(),0);assert.equal(await p.locator('[data-action="purchase"]').isDisabled(),true);const before=await state();await p.locator('[data-action="purchase"]').evaluate(el=>el.disabled=false);await click('[data-action="purchase"]');assert.deepEqual(await state(),before);assert.match(await p.locator('#game-error').textContent(),/需要 140.*现有 139/);await asset('control');assert.equal(await p.locator('[data-action="color"],[data-action="watch"]').count(),0);await asset('generator');assert.equal(await p.locator('[data-action="refuel"]').count(),0);
   });
   await check(width+'宽度升级显示金币和5／4／3份材料，成功足额扣费；疲惫失败不扣金币材料',async()=>{
    for(let level=1;level<=3;level++){
     const initial=establishedGame({seed:1000}).getState();initial.facilities.generator={level,condition:60};const cost=Sim.upgradeCost('generator',level);initial.money=cost.money;for(const id of Object.keys(cost).filter(id=>id!=='money'))initial.inventory[id]=cost[id];await load(initial);await asset('generator');assert.equal(await p.locator('[data-action="upgrade"]').isEnabled(),true);const before=await state();await click('[data-action="upgrade"]');const after=await state();assert.equal(after.money,0);assert.equal(after.facilities.generator.level,level+1);assert.equal(after.facilities.generator.condition,60);assert.equal(after.stamina,before.stamina-1);for(const id of Object.keys(cost).filter(id=>id!=='money'))assert.equal(after.inventory[id],0);
    }
    const initial=establishedGame({seed:12345}).getState();initial.money=180;initial.health=2;await load(initial);await asset('generator');const before=await state();await click('[data-action="upgrade"]');const after=await state();assert.equal(after.money,before.money);assert.deepEqual(after.inventory,before.inventory);assert.deepEqual(after.facilities,before.facilities);assert.equal(after.stamina,before.stamina-1);assert.match(await p.locator('.work-failed').textContent(),/升级失败/);await p.screenshot({path:path.join(root,'tests','upgrade-cost-'+width+'.png')});
   });
  }
  await check('旧v6存档迁移保留全部原使用权、等级、资金和原键，v8不再重复迁移',async()=>{
   const old=establishedGame({seed:1000}).getState();old.version=6;delete old.owned;old.money=321;old.facilities.lens.level=3;await p.evaluate(s=>{localStorage.removeItem('beaconman-game-v8');localStorage.setItem('beaconman-game-v6',JSON.stringify(s));},old);await p.reload();await p.waitForFunction(()=>window.beaconGameUI);const restored=await state();assert.equal(restored.version,8);assert.ok(Object.entries(restored.owned).filter(([id])=>id!=='board').every(([,owned])=>owned));assert.equal(restored.owned.board,false);assert.equal(restored.money,321);assert.deepEqual(restored.facilities,old.facilities);assert.deepEqual(restored.inventory,old.inventory);assert.equal(restored.powerDays,old.powerDays);assert.deepEqual(await p.evaluate(()=>JSON.parse(localStorage.getItem('beaconman-game-v6'))),old);await p.reload();await p.waitForFunction(()=>window.beaconGameUI);assert.deepEqual(await state(),restored);
  });
  await check('实际零金币新开局完整界面操作，经通航打捞贸易购齐四项并支付墙体升级，逐步状态与规则完全一致',async()=>{
   await p.setViewportSize({width:1440,height:1000});const seed=12112026,plan=purchasePlaythrough(seed),expected=Sim.createGame({seed});await load(expected.getState());
   for(let index=0;index<plan.actions.length;index++){
    const {type,payload}=plan.actions[index];
    if(type==='purchase'){await asset(payload.id);await click('[data-action="purchase"]');}
    else if(['maintain','upgrade'].includes(type)){await asset(payload.id);expected.acknowledgeAlert(payload.id);await click('[data-action="'+type+'"]');}
    else if(type==='fish'){await use('beach','fishing');await click('[data-action="fish"]');}
    else if(type==='salvage'){await use('beach',payload.difficulty==='deep'?'salvage-deep':'salvage-safe');await click('[data-action="salvage"]');}
    else if(type==='eat'||type==='water'){await use('home','kitchen');await click('.inventory-cell[data-item="'+(type==='water'?'water':payload.food)+'"]');await click('[data-action="'+type+'"]');}
    else if(type==='overnight'||type==='nap'){await use('home','bed');await click('[data-action="'+type+'"]');}
    else if(type==='wait'){await p.evaluate(()=>beaconGameUI.close());await click('[data-action="wait"]');}
    else if(type==='trade'){
     await use('dock','merchant');const sell=Object.values(payload.order).every(n=>n<0);await click('[data-action="trade-tab"][data-tab="'+(sell?'sell':'buy')+'"]');
     for(const [id,q]of Object.entries(payload.order)){
      if(sell){const tab=Sim.FOODS[id]?'food':Sim.FUELS[id]?'power':'materials';await click('[data-action="inventory-tab"][data-tab="'+tab+'"]');for(let n=0;n<-q;n++)await click('#warehouse-panel [data-action="sell-add"][data-item="'+id+'"]');}
      else for(let n=0;n<q;n++)await click('[data-action="trade-adjust"][data-item="'+id+'"][data-delta="1"]');
     }
     await click('[data-action="trade"]');
    }else throw Error('Unhandled path action '+type);
    if(await view()==='night-confirm')await click('[data-action="night-proceed"]');assert.equal(expected.act(type,payload).ok,true);assert.deepEqual(await state(),expected.getState(),'step '+index+' '+type);
   }
   assert.deepEqual(await state(),{...plan.state,facilityAlerts:expected.getState().facilityAlerts});assert.ok(Object.values(plan.state.owned).every(Boolean));assert.equal(plan.state.goalComplete,true);assert.equal(plan.state.facilities.wall.level,2);await p.screenshot({path:path.join(root,'tests','purchase-playthrough.png')});
  });
  assert.deepEqual(errors,[]);assert.deepEqual(network,[]);fs.writeFileSync(path.join(root,'tests','purchase-audit.json'),JSON.stringify({date:new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(new Date()),version:8,checks,errors,network},null,2)+'\n');
 }finally{await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
