/* 可选的浏览器审计。需要 Playwright；产物本身不依赖它。 */
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const {chromium}=require(process.env.BEACON_PLAYWRIGHT_MODULE||'playwright');
const Sim=require('../src/simulation.js');
const root=path.resolve(__dirname,'..'),file=pathToFileURL(path.join(root,'demo.html')).href;
const checks=[],errors=[],network=[];
async function main(){
  const browser=await chromium.launch({channel:process.env.BEACON_BROWSER||'chrome',headless:true});
  try{
    const context=await browser.newContext({viewport:{width:1440,height:1000},deviceScaleFactor:1,acceptDownloads:true});
    const page=await context.newPage();page.setDefaultTimeout(15000);
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url());});
    await context.route('https://**',r=>r.abort());await context.route('http://**',r=>r.abort());
    await page.goto(file);await page.waitForFunction(()=>window.beaconGame&&window.beaconDemo);
    const state=()=>page.evaluate(()=>beaconGame.getState());
    const action=selector=>page.locator(selector).click();
    const close=()=>page.locator('#game-close').click();
    async function zone(id){await page.evaluate(id=>window.dispatchEvent(new CustomEvent('beacon:enter-zone',{detail:{id}})),id);}
    async function loadState(change){const s=Sim.createGame().getState();change?.(s);await page.evaluate(s=>{localStorage.setItem('beaconman-game-v2',JSON.stringify(s));localStorage.removeItem('beaconman-natural-layout-v3');},s);await page.reload();await page.waitForFunction(()=>window.beaconGame&&window.beaconDemo);}
    async function homeRest(){await zone('home');await action('[data-action="home-tab"][data-tab="rest"]');}
    async function check(name,fn){await fn();checks.push(name);console.log('PASS '+name);}
    await check('离线双击加载、原相机、默认移速与三倍灯塔保留',async()=>{
      const scene=await page.evaluate(()=>({camera:beaconDemo.getEditorState().camera,state:beaconDemo.getState(),layout:beaconDemo.getLayout()}));
      assert.equal(scene.camera.viewHeight,24);assert.equal(scene.state.baseSpeed,7.68);assert.equal(scene.state.runMultiplier,1.5);
      assert.equal(scene.layout.objects['lighthouse-tower'].scale[0],3);
      assert.equal(await page.locator('#error').evaluate(el=>el.classList.contains('visible')),false);
      assert.equal(await page.locator('#game-modal-title').textContent(),'接手这座灯塔');await close();
    });
    await check('实际方向键移动、区域边缘高亮、空格进入；移动不推进经营时间',async()=>{
      const before=await state();await page.keyboard.down('ArrowUp');
      try{await page.waitForFunction(()=>beaconDemo.getState().nearZone==='lighthouse',null,{timeout:15000});}finally{await page.keyboard.up('ArrowUp');}
      assert.equal((await state()).slot,before.slot);
      assert.ok(await page.evaluate(()=>beaconDemo.getState().zones.find(z=>z.id==='lighthouse').outlineOpacity>.8));
      await page.keyboard.press('Space');assert.equal(await page.locator('#game-modal-title').textContent(),'灯塔设施');
      const p=await page.evaluate(()=>beaconDemo.getState().position);await page.keyboard.down('KeyW');await page.waitForTimeout(200);await page.keyboard.up('KeyW');
      assert.deepEqual(await page.evaluate(()=>beaconDemo.getState().position),p);
    });
    await check('界面维护先于同格船只，并展示逐项评分',async()=>{
      await action('[data-action="maintain"][data-id="wall"]');const s=await state();
      assert.equal(s.slot,1);assert.equal(s.history[0].score,110);assert.equal(s.history[0].money,30);
      assert.match(await page.locator('#game-modal-body').textContent(),/墙体涂装 100%/);assert.match(await page.locator('#game-modal-body').textContent(),/顺利通过/);
      await page.screenshot({path:path.join(root,'voyage-report-preview.png')});await close();
    });
    await check('信息查询与三日预告不消耗时间或体力',async()=>{
      const before=await state();await zone('home');await action('[data-action="forecast"][data-index="2"]');
      assert.deepEqual(await state(),before);await close();
    });
    await check('家、码头、沙滩均可通过真实方向键靠近并按空格进入',async()=>{
      const before=await state();
      for(const [key,id,title]of [['ArrowRight','home','守塔人的家'],['ArrowLeft','dock','定期补给船'],['ArrowDown','beach','海滩打捞']]){
        await page.keyboard.press('KeyR');await page.keyboard.down(key);
        try{await page.waitForFunction(id=>beaconDemo.getState().nearZone===id,id,{timeout:15000});}finally{await page.keyboard.up(key);}
        await page.keyboard.press('Space');assert.equal(await page.locator('#game-modal-title').textContent(),title);await close();
      }
      assert.deepEqual(await state(),before);
    });
    await check('家区吃饭喝水零时间，喝水次数立即禁用',async()=>{
      await homeRest();await action('[data-action="water"]');const s=await state();assert.equal(s.slot,1);assert.equal(s.waterUsed,true);
      assert.equal(await page.locator('[data-action="water"]').isDisabled(),true);
      await homeRest();await action('[data-action="eat"][data-food="foodSlow"]');assert.equal((await state()).slot,1);assert.equal((await state()).foodEffect.active,true);await close();
    });
    await check('整单买卖用真实输入框提交，只耗一格且不耗体力',async()=>{
      await zone('dock');const before=await state();
      await page.locator('[data-cart="fuel"]').fill('1');await page.locator('[data-cart="wood"]').fill('-1');
      await action('[data-action="trade"]');const after=await state();
      assert.equal(after.slot,before.slot+1);assert.equal(after.stamina,before.stamina);assert.equal(after.inventory.fuel,before.inventory.fuel+1);
      assert.equal(after.inventory.wood,before.inventory.wood-1);await close();
    });
    await check('经营进度刷新后保留，编辑器操作不推进时间，原相机可恢复',async()=>{
      const before=await state();await page.reload();await page.waitForFunction(()=>window.beaconGame&&window.beaconDemo);assert.deepEqual(await state(),before);
      await page.keyboard.press('F2');assert.equal(await page.evaluate(()=>beaconDemo.getEditorState().open),true);assert.equal(await page.locator('#ed-play').isVisible(),true);
      await action('#ed-fit-camera');await action('#ed-original-camera');assert.equal(await page.evaluate(()=>beaconDemo.getEditorState().camera.viewHeight),24);
      assert.deepEqual(await state(),before);await page.keyboard.press('F2');
    });
    await check('导出的布局HTML仍内嵌完整经营循环，能够离线再打开',async()=>{
      await page.keyboard.press('F2');const downloadPromise=page.waitForEvent('download');await action('#ed-export-html');
      const download=await downloadPromise;const target=path.join(root,'tests','exported-gameplay.html');await download.saveAs(target);
      const content=fs.readFileSync(target,'utf8');assert.match(content,/id="beacon-simulation"/);assert.match(content,/id="beacon-game-ui"/);
      const exported=await context.newPage();exported.on('pageerror',e=>errors.push(e.message));await exported.goto(pathToFileURL(target).href);
      await exported.waitForFunction(()=>window.beaconGame&&window.beaconDemo);assert.equal(await exported.evaluate(()=>beaconDemo.getEditorState().camera.viewHeight),24);
      await exported.close();await page.keyboard.press('F2');
    });
    await check('三次深夜打捞分别推进一格，最后自动补觉并结算被跳过航次',async()=>{
      await loadState(s=>{s.slot=5;s.stamina=4;});await zone('beach');
      for(const expected of [6,7,3]){await action('[data-action="salvage"][data-difficulty="safe"]');assert.equal((await state()).slot,expected);if(expected!==3)await action('[data-action="return"]');}
      const s=await state();assert.equal(s.day,2);assert.ok(s.history.some(v=>v.day===2&&v.slot===0));assert.ok(s.history.some(v=>v.day===2&&v.slot===2));
      assert.match(await page.locator('#game-modal-body').textContent(),/强制补觉到下午2/);await close();
    });
    await check('停电值守自动覆盖同格多船与余夜，期间没有其他行动入口',async()=>{
      await loadState(s=>{s.day=2;s.weather='cloudy';s.schedule=Sim.scheduleFor(2,false);s.slot=5;s.stamina=4;s.facilities.generator.condition=0;s.fuelPaid=false;s.inventory.fuel=0;});
      await zone('lighthouse');await action('[data-action="watch"]');const s=await state();assert.equal(s.day,3);assert.equal(s.slot,3);
      const night=s.history.filter(v=>v.day===2);assert.equal(night.length,3);assert.ok(night.every(v=>v.watch));
      assert.match(await page.locator('#game-modal-body').textContent(),/值守自动匹配/);await close();
    });
    await check('正常过夜无通宵罚时；缺燃料交易后恢复当日供电',async()=>{
      await loadState(s=>{s.slot=5;});await homeRest();await action('[data-action="overnight"]');assert.equal((await state()).slot,0);assert.equal((await state()).day,2);await close();
      await loadState(s=>{s.slot=1;s.fuelPaid=false;s.inventory.fuel=0;s.money=100;});await zone('dock');await page.locator('[data-cart="fuel"]').fill('2');await action('[data-action="trade"]');
      assert.equal((await state()).fuelPaid,true);assert.equal((await state()).inventory.fuel,0);await close();
    });
    await check('材料不足提示可见且不消耗时间；错误按钮操作保留存档',async()=>{
      await loadState(s=>{s.inventory.parts=0;s.facilities.generator.condition=0;});await zone('lighthouse');const before=await state();
      await action('[data-action="maintain"][data-id="generator"]');assert.deepEqual(await state(),before);assert.equal(await page.locator('#game-error').isVisible(),true);
      const rect=await page.locator('#game-error').boundingBox();assert.ok(rect.y>=0&&rect.y<1000);await close();
    });
    await check('从真实开局连续经营至第4天，完成升级和荣誉目标',async()=>{
      await loadState();let steps=0;
      while((await state()).day<4&&steps++<35){
        let s=await state();
        if(s.slot>=5){await homeRest();await action('[data-action="overnight"]');await close();continue;}
        if(s.stamina<1){
          if(!s.waterUsed){await homeRest();await action('[data-action="water"]');await close();}
          else if(s.inventory.food1){await homeRest();await action('[data-action="eat"][data-food="food1"]');await close();}
          else{await zone('home');await action('[data-action="home-tab"][data-tab="rest"]');await action('[data-action="nap"]');await close();continue;}
          s=await state();
        }
        if(s.slot===0&&s.facilities.wall.condition<85&&s.inventory.paint>=2&&s.inventory.wood>=1){await zone('lighthouse');await action('[data-action="maintain"][data-id="wall"]');}
        else if(s.slot===1){
          await zone('dock');const merchant=Sim.merchantFor(s);let budget=s.money-(s.day===1?35:0),count=0;
          for(const [id,target]of (s.day===1?[['fuel',4]]:[['fuel',4],['food1',2],['paint',3]])){
            const n=Math.min(Math.max(0,target-s.inventory[id]),merchant.stock[id],Math.max(0,Math.floor(budget/merchant.prices[id])));
            if(n){await page.locator('[data-cart="'+id+'"]').fill(String(n));budget-=n*merchant.prices[id];count+=n;}
          }
          if(count)await action('[data-action="trade"]');else{await close();await action('[data-action="wait"]');}
        }
        else if(s.day===1&&s.slot===2){await zone('lighthouse');await action('[data-action="maintain"][data-id="lens"]');}
        else if(s.day===1&&s.slot===3){await zone('lighthouse');await action('[data-action="upgrade"][data-id="lens"]');}
        else if(s.slot===3&&s.color!==s.schedule.find(v=>v.slot===4).color){await zone('lighthouse');await action('[data-action="color"][data-color="'+s.schedule.find(v=>v.slot===4).color+'"]');}
        else{await zone('beach');await action('[data-action="salvage"][data-difficulty="safe"]');}
        if(await page.locator('#game-error').isVisible())throw new Error('完整流程遇到操作失败：'+await page.locator('#game-error').textContent());
        await close();
      }
      const s=await state();assert.equal(s.day,4);assert.ok(s.honor>=30);assert.equal(s.facilities.lens.level,2);assert.equal(s.goalComplete,true);
    });
    await check('桌面与窄屏面板可滚动，关键按钮和订单没有水平溢出',async()=>{
      await loadState();await page.screenshot({path:path.join(root,'gameplay-preview.png')});await zone('lighthouse');await page.screenshot({path:path.join(root,'lighthouse-panel-preview.png')});await close();
      await page.setViewportSize({width:390,height:844});await zone('lighthouse');
      assert.equal(await page.locator('.game-dialog').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
      const buttons=await page.locator('[data-action="watch"]').boundingBox();assert.ok(buttons.width>0);await page.screenshot({path:path.join(root,'tests','narrow-panel.png')});await close();
      await zone('home');await action('[data-action="home-tab"][data-tab="forecast"]');assert.equal(await page.locator('#game-modal-body').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);await close();
      await loadState(s=>{s.slot=1;});await zone('dock');assert.equal(await page.locator('#game-modal-body').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
      await page.locator('[data-cart="fuel"]').fill('1.5');assert.equal(await page.locator('[data-action="trade"]').isDisabled(),true);
      await page.locator('[data-cart="fuel"]').fill('1');assert.equal(await page.locator('[data-action="trade"]').isDisabled(),false);
      await page.locator('#game-close').focus();await page.keyboard.press('Shift+Tab');assert.equal(await page.evaluate(()=>document.activeElement.dataset.action),'trade');
      await page.keyboard.press('Tab');assert.equal(await page.evaluate(()=>document.activeElement.id),'game-close');await close();
      await page.setViewportSize({width:1440,height:1000});
    });
    await check('时间圆环八等分布局、四象限顺序、当前图标与逐格消耗正确',async()=>{
      await page.setViewportSize({width:1440,height:1000});
      for(let slot=0;slot<8;slot++){
        await loadState(s=>{s.slot=slot;});
        assert.equal(await page.locator('#game-clock [data-time-segment]').count(),8);
        assert.equal(await page.locator('#game-clock .time-segment.consumed').count(),slot);
        assert.equal(await page.locator('#game-clock .time-segment.available').count(),8-slot);
        assert.equal(await page.locator('.time-ring-center strong').textContent(),Sim.SLOTS[slot]);
        assert.equal(await page.locator('#game-clock .phase-icon').getAttribute('data-phase'),slot<2?'morning':slot<4?'afternoon':slot===4?'evening':'night');
      }
      const labels=await page.locator('[data-time-label]').evaluateAll(els=>els.map(el=>({text:el.textContent,x:Number(el.getAttribute('x')),y:Number(el.getAttribute('y'))})));
      labels.forEach((p,i)=>{assert.equal(p.x<130,i<2||i>=6);assert.equal(p.y<130,i<4);assert.equal(p.text,Sim.SLOTS[i]);});
      await loadState();await action('[data-action="wait"]');assert.equal(await page.locator('.time-segment.consumed').count(),1);await close();
      await page.screenshot({path:path.join(root,'tests','time-ring-progress.png')});
    });
    await check('黄色体力条独立显示四格，零体力禁用打捞，三类即时食物恢复对应格数',async()=>{
      for(const [id,n]of [['food1',1],['food2',2],['food3',3]]){
        await loadState(s=>{s.stamina=0;s.inventory[id]=1;});
        assert.equal(await page.locator('#game-clock .energy-cell').count(),4);assert.equal(await page.locator('#game-clock .energy-cell.full').count(),0);
        assert.doesNotMatch(await page.locator('#game-resources').textContent(),/体力/);
        await zone('beach');assert.equal(await page.locator('[data-action="salvage"][data-difficulty="safe"]').isDisabled(),true);await close();
        await homeRest();await action('[data-action="eat"][data-food="'+id+'"]');
        assert.equal((await state()).stamina,n);assert.equal((await state()).slot,0);
        assert.equal(await page.locator('#game-clock .energy-cell.full').count(),n);
        assert.equal(await page.locator('#game-clock .energy-card').textContent(),'体力');await close();
      }
    });
    await check('持续食物免费启用、两格触发一次、不可叠加，跨日清除',async()=>{
      await loadState(s=>{s.stamina=1;s.inventory.foodSlow=2;});await homeRest();
      await page.screenshot({path:path.join(root,'food-panel-preview.png')});
      await action('[data-action="eat"][data-food="foodSlow"]');assert.equal((await state()).slot,0);assert.equal((await state()).stamina,1);
      assert.equal(await page.locator('[data-action="eat"][data-food="foodSlow"]').isDisabled(),true);await close();
      await action('[data-action="wait"]');assert.equal((await state()).stamina,1);await close();assert.match(await page.locator('.food-effect-badge').textContent(),/再推进1格/);
      await action('[data-action="wait"]');assert.equal((await state()).stamina,2);await close();
      await loadState(s=>{s.slot=7;s.stamina=1;s.foodEffect={active:true,elapsed:1};});await action('[data-action="wait"]');await close();
      assert.equal((await state()).foodEffect.active,false);assert.equal(await page.locator('.food-effect-badge').count(),0);
      assert.equal(await page.locator('.time-segment.consumed').count(),3);
    });
    await check('旧版存档自动迁移且保留原存档、财产、日期与布局',async()=>{
      const old=Sim.createGame().getState();old.version=1;old.stamina=70;old.day=3;old.money=237;delete old.foodEffect;
      for(const stock of [old.inventory,...Object.values(old.market)]){stock.food=5;for(const id of Object.keys(Sim.FOODS))delete stock[id];}
      const raw=JSON.stringify(old);
      await page.evaluate(raw=>{localStorage.removeItem('beaconman-game-v2');localStorage.setItem('beaconman-game-v1',raw);},raw);
      await page.reload();await page.waitForFunction(()=>window.beaconGame&&window.beaconDemo);
      assert.equal((await state()).stamina,3);assert.equal((await state()).day,3);assert.equal((await state()).money,237);assert.equal((await state()).inventory.food1,5);
      assert.equal(await page.evaluate(()=>localStorage.getItem('beaconman-game-v1')),raw);assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('beaconman-game-v2')).version),2);
    });
    await check('桌面、较小窗口与窄屏的圆环、体力条和资源栏均可见且互不遮挡',async()=>{
      await loadState();
      for(const [width,height]of [[1440,1000],[1280,800],[1024,650],[390,844]]){
        await page.setViewportSize({width,height});
        const a=await page.locator('#game-clock').boundingBox(),b=await page.locator('#game-resources').boundingBox(),meter=await page.locator('#game-clock .energy-card').boundingBox();
        assert.ok(a.x>=0&&a.y>=0&&a.x+a.width<=width&&a.y+a.height<=height);
        assert.ok(b.x>=a.x+a.width-1&&b.x+b.width<=width+1);assert.ok(meter.width>0);
        assert.equal(await page.locator('body').evaluate(el=>el.scrollWidth<=innerWidth),true);
        if(width===390)await page.screenshot({path:path.join(root,'tests','narrow-hud.png')});
      }
      await page.setViewportSize({width:1440,height:1000});await page.screenshot({path:path.join(root,'gameplay-preview.png')});
    });
    await check('饮食睡眠只在家区操作，外层只保留右下四个按钮',async()=>{
      await loadState(s=>{s.stamina=1;});
      assert.deepEqual(await page.locator('.game-tools [data-action]').evaluateAll(els=>els.map(el=>el.dataset.action)),['wait','journal','help','restart']);
      assert.equal(await page.locator('#game-water,#game-eat,#game-overnight,[data-action="food-menu"]').count(),0);
      await zone('beach');const before=await state();
      for(const action of ['eat','water','nap','overnight']){
        await page.evaluate(action=>{const el=document.createElement('button');el.dataset.action=action;el.dataset.food='food1';document.body.appendChild(el);el.click();el.remove();},action);
        assert.deepEqual(await state(),before);assert.match(await page.locator('#game-error').textContent(),/家区/);
      }
      await close();await homeRest();await action('[data-action="eat"][data-food="food1"]');assert.equal((await state()).stamina,2);assert.equal((await state()).slot,0);
      await action('[data-action="nap"]');assert.equal((await state()).stamina,3);assert.equal((await state()).slot,1);await close();
    });
    await check('材料食物金钱荣誉都有不同的原创图标，并位于名称上方',async()=>{
      await loadState();const expected=['money','honor',...Object.keys(Sim.ITEMS)];
      assert.equal(await page.locator('#game-resources [data-resource]').count(),expected.length);
      const shapes=[];
      for(const id of expected){
        const cell=page.locator('#game-resources [data-resource="'+id+'"]'),art=cell.locator('svg'),label=cell.locator('.resource-caption');
        assert.equal(await art.getAttribute('data-resource-icon'),id);const a=await art.boundingBox(),b=await label.boundingBox();assert.ok(a.y+a.height<=b.y+1);
        shapes.push(await art.innerHTML());
      }
      assert.equal(new Set(shapes).size,expected.length);await homeRest();
      for(const id of Object.keys(Sim.FOODS))assert.equal(await page.locator('.food-card .item-title [data-resource-icon="'+id+'"]').count(),1);
      await close();await loadState(s=>{s.slot=1;});await zone('dock');assert.equal(await page.locator('.trade-resource .resource-art').count(),Object.keys(Sim.ITEMS).length);await close();
    });
    await check('镜头设置默认收起，可鼠标与键盘展开；滑块仍生效，且不推进经营时间',async()=>{
      await loadState();const before=await state();
      assert.equal(await page.locator('#camera-settings').evaluate(el=>el.open),false);assert.equal(await page.locator('#zoom').isVisible(),false);
      await action('#camera-settings summary');assert.equal(await page.locator('#zoom').isVisible(),true);
      await page.locator('#zoom').focus();await page.keyboard.press('ArrowRight');assert.equal(await page.evaluate(()=>beaconDemo.getState().zoomDistance),1.05);
      await page.keyboard.press('ArrowLeft');assert.equal(await page.evaluate(()=>beaconDemo.getState().zoomDistance),1);
      await page.screenshot({path:path.join(root,'tests','camera-settings-expanded.png')});
      await action('#camera-settings summary');assert.equal(await page.locator('#speed').isVisible(),false);
      const entries=await page.evaluate(()=>beaconDemo.getState().entryCount);await page.keyboard.press('Space');assert.equal(await page.locator('#zoom').isVisible(),true);await page.keyboard.press('Enter');
      assert.equal(await page.locator('#zoom').isVisible(),false);assert.equal(await page.evaluate(()=>beaconDemo.getState().entryCount),entries);assert.deepEqual(await state(),before);
      for(const [width,height]of [[1440,1000],[1024,650],[390,844]]){
        await page.setViewportSize({width,height});const dock=await page.locator('.utility-dock').boundingBox();assert.ok(dock.x>=width/2&&dock.x+dock.width<=width&&dock.y+dock.height<=height);
      }
      await page.setViewportSize({width:1440,height:1000});
    });
    await check('粗圆环按当天船期显示小船，同格多船显示x2，图标不盖住圆心',async()=>{
      await loadState(s=>{s.day=2;s.weather='cloudy';s.schedule=Sim.scheduleFor(2,false);});
      const s=await state();
      for(let slot=0;slot<8;slot++){
        const count=s.schedule.filter(v=>v.slot===slot).length,marker=page.locator('[data-voyage-slot="'+slot+'"]');
        assert.equal(await marker.count(),count?1:0);
        if(count){assert.equal(await marker.getAttribute('data-voyage-count'),String(count));const box=await marker.boundingBox();assert.ok(box.width<34&&box.height<30,'船只图标尺寸超出环段');}
      }
      assert.equal(await page.locator('[data-voyage-slot="5"] .time-voyage-count').textContent(),'x2');
      assert.match(await page.locator('[data-time-segment="0"]').getAttribute('d'),/A 98 98/);assert.match(await page.locator('[data-time-segment="0"]').getAttribute('d'),/A 64 64/);
      await page.screenshot({path:path.join(root,'time-ships-preview.png')});
      await action('[data-action="wait"]');await close();assert.equal(await page.locator('[data-voyage-slot="0"]').evaluate(el=>el.classList.contains('past')),true);
      await loadState();await page.screenshot({path:path.join(root,'gameplay-preview.png')});
    });
    assert.deepEqual(errors,[]);assert.deepEqual(network,[]);
    checks.push('无页面脚本错误、无外部网络请求');
    fs.writeFileSync(path.join(root,'tests','browser-audit.json'),JSON.stringify({date:'2026-12-11',browser:'Chrome headless',checks,errors,network},null,2));
    console.log('完成 '+checks.length+' 项浏览器交互审计。');
  }finally{await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
