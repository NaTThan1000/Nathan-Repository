// 新时间机制的持久化、旧档迁移和窄屏健康状态检查。
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const {chromium}=require(process.env.BEACON_PLAYWRIGHT_MODULE||'playwright');
const {establishedGame}=require('../tests/fixtures.cjs');
const Sim=require('../src/simulation.js'),root=path.resolve(__dirname,'..');
async function main(){
 const browser=await chromium.launch({channel:'chrome',headless:true}),checks=[],errors=[],network=[];
 try{
  const page=await browser.newPage({viewport:{width:1440,height:1000}});
  await page.route(/^https?:/,route=>route.abort());
  page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url());});
  await page.goto(pathToFileURL(path.join(root,'demo.html')).href);await page.waitForFunction(()=>window.beaconGameUI);
  const state=()=>page.evaluate(()=>beaconGame.getState());
  async function reload(){await page.reload();await page.waitForFunction(()=>window.beaconGameUI);}
  async function load(change){const s=establishedGame({seed:12345}).getState();change?.(s);await page.evaluate(s=>localStorage.setItem('beaconman-game-v8',JSON.stringify(s)),s);await reload();}
  async function use(area,id){await page.evaluate(({area,id})=>{beaconGameUI.close();window.dispatchEvent(new CustomEvent('beacon:enter-zone',{detail:{id:area}}));window.dispatchEvent(new CustomEvent('beacon:interact',{detail:{area,id}}));},{area,id});}
  const click=async selector=>{await page.locator(selector).first().click();await page.waitForFunction(()=>!beaconGameUI.getState().busy);await page.evaluate(()=>{for(let i=0;i<100&&['ship','total'].includes(beaconGameUI.getState().settlement?.phase);i++)beaconGameUI.skipSettlement();});},flags=()=>page.locator('.health-flag').allTextContents();
  async function check(name,fn){await fn();checks.push(name);console.log('PASS '+name);}
  await check('v5原键原样保留，迁移为v8正常健康；零体力载入无时间推进',async()=>{
   const old=establishedGame().getState();old.version=5;old.stamina=0;old.money=345;old.slot=4;old.waterUsed=true;delete old.health;delete old.foodUsed;delete old.workStreak;
   await page.evaluate(s=>{localStorage.removeItem('beaconman-game-v8');localStorage.setItem('beaconman-game-v5',JSON.stringify(s));},old);await reload();const s=await state();
   assert.equal(s.version,8);assert.equal(s.health,1);assert.equal(s.day,1);assert.equal(s.slot,4);assert.equal(s.stamina,0);assert.equal(s.money,345);assert.equal(s.waterUsed,true);assert.deepEqual(s.schedule,old.schedule);
   assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('beaconman-game-v5'))),old);await reload();assert.deepEqual(await state(),s);
  });
  await check('食物与清水共享时段机会、刷新不能绕过；次时段饮水打断连做',async()=>{
   await load(s=>{s.stamina=1;});await use('home','kitchen');await click('[data-item="food1"]');await click('[data-action="eat"]');assert.equal((await state()).foodUsed,true);assert.deepEqual(await flags(),['已进食']);
   await use('beach','fishing');await click('[data-action="fish"]');const before=await state();assert.equal(before.workStreak,1);assert.deepEqual(await flags(),['已进食','刚刚工作']);await reload();assert.deepEqual(await state(),before);assert.deepEqual(await flags(),['已进食','刚刚工作']);
   await use('home','kitchen');await click('[data-item="food2"]');assert.equal(await page.locator('[data-action="eat"]').isDisabled(),true);await click('[data-item="water"]');assert.equal(await page.locator('[data-action="water"]').isDisabled(),true);await page.keyboard.press('Escape');await click('[data-action="wait"]');await use('home','kitchen');await click('[data-item="water"]');await click('[data-action="water"]');assert.equal((await state()).foodUsed,true);assert.equal((await state()).workStreak,0);assert.deepEqual(await flags(),['已进食']);
   await use('beach','fishing');await click('[data-action="fish"]');assert.equal((await state()).health,1);assert.equal((await state()).slot,1);
  });
  await check('精力充沛在零体力时开放工作，足额扣材料，随后失去免费机会',async()=>{
   await load(s=>{s.health=0;s.stamina=0;});await use('lighthouse','generator');assert.match(await page.locator('[data-action="maintain"]').textContent(),/免体力/);await click('[data-action="maintain"]');
   const s=await state();assert.equal(s.health,1);assert.equal(s.stamina,0);assert.equal(s.slot,0);assert.equal(s.inventory.metal1,0);await page.keyboard.press('Escape');assert.equal(await page.locator('[data-action="upgrade"]').isDisabled(),true);
  });
  await check('急需休息不能通过改按钮绕过；睡眠后恢复至疲惫',async()=>{
   await load(s=>{s.health=3;s.stamina=3;});await use('beach','fishing');const before=await state();await page.locator('[data-action="fish"]').evaluate(el=>el.disabled=false);await click('[data-action="fish"]');assert.deepEqual(await state(),before);assert.match(await page.locator('#game-error').textContent(),/急需休息/);
   await use('home','bed');assert.equal(await page.locator('[data-action="nap"]').isDisabled(),true);await click('[data-action="overnight"]');assert.equal((await state()).health,2);assert.equal((await state()).stamina,4);assert.equal((await state()).day,2);
  });
  for(const width of [1440,390])await check(width+'宽度进入深夜、刷新及工作不提前扣健康，四条醒来路径统一扣一次',async()=>{
   await page.setViewportSize({width,height:width===390?844:1000});
   for(const type of ['overnight','watch','nap','wait']){
    await load(s=>{s.slot=4;s.stamina=2;});await click('[data-action="wait"]');assert.match(await page.locator('.night-confirm-message').textContent(),/醒来后健康下降一档/);await click('[data-action="night-proceed"]');assert.equal((await state()).health,1);assert.equal((await state()).nightPenaltyPending,true);assert.equal((await state()).slot,5);await reload();assert.equal((await state()).health,1);assert.equal((await state()).nightPenaltyPending,true);assert.match(await page.locator('.night-rest-badge').textContent(),/醒来后降档/);
    await use('beach','fishing');await click('[data-action="fish"]');assert.equal((await state()).health,1);assert.equal((await state()).stamina,1);assert.equal(await page.locator('.work-failed').count(),0);
    if(type==='watch'){await use('lighthouse','tower');await click('[data-action="tower-room"][data-room="control"]');await click('[data-action="watch"]');}
    else if(type==='wait'){while((await state()).day===1){await page.evaluate(()=>beaconGameUI.close());await click('[data-action="wait"]');if((await state()).day===1)assert.equal((await state()).health,1);}}
    else {await use('home','bed');await click('[data-action="'+type+'"]');}
    const after=await state();assert.equal(after.day,2);assert.equal(after.slot,2);assert.equal(after.health,2);assert.equal(after.stamina,type==='nap'?3:4);assert.equal(after.nightPenaltyPending,false);assert.equal(after.nightWorked,false);assert.equal(after.journal.filter(row=>row.type==='health'&&row.text.includes('熬夜（醒来结算）')).length,1);const health=after.journal.find(row=>row.type==='health'&&row.text.includes('熬夜'));assert.equal(health.day,2);assert.equal(health.slot,2);assert.equal(await page.locator('#game-modal-title').textContent(),'行船结算');if(type==='nap')await page.screenshot({path:path.join(root,'tests','night-penalty-wake-'+width+'.png')});await reload();assert.deepEqual(await state(),after);
   }
  });
  await check('旧v8夜间存档已扣过健康，载入及醒来均不重复扣除',async()=>{
   await load(s=>{s.slot=6;s.health=1;s.nightWorked=true;delete s.nightPenaltyPending;});assert.equal((await state()).health,1);assert.equal((await state()).nightPenaltyPending,false);await use('home','bed');assert.match(await page.locator('#game-modal-body').textContent(),/熬夜健康降档已结算/);await click('[data-action="nap"]');assert.equal((await state()).health,1);assert.equal((await state()).nightPenaltyPending,false);
  });
  for(const width of [1440,390])await check(width+'宽度四档健康均可读，深夜小憩不回满、不提升健康',async()=>{
   await page.setViewportSize({width,height:width===390?844:1000});
   for(const health of [0,1,2,3]){
    await load(s=>{s.health=health;s.stamina=1;s.slot=5;});assert.equal(await page.locator('.health-status strong').textContent(),Sim.HEALTH[health]);assert.equal(await page.locator('.health-name [data-resource-icon]').getAttribute('data-resource-icon'),['health-energetic','health-normal','health-tired','health-rest'][health]);
    const expected=[['rgb(255, 248, 223)','rgb(221, 205, 137)','rgb(109, 91, 38)'],['rgb(239, 246, 241)','rgb(212, 224, 220)','rgb(66, 92, 80)'],['rgb(255, 240, 220)','rgb(228, 199, 153)','rgb(121, 87, 43)'],['rgb(250, 229, 223)','rgb(220, 168, 154)','rgb(131, 63, 49)']][health];assert.deepEqual(await page.locator('.health-status').evaluate(el=>{const s=getComputedStyle(el);return [s.backgroundColor,s.borderTopColor,s.color];}),expected);await page.screenshot({path:path.join(root,'tests','health-icons-'+width+'-'+health+'.png')});
    assert.equal(await page.locator('.health-status').evaluate(el=>{const r=el.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.bottom<=innerHeight&&el.scrollWidth<=el.clientWidth+1;}),true);
   }
   await load(s=>{s.slot=6;s.stamina=1;s.health=2;});await use('home','bed');assert.equal(await page.locator('#game-modal-body').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);await page.screenshot({path:path.join(root,'tests','health-time-'+width+'.png')});await click('[data-action="nap"]');const s=await state();assert.equal(s.day,2);assert.equal(s.slot,2);assert.equal(s.stamina,3);assert.equal(s.health,3);assert.equal(s.nightPenaltyPending,false);assert.equal(s.nightWorked,false);
  });
  for(const width of [1440,390]){
   await page.setViewportSize({width,height:width===390?844:1000});
   await check(width+'宽度喝水后食物禁用，刷新保留；绕过按钮仍被规则拒绝',async()=>{
    await load(s=>{s.stamina=1;});await use('home','kitchen');await click('[data-item="water"]');await click('[data-action="water"]');const drank=await state();assert.equal(drank.stamina,2);assert.equal(drank.foodUsed,true);await reload();assert.deepEqual(await state(),drank);
    await use('home','kitchen');await click('[data-item="food2"]');assert.equal(await page.locator('[data-action="eat"]').isDisabled(),true);await page.locator('[data-action="eat"]').evaluate(el=>el.disabled=false);await click('[data-action="eat"]');assert.deepEqual(await state(),drank);assert.match(await page.locator('#warehouse-error').textContent(),/本时段已经进食/);
    await page.keyboard.press('Escape');await click('[data-action="wait"]');await use('home','kitchen');await click('[data-item="food2"]');assert.equal(await page.locator('[data-action="eat"]').isDisabled(),false);await click('[data-action="eat"]');assert.equal((await state()).stamina,4);
   });
   await check(width+'宽度疲惫失败提示明确，六类工作均只扣体力且存档保存结果',async()=>{
    for(const c of [{area:'lighthouse',id:'generator',action:'maintain'},{area:'lighthouse',id:'generator',action:'upgrade'},{area:'lighthouse',id:'tower',room:'control',action:'color',extra:'[data-color="red"]'},{area:'beach',id:'fishing',action:'fish'},{area:'beach',id:'salvage-safe',action:'salvage'},{area:'beach',id:'salvage-deep',action:'salvage'}]){
     await load(s=>{s.money=1000;s.health=2;s.stamina=3;});await use(c.area,c.id);if(c.room)await click('[data-action="tower-room"][data-room="'+c.room+'"]');const before=await state();assert.equal(await page.locator('.health-status strong').textContent(),'疲惫');await click('[data-action="'+c.action+'"]'+(c.extra||''));const after=await state();assert.equal(after.stamina,2);assert.equal(after.slot,before.slot);assert.equal(after.day,before.day);assert.equal(after.health,2);assert.deepEqual(after.inventory,before.inventory);assert.deepEqual(after.facilities,before.facilities);assert.equal(after.color,before.color);assert.deepEqual(after.history,before.history);assert.equal(after.workStreak,1);assert.notEqual(after.seed,before.seed);
     assert.match(await page.locator('.game-report-title.work-failed').textContent(),/疲惫.*失败/);assert.match(await page.locator('#game-modal-body').textContent(),/消耗1点体力，工作未完成，材料不消耗/);assert.equal(await page.locator('.game-loot').count(),0);assert.equal(await page.locator('#game-modal-body').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);if(c.action==='maintain')await page.screenshot({path:path.join(root,'tests','fatigue-failure-'+width+'.png')});await reload();assert.deepEqual(await state(),after);
    }
   });
  }
  await check('四种宽度下四档健康图标加大，行为标记在右侧上图下文，无说明文本且高度稳定',async()=>{
   for(const width of [1440,1024,390,320]){
    await page.setViewportSize({width,height:width<=900?844:1000});
    for(const health of [0,1,2,3]){
     await load(s=>{s.day=3;s.honorLevel=4;s.health=health;s.foodUsed=true;s.workStreak=1;s.gmUnlocked=false;});const before=await state();
     assert.deepEqual(await flags(),['已进食','刚刚工作']);assert.deepEqual(await page.locator('.health-flag [data-resource-icon]').evaluateAll(nodes=>nodes.map(n=>n.dataset.resourceIcon)),['status-fed','status-worked']);assert.equal(await page.locator('.health-status').evaluate(el=>el.getBoundingClientRect().height),55);assert.equal(await page.locator('.health-description').count(),0);assert.doesNotMatch(await page.locator('.health-status').textContent(),/可安排工作|下次工作免体力|需要睡觉到次日|工作有30%概率失败/);
     const layout=await page.locator('.health-status').evaluate(el=>{const r=el.getBoundingClientRect(),name=el.querySelector('.health-name'),icon=name.querySelector('svg').getBoundingClientRect(),label=name.querySelector('strong').getBoundingClientRect(),inside=[...el.querySelectorAll('svg,strong,.health-flag')].every(n=>{const a=n.getBoundingClientRect();return a.left>=r.left&&a.right<=r.right&&a.top>=r.top&&a.bottom<=r.bottom;});return {inside,healthHorizontal:label.left>=icon.right&&Math.abs(label.top+label.height/2-icon.top-icon.height/2)<1,healthIconLarge:icon.width>=32,flagsRight:[...el.querySelectorAll('.health-flag')].every(n=>{const a=n.getBoundingClientRect(),svg=n.querySelector('svg').getBoundingClientRect(),text=n.querySelector('span').getBoundingClientRect();return a.left>=name.getBoundingClientRect().right&&svg.width>=26&&text.top>=svg.bottom&&Math.abs(text.left+text.width/2-svg.left-svg.width/2)<1&&parseFloat(getComputedStyle(n).fontSize)<parseFloat(getComputedStyle(name.querySelector('strong')).fontSize);})};});assert.deepEqual(layout,{inside:true,healthHorizontal:true,healthIconLarge:true,flagsRight:true},width+' 健康'+health+' 应左右分区且图标为主');
     if(health===1&&[1440,390].includes(width))await page.screenshot({path:path.join(root,'tests','health-flags-'+width+'.png')});if(health===1){await click('[data-action="board"]');assert.equal(await page.locator('.noticeboard-content').evaluate(el=>el.scrollHeight<=el.clientHeight+1),true);}assert.deepEqual(await state(),before);
    }
   }
   await load(s=>{s.health=1;s.stamina=4;});assert.deepEqual(await flags(),[]);await use('beach','fishing');await click('[data-action="fish"]');assert.deepEqual(await flags(),['刚刚工作']);await use('home','kitchen');await click('[data-item="water"]');await click('[data-action="water"]');assert.deepEqual(await flags(),['已进食']);await use('beach','fishing');await click('[data-action="fish"]');assert.deepEqual(await flags(),['已进食','刚刚工作']);await page.keyboard.press('Escape');await click('[data-action="fish"]');assert.deepEqual(await flags(),['已进食','刚刚工作']);assert.equal((await state()).workStreak,2);await page.evaluate(()=>beaconGameUI.close());await click('[data-action="wait"]');assert.deepEqual(await flags(),[]);
   await load(s=>{s.health=1;});await use('beach','fishing');await click('[data-action="fish"]');assert.deepEqual(await flags(),['刚刚工作']);await use('home','bed');await click('[data-action="nap"]');assert.deepEqual(await flags(),[]);
  });
  for(const width of [1440,390])await check(width+'宽度连续三次工作累计降两档，第二次刷新保留计数，第三次失败仍降档且第四次不可执行',async()=>{
   await page.setViewportSize({width,height:width===390?844:1000});await load(s=>{s.health=1;s.stamina=4;});await use('lighthouse','tower');await click('[data-action="tower-room"][data-room="wall"]');await click('[data-action="maintain"]');assert.equal((await state()).health,1);assert.equal((await state()).workStreak,1);
   await use('lighthouse','tower');await click('[data-action="tower-room"][data-room="lens"]');await click('[data-action="maintain"]');const second=await state();assert.equal(second.health,2);assert.equal(second.workStreak,2);assert.deepEqual(await flags(),['刚刚工作']);await reload();assert.deepEqual(await state(),second);
   await use('lighthouse','tower');await click('[data-action="tower-room"][data-room="control"]');const materials=(await state()).inventory;await click('[data-action="maintain"]');const third=await state();assert.equal(third.health,3);assert.equal(third.stamina,1);assert.equal(third.workStreak,3);assert.deepEqual(third.inventory,materials);assert.equal(await page.locator('.work-failed').count(),1);assert.equal(await page.locator('.health-name strong').textContent(),'急需休息');assert.deepEqual(await flags(),['刚刚工作']);assert.equal(await page.locator('[data-action="wait"]').isDisabled(),true);await page.screenshot({path:path.join(root,'tests','continuous-work-'+width+'.png')});await reload();assert.deepEqual(await state(),third);
   await use('beach','fishing');assert.equal(await page.locator('[data-action="fish"]').isDisabled(),true);await page.locator('[data-action="fish"]').evaluate(el=>el.disabled=false);await click('[data-action="fish"]');assert.deepEqual(await state(),third);assert.match(await page.locator('#game-error').textContent(),/急需休息/);await use('home','bed');await click('[data-action="overnight"]');assert.equal((await state()).workStreak,0);assert.deepEqual(await flags(),[]);
  });
  assert.deepEqual(errors,[]);assert.deepEqual(network,[]);fs.writeFileSync(path.join(root,'tests','health-time-audit.json'),JSON.stringify({date:new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(new Date()),version:8,checks,errors,network},null,2)+'\n');
 }finally{await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
