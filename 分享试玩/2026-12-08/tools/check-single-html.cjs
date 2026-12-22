const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const {chromium}=require('../../../Project-turnbased-shoot/tools/runtime-deps.cjs').runtimeDependency('playwright');
(async()=>{
 const isolated=fs.mkdtempSync(path.join(os.tmpdir(),'playroom-single-file-')),file=path.join(isolated,'游戏试玩站.html');
 fs.copyFileSync(path.resolve(__dirname,'../作品集.html'),file);
 assert.equal(fs.readdirSync(isolated).length,1);
 const browser=await chromium.launch({headless:true,channel:'chrome',args:['--mute-audio']});
 const report=[];
 try{
  const context=await browser.newContext({offline:true,viewport:{width:1440,height:960},reducedMotion:'reduce'}),page=await context.newPage(),errors=[],external=[],localDependencies=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/^https?:/.test(r.url()))external.push(r.url());else if(r.url().startsWith('file:')&&r.url()!==pathToFileURL(file).href)localDependencies.push(r.url());});
  await page.goto(pathToFileURL(file).href,{waitUntil:'load'});
  for(const slug of ['shoot','tarot','beaconman']){
   await page.locator('[data-game="'+slug+'"]').click();
   const frameLocator=page.frameLocator('#playroom-frame');
   let detail;
   if(slug==='shoot'){
    await frameLocator.locator('#rt-mode').waitFor();
    const frame=page.frames().find(f=>f.url()==='about:srcdoc');
    await frame.waitForFunction(()=>typeof currentFloor!=='undefined'&&currentFloor);
    await frameLocator.locator('#rt-mode').selectOption('counter');await frameLocator.locator('#btn-start-game').click();
    const before=await frame.evaluate(()=>({col:player.col,row:player.row}));
    await page.keyboard.press('d');await page.keyboard.press('s');await page.keyboard.press('ArrowUp');
    detail=await frame.evaluate(()=>({col:player.col,row:player.row,counter:COUNTER_STEP.enabled}));
    assert.ok(detail.counter&&(before.col!==detail.col||before.row!==detail.row),'Shoot键盘输入未生效');
   }else if(slug==='tarot'){
    await frameLocator.locator('#app button').first().waitFor();
    const frame=page.frames().find(f=>f.url()==='about:srcdoc');
    detail={initialized:await frame.evaluate(()=>!!game&&game.totalActions===0),buttons:await frameLocator.locator('#app button').count()};
    assert.ok(detail.initialized);await frameLocator.locator('button.btn-deck-view').first().click();
   }else{
    await frameLocator.locator('#start-game').click();
    const frame=page.frames().find(f=>f.url()==='about:srcdoc');
    await frame.waitForFunction(()=>document.getElementById('start-screen')?.dataset.ready==='true');
    await frameLocator.locator('.start-story').click();await frame.waitForFunction(()=>!document.getElementById('start-screen'));
    detail=await frameLocator.locator('#scene').evaluate(el=>({width:el.width,height:el.height}));assert.ok(detail.width&&detail.height);
   }
   const embedded=await page.locator('#playroom-frame').getAttribute('srcdoc');
   const source={shoot:'../../../Project-turnbased-shoot/turnbased-shoot-demo-pack.html',tarot:'../../../tarot-battle-project/tarot-battle.html',beaconman:'../../../BeaconMan/release/守塔人-试玩版.html'}[slug];
   const digest=s=>crypto.createHash('sha256').update(s).digest('hex');
   assert.equal(digest(embedded),digest(fs.readFileSync(path.resolve(__dirname,source))),'游戏内嵌内容与当前源包不同');
   report.push({game:slug,sourceSha256:digest(embedded),detail});
   await page.click('#playroom-back');await page.locator('#playroom-home').waitFor({state:'visible'});
  }
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);assert.deepEqual(localDependencies,[]);
  // 返回首页后再次启动，确认切换不会遗留前一个游戏的输入与状态。
  await page.click('[data-game="shoot"]');await page.frameLocator('#playroom-frame').locator('#rt-mode').waitFor();
  assert.deepEqual(errors,[]);
  const result={passed:true,isolatedFileCount:1,offline:true,externalRequests:external.length,otherLocalFiles:localDependencies.length,scriptErrors:errors,report};
  fs.writeFileSync(path.join(__dirname,'单文件离线验证.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result,null,2));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
