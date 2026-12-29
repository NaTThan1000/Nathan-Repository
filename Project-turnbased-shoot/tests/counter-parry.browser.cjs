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
    const check=(v,s)=>{if(!v)throw Error(s);};
    function spawn(kind,col,row){
     stepSpawnOriginal('step_v5_'+kind,['地面'],null,{col,row});
     const m=monsters.at(-1);m.hp=m.maxHp=100;return m;
    }
    function scene(kind,col,row=3){
     monsters=[];itemsOnGround=[];resourcesOnGround=[];bombs=[];playerInventory=[];
     arenaResetEffects();recalcAllStats();playerStats.hp=3;gameOver=false;
     for(let c=0;c<COLS;c++)for(let r=0;r<ROWS;r++)currentRoomGrid[c][r]=TILE.FLOOR;
     initTileData();Object.assign(player,{col:5,row:3,...gridToPixel(5,3),targetPx:null,targetPy:null,invincibleSteps:0});
     const m=spawn(kind,col,row);singleStepReset();return m;
    }
    const move=dir=>check(singleStepAct('move',dir),'移动 '+dir);
    const shoot=dir=>check(singleStepAct('shoot',dir),'射击 '+dir);
    const plan=m=>SINGLE_STEP.plans.get(m.id);
    const incoming=(col=4)=>COUNTER_STEP.bullets.push({id:-9,v5:true,col,row:3,dir:{dx:1,dy:0}});
    function status(){
     const labels=[],strokes=[],text=ctx.fillText,stroke=ctx.stroke,draw=counterDrawParryStatus;
     let calls=0,inside=false;
     try{
      ctx.fillText=function(label,...args){if(inside)labels.push(String(label));return text.call(this,label,...args);};
      ctx.stroke=function(...args){if(inside)strokes.push({color:this.strokeStyle,blur:this.shadowBlur});return stroke.apply(this,args);};
      counterDrawParryStatus=function(now){calls++;inside=true;try{return draw(now);}finally{inside=false;}};
      render();
     }finally{ctx.fillText=text;ctx.stroke=stroke;counterDrawParryStatus=draw;}
     return {labels,ready:strokes.some(s=>s.color==='#ffd447'&&s.blur===4),calls};
    }
    let m=scene('fighter',4);
    check(status().ready&&status().calls===1,'招架可用时真实渲染显示黄色发光框');
    move('left');
    check(COUNTER_STEP.parryWait===4&&arenaEffects.turn===1&&m.hp===99,'消耗1次与1回合');
    check(status().labels.includes('4')&&!status().ready,'招架后沙漏显示4且发光框消失');
    const living=monsters;
    monsters=[];
    check(!status().labels.length&&!status().ready&&COUNTER_STEP.parryWait===4,'空场隐藏沙漏，保留冷却进度');
    monsters=living;
    check(status().labels.includes('4'),'下一波有存活怪物时重新显示');
    SINGLE_STEP.bonus=1;shoot('up');
    check(COUNTER_STEP.parryWait===4&&status().labels.includes('4'),'白色行动不减少沙漏倒计时');
    for(let i=3;i>=0;i--){
     shoot('up');
     check(COUNTER_STEP.parryWait===i,'招架恢复 '+i);
     const drawn=status();
     check(i?drawn.labels.includes(String(i))&&!drawn.ready:drawn.ready,'倒计时绘制和恢复发光 '+i);
    }
    m=scene('fighter',4);COUNTER_STEP.parryWait=1;move('left');
    check(playerStats.hp<3&&m.hp===100&&COUNTER_STEP.parryWait===0,'耗尽时仍按原挤怪处理，本回合后恢复');
    // 同样贴身，直斩可横移留次数，重击横移仍在第二条攻击线上。
    for(const shape of ['parry','wide']){
     for(const choice of ['left','up']){
      m=scene('elite_fighter',4);
      const p=plan(m);
      SINGLE_STEP.plans.set(m.id,{...p,shape,counter:shape==='parry'?'parry':'melee',cells:counterV5Shape(m,p.dir,shape)});
      move(choice);
      if(choice==='left')check(m.hp===99&&m.col===3&&playerStats.hp===3&&COUNTER_STEP.parryWait===4,'贴身两招均可招架');
      else check(!COUNTER_STEP.parryWait&&playerStats.hp===(shape==='wide'?2:3),'贴身横移是否保血 '+shape);
     }
     m=scene('elite_fighter',3);
     const p=plan(m);
     SINGLE_STEP.plans.set(m.id,{...p,shape,counter:shape==='parry'?'parry':'melee',cells:counterV5Shape(m,p.dir,shape)});
     move('right');shoot('left');
     check(!COUNTER_STEP.parryWait&&playerStats.hp===3&&m.hp===99,'两格后撤可保留招架并开枪 '+shape);
    }
    // 白框与奖励统一使用本段最远格，覆盖四个方向以及减速、受阻。
    for(const [col,row,escape]of [[2,3,'up'],[8,3,'up'],[5,0,'left'],[5,6,'left']]){
     m=scene('charger',col,row);
     const p=plan(m),frames=[],draw=counterDrawDodge;
     try{counterDrawDodge=(cell)=>frames.push(stepBossKey(cell));counterDrawCues(performance.now());}
     finally{counterDrawDodge=draw;}
     check(frames.length===1&&frames[0]===stepBossKey(p.cells.at(-1)),'仅最远格真实绘制白框');
     check(!counterLaserFirst(m,p,p.cells[0]),'最近格取消白框资格');
     move(escape);check(SINGLE_STEP.bonus===2&&playerStats.hp===3,'四向最远格精准闪避');
    }
    for(const col of [3,4]){
     m=scene('charger',col);move('up');
     check(!SINGLE_STEP.bonus&&playerStats.hp===3,'中间格和最近格移动只躲避');
    }
    m=scene('charger',3);counterFrontalHit(m,{dx:-1,dy:0});
    check(plan(m).cells.length===2&&counterLaserFirst(m,plan(m),player),'减速后白框随两格范围移到最远格');
    move('up');check(SINGLE_STEP.bonus===2&&m.col===5,'减速最远格闪避实际结算');
    m=scene('charger',4);currentRoomGrid[6][3]=TILE.ROCK;
    SINGLE_STEP.plans.set(m.id,{...plan(m),cells:counterPath(m,plan(m).dir,true)});
    check(plan(m).cells.length===1&&counterLaserFirst(m,plan(m),player),'障碍截到一格，该格就是最远格');
    move('up');check(SINGLE_STEP.bonus===2,'截短范围的末格闪避');
    // 同一段结束后下一段使用新的最远格。
    m=scene('charger',2);
    COUNTER_STEP.bullets.push({id:-9,v5:true,col:6,row:3,dir:{dx:-1,dy:0}});
    move('up');
    check(m.col===5&&SINGLE_STEP.bonus===4&&arenaEffects.turn===1,'侧闪后冲锋继续');
    for(const dir of ['right','right','right','down'])move(dir);
    check(m.col===5&&player.col===8&&player.row===3&&!SINGLE_STEP.bonus&&arenaEffects.turn===1,'四步到达下一段最远格');
    move('up');
    check(m.col===8&&SINGLE_STEP.bonus===2&&arenaEffects.turn===2,'同一次冲锋在新一段可再次精准闪避');
    m=scene('charger',4);move('left');
    check(player.col===4&&m.col===3&&plan(m).type==='recover'&&m.hp===99&&!SINGLE_STEP.bonus,'迎击终止普通冲锋且不同时奖励');
    m=scene('small_mobile',2);move('left');
    check(playerStats.hp===3&&m.hp===99&&player.col===4&&m.col===2,'瞬发射线反伤');
    m=scene('fixed',2);move('left');
    check(!COUNTER_STEP.bullets.length&&m.hp===99,'飞弹首发招架');
    m=scene('fighter',0);incoming();move('left');
    check(m.hp===99&&!COUNTER_STEP.bullets.length,'失去发射者的飞弹可沿原路远距反弹');
    m=scene('fighter',0);currentRoomGrid[2][3]=TILE.ROCK;initTileData();incoming();move('left');
    check(m.hp===100&&!COUNTER_STEP.bullets.length,'反弹被障碍截断');
    m=scene('fighter',3);incoming();move('left');
    check(m.hp===98&&m.col===3&&player.col===4&&COUNTER_STEP.parryWait===4,'近战与同向飞弹同时反伤，只推进一次');
    for(const action of ['jump','slam']){
     m=scene('boss_jumper_i',8);
     const to={col:5,row:3},cells=singleStepFootprint(m,to.col,to.row);
     const p={type:'boss-phase',stage:action,hit:true,to,cells,sequence:{action,index:0,phases:[{}, {stage:'recover'}]}};
     m.jumperVanished=action==='slam';SINGLE_STEP.plans.set(m.id,p);
     check(counterIncoming(m,p,player).length===2,'落地内格允许两个方向');
     move('right');
     check(m.col===5&&m.row===3&&m.hp===99&&playerStats.hp===3&&player.col===4&&player.row===3&&plan(m).stage==='recover','落地招架 '+action+JSON.stringify([m.col,m.row,m.hp,m.aiType,playerStats.hp,player.col,player.row,plan(m)?.stage,COLS]));
    }
    m=scene('duke_fly',3,1);m._diagDir={dCol:1,dRow:1};
    const dash=stepBossSequence(m,'move');SINGLE_STEP.plans.set(m.id,dash);
    check(counterIncoming(m,dash,player).length===2&&counterLaserFirst(m,dash,player),'斜冲第一段双方向与白框');
    move('left');
    check(playerStats.hp===3&&m.hp===99&&m.col===5&&m.row===3&&!isInMonsterFootprint(m,player.col,player.row),'飞行Boss完成两段移动');
    m=scene('boss_jumper_i',2,3);
    const throwPlan=stepBossSequence(m,'shot');
    throwPlan.cells=[{col:5,row:3}];SINGLE_STEP.plans.set(m.id,throwPlan);
    move('left');check(m.hp===99&&playerStats.hp===3&&m.col===2&&!SINGLE_STEP.bonus,'抛射沿长轴可招架，Boss不被推');
    m=scene('duke_fly',2,3);SINGLE_STEP.plans.set(m.id,stepBossSequence(m,'shot'));
    move('left');check(m.col===2&&playerStats.hp===3&&m.hp===99,'光束招架不推动Boss');
   });
   assert.deepEqual(errors,[]);await page.close();console.log('PASS '+file+' 招架次数、同向反弹、耗尽、落地与斜冲');
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
