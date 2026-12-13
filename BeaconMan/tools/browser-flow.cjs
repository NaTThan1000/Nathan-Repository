// 回归经营功能时仍通过真实启动按钮和原文页进入，不修改游戏存档。
async function enterGame(page){
 await page.waitForFunction(()=>window.beaconGameUI);
 if(!await page.locator('#start-screen').count())return;
 const reduced=await page.evaluate(()=>matchMedia('(prefers-reduced-motion: reduce)').matches);
 if(!reduced)await page.emulateMedia({reducedMotion:'reduce'});
 const phase=await page.locator('#start-screen').getAttribute('data-stage');
 if(phase==='menu')await page.locator('#start-game').click();
 await page.waitForFunction(()=>!document.getElementById('start-screen')||document.getElementById('start-screen').dataset.ready==='true');
 if(await page.locator('#start-screen[data-stage="prologue"]').count())await page.locator('#start-screen').click({position:{x:20,y:20}});
 await page.waitForFunction(()=>!beaconGameUI.getState().startup);
 if(!reduced)await page.emulateMedia({reducedMotion:'no-preference'});
}
async function clickUI(page,selector){
 const target=page.locator(selector).first(),scene=await target.evaluate(el=>!!el.closest('.area-label,.zone-label'));
 await target.click();if(scene)await page.waitForFunction(()=>!beaconWorld.getState().navigation&&!beaconWorld.getState().transitioning,null,{timeout:20000});
}
module.exports={enterGame,clickUI};
