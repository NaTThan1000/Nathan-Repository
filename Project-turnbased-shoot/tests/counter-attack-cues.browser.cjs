const assert=require('node:assert/strict'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('../tools/runtime-deps.cjs').runtimeDependency('playwright');
(async()=>{
 const browser=await chromium.launch({headless:true,channel:'chrome'});
 try{
  for(const file of ['turnbased-shoot-demo-pack','custom-arena']){
   const page=await browser.newPage(),errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.goto(pathToFileURL(path.resolve(__dirname,'../'+file+'.html')).href);
   await page.waitForFunction(()=>MONSTER_DB.step_v5_fixed);
   await page.click(file==='custom-arena'?'#arena-start':'#btn-start-game');
   await page.evaluate(()=>{
    const check=(v,msg)=>{if(!v)throw Error(msg);};
    monsters=[];bombs=[];itemsOnGround=[];resourcesOnGround=[];singleStepReset();
    for(let col=0;col<COLS;col++)for(let row=0;row<ROWS;row++)currentRoomGrid[col][row]=TILE.FLOOR;
    initTileData();Object.assign(player,{col:5,row:3,...gridToPixel(5,3),targetPx:null,targetPy:null});
    function spawn(kind,col,row=3){
     stepSpawnOriginal('step_v5_'+kind,['地面'],null,{col,row});
     const m=monsters.at(-1);m.hp=m.maxHp=100;return m;
    }
    const left=spawn('fighter',3),right=spawn('small_mobile',7);
    SINGLE_STEP.plans.set(left.id,counterV5Attack(left,player));
    SINGLE_STEP.plans.set(right.id,counterV5Attack(right,player));
    const plans=[...SINGLE_STEP.plans.values()];
    check(plans[0].cells.length===2&&plans[1].cells.length===3,'左2格右3格');
    check(plans.every(p=>p.cells.some(c=>c.col===4&&c.row===3)),'空格同时被两路覆盖');
    const a=counterCueGeometry(left,plans[0].cells,plans[0]),b=counterCueGeometry(right,plans[1].cells,plans[1]);
    check(a.area.length===3&&b.area.length===4,'外框包含各自发射者格');
    check(Math.max(...a.area.map(c=>c.col))===5&&Math.min(...b.area.map(c=>c.col))===4,'终点为角色格右边和左侧空格左边');
    for(const [g,end] of [[a,cellRect(5,3).xR],[b,cellRect(4,3).xL]]){
     const paths=counterCueRailPaths(g.contours[0],g);
     const points=paths.map(p=>counterCuePathPoint(p,1));
     check(points.every(p=>p.x===end)&&points[0].y===points[1].y,'两边高光在实际终点合拢');
    }
    const state=()=>JSON.stringify([SINGLE_STEP.step,player,monsters,SINGLE_STEP.plans.size,COUNTER_STEP.bullets]);
    const saved=state(),clock=performance.now;
    function frame(now,draw=counterDrawCues){
     performance.now=()=>now;ctx.clearRect(0,0,GAME_W,GAME_H);
     // 在不透明底色上比对，避免半透明光晕反预乘带来的低alpha色值误差。
     ctx.save();ctx.fillStyle='#101b22';ctx.fillRect(0,0,GAME_W,GAME_H);ctx.restore();
     draw(now);return canvas.toDataURL();
    }
    try{
     const paint=now=>counterDrawParry({col:4,row:3},[{dx:1,dy:0}],now,a);
     check(frame(310,paint)!==frame(490,paint),'箭头从源格向前扫过');
     check(frame(750,paint)===frame(950,paint),'周期空档不再连续铺纹理');
     const combined=now=>{paint(now);counterDrawCueRails(a,now);};
     frame(310,combined);const first=ctx.getImageData(0,0,canvas.width,canvas.height).data;
     frame(1310,combined);const second=ctx.getImageData(0,0,canvas.width,canvas.height).data;
     let difference=0,total=0;
     for(let i=0;i<first.length;i++){const delta=Math.abs(first[i]-second[i]);difference=Math.max(difference,delta);total+=delta;}
     check(difference<=4&&total/first.length<.01,'箭头和边线每秒同周期，允许GPU边缘抗锯齿误差，像素最大差 '+difference);
     const available=frame(310);COUNTER_STEP.parryWait=4;
     check(available!==frame(310),'招架恢复期间两类效果降低亮度');COUNTER_STEP.parryWait=0;
     check(state()===saved,'绘制不推进或改变战斗状态');
     const short={col:4,row:3,size:1},one=[{col:5,row:3}],g=counterCueGeometry(short,one,{dir:{dx:1,dy:0}});
     check(g.area.length===2,'一格攻击从发射者格起流');
     const disconnected=counterCueGeometry(left,[{col:6,row:1},{col:8,row:2}],{stage:'lob',dir:{dx:1,dy:0}});
     check(disconnected.area.length===2&&disconnected.contours.length===2,'离散抛射不制造连接范围');
     // 实际预告入口必须将相邻、贴近发射者和离散的抛射落点都拆成单格。
     const lob={type:'boss-phase',stage:'lob',hit:true,dir:{dx:1,dy:0},
      cells:[{col:4,row:3},{col:5,row:3},{col:5,row:4},{col:8,row:2}]};
     const collect=[],originalRail=counterDrawCueRails,originalParry=counterDrawParry,arrows=[];
     const savedPlan=SINGLE_STEP.plans.get(left.id),savedRight=SINGLE_STEP.plans.get(right.id);
     try{
      SINGLE_STEP.plans.set(left.id,lob);SINGLE_STEP.plans.delete(right.id);
      counterDrawCueRails=(g,...args)=>{collect.push(g);return originalRail(g,...args);};
      counterDrawParry=(cell,dirs,now,g)=>{arrows.push({cell,g});return originalParry(cell,dirs,now,g);};
      frame(310);
     }finally{
      counterDrawCueRails=originalRail;counterDrawParry=originalParry;
      SINGLE_STEP.plans.set(left.id,savedPlan);SINGLE_STEP.plans.set(right.id,savedRight);
     }
     check(collect.length===lob.cells.length&&arrows.length===lob.cells.length,'每个抛射落点分别绘制箭头和边框');
     for(const {cell,g} of arrows){
      check(g.area.length===1&&g.contours.length===1,'相邻抛射不合并且不包含发射者格');
      const q=cellRect(cell.col,cell.row),bounds=g.bounds({x:1,y:0});
      check(bounds.min===q.xL&&bounds.max===q.xR,'箭头流动起止严格局限本格');
      const box=g.contours[0];
      check(Math.min(...box.map(p=>p.x))===q.xL&&Math.max(...box.map(p=>p.x))===q.xR&&
       Math.min(...box.map(p=>p.y))===q.yT&&Math.max(...box.map(p=>p.y))===q.yB,'每个落点保留完整单格边框');
     }
     const wide=counterCueGeometry(left,counterV5Shape(left,{dx:1,dy:0},'wide'),{dir:{dx:1,dy:0}});
     check(wide.cells.length===6&&wide.contours.length===1,'宽斩保留3+3真实轮廓');
     const ring=counterCueContours([{col:1,row:1},{col:2,row:2}]);
     check(ring.length===2,'对角相触的轮廓分开');
     for(const [stage,cells,to] of [
      ['slam',[{col:4,row:2},{col:5,row:2},{col:4,row:3},{col:5,row:3}],{col:4,row:2}],
      ['diagonal',[{col:4,row:2},{col:5,row:3}],null]
     ]){
      const p={type:'boss-phase',stage,cells,to,path:cells,dir:{dCol:1,dRow:1},hit:true};
      SINGLE_STEP.plans.set(left.id,p);frame(310);frame(710);
      check(counterCueGeometry(left,cells,p).cells.length===cells.length,'Boss实际范围 '+stage);
     }
    }finally{performance.now=clock;}
   });
   assert.deepEqual(errors,[]);await page.close();
   console.log('PASS '+file+' 攻击扫光周期、2/3格重叠与终点、短招、宽斩、离散落点、Boss及绘制只读');
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
