// 每次有效行动推进预告，动画只改变亮度。
function counterDrawWave(now){
 if(!rtRunActive())return;
 for(const entry of rtRunState()?.pending||[]){
  if(!entry.cell)continue;
  const q=cellRect(entry.cell.col,entry.cell.row);
  ctx.save();
  ctx.translate(q.cx,q.cy);
  const side=CELL-3;
  if(entry.warning===2){
   ctx.fillStyle='rgba(255,48,55,.16)';
   ctx.setLineDash([CELL/6,CELL/10]);
   ctx.lineDashOffset=-now/100;
  }else{
   ctx.fillStyle='rgba(229,25,45,.66)';
  }
  ctx.fillRect(-side/2,-side/2,side,side);
  ctx.lineWidth=1.6;ctx.strokeStyle='#ff6262';
  ctx.strokeRect(-side/2,-side/2,side,side);
  if(entry.warning!==2){
   ctx.globalAlpha=.45+.55*Math.sin(now/135)**2;
   ctx.scale(CELL/32,CELL/32);
   ctx.fillStyle='#fff2d6';
   ctx.beginPath();ctx.ellipse(0,-2,9.5,8.5,0,0,Math.PI*2);ctx.fill();
   ctx.fillRect(-6,3,12,6);
   ctx.fillStyle='#581326';
   for(const x of [-4,4]){
    ctx.beginPath();ctx.arc(x,-2,2.8,0,Math.PI*2);ctx.fill();
    ctx.fillRect(x/2-.65,6,1.3,3);
   }
   ctx.beginPath();ctx.moveTo(0,1);ctx.lineTo(-1.7,4);ctx.lineTo(1.7,4);ctx.fill();
  }
  ctx.restore();
 }
}
function counterDrawLanding(cell,age){
 if(age<0||age>460)return;
 const q=cellRect(cell.col,cell.row),t=age/460;
 ctx.save();ctx.translate(q.cx,q.cy);
 ctx.globalAlpha=(1-t)**2;
 const light=ctx.createLinearGradient(0,-CELL*2,0,0);
 light.addColorStop(0,'rgba(255,65,72,0)');light.addColorStop(1,'#ffde9f');
 ctx.fillStyle=light;
 ctx.fillRect(-CELL*.33,-CELL*2,CELL*.66,CELL*2.25);
 ctx.strokeStyle='#ff9365';ctx.lineWidth=2;
 ctx.beginPath();ctx.ellipse(0,CELL*.25,CELL*(.23+.63*t),CELL*(.09+.28*t),0,0,Math.PI*2);ctx.stroke();
 ctx.fillStyle='#fff5c8';
 for(let i=0;i<8;i++){
  const angle=i*Math.PI/4;
  ctx.fillRect(Math.cos(angle)*CELL*(.21+.52*t)-1,CELL*(.2+.25*Math.sin(angle)-.6*t),2,3);
 }
 ctx.restore();
}

// 单步反制的提示与命中反馈。所有格子都使用棋盘坐标，在当前画面内绘制。
function counterDrawDodge(cell,now){
 const q=cellRect(cell.col,cell.row),t=now%850/850;
 // 沿用旧版白框先快速扩散、再收回的曲线，固定内框指明起步格。
 const pulse=t<.3?1-(1-t/.3)**3:(1-(t-.3)/.7)**2;
 const expand=-4+(CELL*.65+4)*pulse;
 ctx.save();
 ctx.strokeStyle='#fff';ctx.lineWidth=1.35;ctx.shadowColor='#fff';ctx.shadowBlur=5;
 ctx.globalAlpha=.55+.45*Math.sin(t*3*Math.PI)**2;
 ctx.strokeRect(q.xL+4,q.yT+4,q.w-8,q.h-8);
 ctx.globalAlpha=.95;ctx.lineWidth=1.4;ctx.shadowBlur=7;
 ctx.strokeRect(q.xL-expand,q.yT-expand,q.w+expand*2,q.h+expand*2);
 ctx.restore();
}

function counterDrawParry(cell,dirs,now){
 const q=cellRect(cell.col,cell.row),spacing=CELL/3,half=CELL/2;
 const sum=dirs.reduce((v,d)=>({dx:v.dx+d.dx,dy:v.dy+d.dy}),{dx:0,dy:0});
 const adjacent=dirs.length===2&&sum.dx!==0&&sum.dy!==0;
 const opposite=dirs.length===2&&!sum.dx&&!sum.dy;
 const four=dirs.length===4;
 const available=!COUNTER_STEP.parryWait;
 ctx.save();ctx.translate(q.cx,q.cy);
 // 先裁切棋盘方格，再旋转纹理，斜向也能覆盖两个侧角。
 ctx.beginPath();ctx.rect(-q.w/2,-q.h/2,q.w,q.h);ctx.clip();
 for(const d of adjacent?[sum]:dirs){
  ctx.save();ctx.rotate(Math.atan2(d.dy,d.dx));
  // 每道攻击内部组合方向。分界线仅作裁切，不绘制。
  if(opposite||four){
   ctx.beginPath();
   if(four){ctx.moveTo(half,-half);ctx.lineTo(half,half);ctx.lineTo(0,0);ctx.closePath();}
   else ctx.rect(0,-half,half,CELL);
   ctx.clip();
  }
  const width=adjacent?CELL*Math.SQRT2/2+1:half,extent=adjacent?4:2;
  ctx.globalAlpha=available?.6:.32;
  // 斜向纹理从格外生成，全部方向沿用340毫秒的连续流动节奏。
  for(let i=-extent;i<=extent;i++){
   const x=(i+now%340/340)*spacing;
   ctx.beginPath();ctx.moveTo(x-2.6,-width);ctx.lineTo(x+1,-width);
   ctx.lineTo(x+5,0);ctx.lineTo(x+1,width);ctx.lineTo(x-2.6,width);ctx.lineTo(x+1.4,0);ctx.closePath();
   ctx.strokeStyle=available?'#9a4a0d':'#7b2626';ctx.lineWidth=1.3;ctx.stroke();
   ctx.fillStyle=available?'#fff2a1':'#ff796b';ctx.fill();
  }
  ctx.restore();
 }
 ctx.restore();
}

// 招架资源固定贴近角色显示，置于预告和冻结场上层。
function counterDrawParryStatus(now){
 if(!COUNTER_STEP.enabled||!gameStarted||gameOver||worldMapOpen||playerStats.hp<=0||
    COUNTER_STEP.parryWait>0&&!hasMonstersAlive())return;
 ctx.save();
 if(COUNTER_STEP.parryWait>0){
  const q=cellRect(player.col,player.row);
  ctx.translate(q.xR-13.5,q.yB-8);
  ctx.scale(.5,.5);
  ctx.fillStyle='rgba(20,17,10,.94)';
  ctx.beginPath();ctx.roundRect(0,0,26,15,3);ctx.fill();
  ctx.strokeStyle='#ffdf82';ctx.fillStyle='#ffe9a3';ctx.lineWidth=1.3;
  // 沙漏的上下沿、收腰轮廓和下半部积沙。
  ctx.beginPath();ctx.moveTo(3,3);ctx.lineTo(11,3);ctx.moveTo(3,12);ctx.lineTo(11,12);
  ctx.moveTo(4,3);ctx.lineTo(4,5);ctx.lineTo(9.5,10);ctx.lineTo(9.5,12);
  ctx.moveTo(10,3);ctx.lineTo(10,5);ctx.lineTo(4.5,10);ctx.lineTo(4.5,12);ctx.stroke();
  ctx.beginPath();ctx.moveTo(7,8.5);ctx.lineTo(9.5,11);ctx.lineTo(4.5,11);ctx.closePath();ctx.fill();
  ctx.font='bold 12px "Microsoft YaHei UI",sans-serif';
  ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(String(COUNTER_STEP.parryWait),18.5,8);
 }else{
  const q=cellRect(player.col,player.row),pulse=.8+.2*Math.sin(now/260)**2;
  ctx.strokeStyle='#ffd447';ctx.shadowColor='#ffc400';ctx.shadowBlur=4;
  ctx.globalAlpha=pulse;ctx.lineWidth=1.2;
  ctx.beginPath();ctx.rect(q.xL,q.yT,q.w,q.h);ctx.stroke();
  ctx.shadowBlur=0;ctx.globalAlpha=.65;ctx.lineWidth=.55;ctx.strokeStyle='#fff1a2';ctx.stroke();
 }
 ctx.restore();
}

function counterDrawCues(now){
 const arrows=new Map(),frames=new Map();
 function mark(c,dirs,white){
  if(isWall(c.col,c.row)||isMonsterAt(c.col,c.row))return;
  const key=stepBossKey(c);
  if(white)frames.set(key,c);
  const directions=[...new Map(dirs.map(d=>[d.dx+','+d.dy,d])).values()];
  const signature=directions.map(d=>d.dx+','+d.dy).sort().join('/');
  if(directions.length)arrows.set(key+':'+signature,{c,dirs:directions});
 }
 for(const b of COUNTER_STEP.bullets){
  if(now<b.showAt)continue;
  counterPath(b,b.dir).forEach((c,i)=>mark(c,[b.dir],!i&&!b._counterDodgeClaimed));
 }
 for(const m of monsters){
  if(m._visualPath?.length)continue;
  const p=singleStepAttackPreview(m);
  if(!p)continue;
  for(const c of p.cells)mark(c,counterIncoming(m,p,c),!p._counterDodgeClaimed&&counterLaserFirst(m,p,c));
 }
 for(const {c,dirs} of arrows.values())counterDrawParry(c,dirs,now);
 for(const c of frames.values())counterDrawDodge(c,now);
}

// 结算已生成下一步计划，保留这次实际出手的格子，直到动画经过。
function counterFlashCell(cell,at,yellow=false){
 stepVisualEvents.push({type:'counter-cell',cell,at,yellow});
}
function counterFlashRay(shot,cells){
 const vx=shot.to.x-shot.from.x,vy=shot.to.y-shot.from.y;
 const length2=vx*vx+vy*vy;
 if(!length2)return;
 for(const cell of cells){
  const q=gridToPixel(cell.col,cell.row);
  const t=((q.x-shot.from.x)*vx+(q.y-shot.from.y)*vy)/length2;
  // 弹头进入方格时点亮，经过中心时仍保持高亮。
  if(t>0&&t<=1)counterFlashCell(cell,shot.start+shot.travel*(t-CELL/2/Math.sqrt(length2)));
 }
}
function counterRecordAttack(m,plan,firstShot,firstMove){
 if(plan.guardDir)return;
 // 首发和续飞共用 counterFly，按实际停弹点截断。
 if(plan.counter==='projectile')return;
 if(plan.stage==='lob'||plan.stage==='beam'){
  for(const shot of SINGLE_STEP.shots.slice(firstShot)){
   if(plan.stage==='lob')counterFlashCell(pixelToGrid(shot.to.x,shot.to.y),shot.start+shot.travel);
   else counterFlashRay(shot,plan.cells.filter(c=>{
    const p=gridToPixel(c.col,c.row);
    return plan.dir.dx?p.y===shot.from.y:p.x===shot.from.x;
   }));
  }
  return;
 }
 if(plan.type==='charge'||plan.stage==='diagonal'){
  for(const dest of (m._visualPath||[]).slice(firstMove)){
   stepVisualEvents.push({type:'counter-move',m,dest,at:performance.now(),cells:singleStepFootprint(m,dest.col,dest.row)});
  }
  return;
 }
 if(plan.stage==='jump'||plan.stage==='slam'){
  if(m.jumpAnimTimer>0&&m.jumpTo&&stepVariantCellMatches(m.jumpTo,plan.to)){
   for(const c of plan.cells)counterFlashCell(c,m._stepAction.at+(plan.stage==='jump'?400:0));
  }
  return;
 }
 // 瞬发激光和范围近战的覆盖格在同一刻生效。
 const shot=SINGLE_STEP.shots[firstShot];
 for(const c of plan.cells)counterFlashCell(c,shot?.start??m._stepAction.at);
}

function counterDrawImpactCell(c,age,yellow){
 if(age>=112)return;
 const q=cellRect(c.col,c.row);
 if(age<0){
  if(!yellow)scrapDraw('redGrid',q.xL,q.yT,q.w,q.h,.55);
  return;
 }
 ctx.save();
 ctx.globalAlpha=Math.min(1,(112-age)/75)**1.4;
 ctx.shadowColor=ctx.fillStyle=yellow?'#ffab00':'#ff1335';ctx.shadowBlur=9;
 ctx.fillRect(q.xL+.5,q.yT+.5,q.w-1,q.h-1);
 ctx.strokeStyle=yellow?'#fff4a3':'#ffb4a8';ctx.lineWidth=1.6;
 ctx.strokeRect(q.xL+1.4,q.yT+1.4,q.w-2.8,q.h-2.8);
 ctx.restore();
}
function counterDrawImpacts(now){
 for(const e of stepVisualEvents){
  if(e.type==='counter-cell')counterDrawImpactCell(e.cell,now-e.at,e.yellow);
  if(e.type!=='counter-move')continue;
  // 用实际路点跟随受击停顿、挤开和帧率波动。
  if(!e.arrived){
   const index=e.m._visualPath?.indexOf(e.dest)??-1;
   const q=gridToPixel(e.dest.col,e.dest.row);
   if(index<0||index===0&&Math.hypot(e.m.px-q.x,e.m.py-q.y)<=CELL/2){
    e.arrived=true;e.at=now;
   }
  }
  for(const c of e.cells)counterDrawImpactCell(c,e.arrived?now-e.at:-1,false);
 }
}
