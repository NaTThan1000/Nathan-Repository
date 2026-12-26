const assert=require('node:assert/strict'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('../tools/runtime-deps.cjs').runtimeDependency('playwright');
(async()=>{
 const browser=await chromium.launch({headless:true,channel:'chrome'});
 try{
  for(const file of ['turnbased-shoot-demo-pack','custom-arena']){
   const page=await browser.newPage({viewport:{width:1280,height:940}}),errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.goto(pathToFileURL(path.resolve(__dirname,'../'+file+'.html')).href);
   if(file==='custom-arena'){
    await page.waitForSelector('#arena-start:enabled');await page.click('#arena-start');
   }else{
    await page.waitForFunction(()=>rtRunState()&&MONSTER_DB.step_v5_fighter);await page.click('#btn-start-game');
   }
   let inspected=0;
   for(const width of [1280,740,480]){
    await page.setViewportSize({width,height:940});await page.waitForTimeout(140);
    await page.locator('#game').scrollIntoViewIfNeeded();
    inspected+=await page.evaluate(()=>{
     const check=(v,s)=>{if(!v)throw Error(s);};
     const inspect=(el,where)=>{
      const b=el.getBoundingClientRect();
      check(el.scrollWidth<=el.clientWidth+1,where+' 文本横向溢出');
      check(el.scrollHeight<=el.clientHeight+1,where+' 文本纵向截断');
      check(b.left>=-1&&b.right<=innerWidth+1,where+' 超出屏幕左右边缘');
      check(b.top>=-1&&b.bottom<=innerHeight+1,where+' 超出屏幕上下边缘');
     };
     const ids=Object.keys(ITEMS_DB);
     monsters.length=0;itemsOnGround=[];let count=0;
     for(const id of ids){
      for(const [col,row] of [[0,0],[COLS-1,0],[0,ROWS-1],[COLS-1,ROWS-1]]){
       const p=gridToPixel(col,row);
       Object.assign(player,{col:col?col-1:1,row,px:p.x,py:p.y});
       itemsOnGround=[{id:++itemIdCounter,cfgId:id,col,row,px:p.x,py:p.y}];
       _tooltipKey='';updateItemTooltip();
       const el=document.getElementById('item-tooltip');
       check(el.classList.contains('show'),'地面说明出现 '+id);
       inspect(el,'地面 '+id);
       const board=canvas.getBoundingClientRect(),b=el.getBoundingClientRect();
       check(b.left>=board.left-1&&b.right<=board.right+1&&b.top>=Math.max(0,board.top)-1&&b.bottom<=Math.min(innerHeight,board.bottom)+1,'地面说明保持在可见棋盘内 '+id);
       count++;
      }
     }
     itemsOnGround=[];updateItemTooltip();
     playerInventory=ids;updateItemBar();
     const slots=[...document.querySelectorAll('#item-bar .item-slot')];
     for(const slot of slots){
      slot.scrollIntoView({block:'center'});
      slot.dispatchEvent(new MouseEvent('mouseenter'));
      const tooltip=slot.querySelector('.item-tooltip');
      inspect(tooltip,'背包 '+tooltip.textContent);
      slot.dispatchEvent(new MouseEvent('mouseleave'));
      count++;
     }
     window.scrollTo(0,0);
     const first=slots[0];first.focus();
     check(first.querySelector('.item-tooltip').style.display==='block','键盘聚焦显示说明');
     first.blur();
     return count;
    });
   }
   assert.deepEqual(errors,[]);
   console.log('PASS '+file+' 全部道具的地面四角、背包、键盘说明及三档屏宽，共 '+inspected+' 项布局检查');
   await page.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
