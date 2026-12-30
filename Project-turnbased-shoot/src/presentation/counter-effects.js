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
 const q=cellRect(cell.col,cell.row),t=now%1000/1000;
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

function counterDrawParry(cell,dirs,now,sweep){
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
  const width=adjacent?CELL*Math.SQRT2/2+1:half;
  const phase=now%1000;
  if(phase>=700){ctx.restore();continue;}
  const length=Math.hypot(d.dx,d.dy),axis={x:d.dx/length,y:d.dy/length};
  const bounds=sweep?.bounds(axis)||{min:-half,max:half};
  const offset=sweep?axis.x*q.cx+axis.y*q.cy:0;
  const head=bounds.min+phase/700*(bounds.max-bounds.min+CELL*1.05);
  for(let i=2;i>=0;i--){
   const x=head-i*spacing-offset;
   ctx.globalAlpha=(available?.94:.36)*[1,.62,.31][i];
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

// 外轮廓只取格集合的外边，不生成内部格线或连接离散落点的虚假范围。
function counterCueContours(cells){
 const occupied=new Set(cells.map(stepBossKey)),edges=[];
 for(const c of cells){
  const x=c.col,y=c.row;
  for(const [dx,dy,a,b] of [[0,-1,[x,y],[x+1,y]],[1,0,[x+1,y],[x+1,y+1]],
   [0,1,[x+1,y+1],[x,y+1]],[-1,0,[x,y+1],[x,y]]]){
   if(!occupied.has((x+dx)+','+(y+dy)))edges.push({a,b});
  }
 }
 const outgoing=new Map();
 edges.forEach(e=>{const key=e.a.join(',');if(!outgoing.has(key))outgoing.set(key,[]);outgoing.get(key).push(e);});
 const loops=[];
 for(const first of edges){
  if(first.used)continue;
  const loop=[];let e=first;
  while(e&&!e.used){
   e.used=true;loop.push(e.a);
   const next=(outgoing.get(e.b.join(','))||[]).filter(n=>!n.used);
   // 对角相触时右转，保持两个独立闭环。
   const dx=e.b[0]-e.a[0],dy=e.b[1]-e.a[1];
   e=next.find(n=>dx*(n.b[1]-n.a[1])-dy*(n.b[0]-n.a[0])>0)||next[0];
  }
  if(loop.length>=4)loops.push(loop.map(([col,row])=>({x:FLOOR_L+col*CELL,y:FLOOR_T+row*CELL})));
 }
 return loops;
}
function counterCueGeometry(source,cells,plan){
 const attack=[...new Map(cells.filter(c=>stepBossInRoom(c)&&!isWall(c.col,c.row)).map(c=>[stepBossKey(c),c])).values()];
 const radial=plan?.stage==='slam'||plan?.stage==='jump';
 const origin=radial?{x:FLOOR_L+(plan.to.col+1)*CELL,y:FLOOR_T+(plan.to.row+1)*CELL}:
  {x:FLOOR_L+(source.col+(source.size||1)/2)*CELL,y:FLOOR_T+(source.row+(source.size||1)/2)*CELL};
 const footprint=radial||plan?.stage==='lob'?[]:singleStepFootprint(source).filter(c=>stepBossInRoom(c)&&!isWall(c.col,c.row));
 // 只有贴合攻击区的发射者格参与外框，远距离离散落点不会额外框出发射者。
 const joined=footprint.some(a=>attack.some(b=>Math.abs(a.col-b.col)+Math.abs(a.row-b.row)<=1));
 const area=[...new Map([...attack,...(joined?footprint:[])].map(c=>[stepBossKey(c),c])).values()];
 const sum=plan?.dir;
 const axis=sum&&Number.isFinite(sum.dx)?{x:sum.dx,y:sum.dy}:null;
 return {cells:attack,area,origin,axis,contours:counterCueContours(area),bounds(d){
  let min=Infinity,max=-Infinity;
  for(const c of area){
   const q=cellRect(c.col,c.row),mid=q.cx*d.x+q.cy*d.y,half=(Math.abs(d.x)*q.w+Math.abs(d.y)*q.h)/2;
   min=Math.min(min,mid-half);max=Math.max(max,mid+half);
  }
  return {min,max};
 }};
}
function counterCueRailPaths(loop,geometry){
 const mids=loop.map((p,i)=>({x:(p.x+loop[(i+1)%loop.length].x)/2,y:(p.y+loop[(i+1)%loop.length].y)/2}));
 const axis=geometry.axis,origin=geometry.origin;
 const value=p=>axis?(p.x-origin.x)*axis.x+(p.y-origin.y)*axis.y:Math.hypot(p.x-origin.x,p.y-origin.y);
 let start=0,end=0;
 for(let i=1;i<mids.length;i++){
  const v=value(mids[i]),lo=value(mids[start]),hi=value(mids[end]);
  const dist=p=>Math.hypot(p.x-origin.x,p.y-origin.y);
  if(v<lo-1e-6||Math.abs(v-lo)<1e-6&&dist(mids[i])<dist(mids[start]))start=i;
  if(v>hi+1e-6||Math.abs(v-hi)<1e-6&&dist(mids[i])<dist(mids[end]))end=i;
 }
 if(start===end)end=(start+Math.floor(loop.length/2))%loop.length;
 const paths=[];
 for(const step of [1,-1]){
  const points=[mids[start]];
  for(let i=start;i!==end;i=(i+step+loop.length)%loop.length)points.push(loop[(i+(step===1?1:0))%loop.length]);
  points.push(mids[end]);paths.push(points);
 }
 return paths;
}
function counterCuePathPoint(points,t){
 const lengths=points.slice(1).map((p,i)=>Math.hypot(p.x-points[i].x,p.y-points[i].y));
 let remaining=Math.max(0,Math.min(1,t))*lengths.reduce((a,b)=>a+b,0);
 for(let i=0;i<lengths.length;i++){
  if(remaining<=lengths[i]||i===lengths.length-1){
   const f=lengths[i]?remaining/lengths[i]:0;
   return {x:points[i].x+(points[i+1].x-points[i].x)*f,y:points[i].y+(points[i+1].y-points[i].y)*f};
  }
  remaining-=lengths[i];
 }
 return points[0];
}
function counterDrawCueRails(geometry,now){
 const phase=now%1000,available=!COUNTER_STEP.parryWait;
 ctx.save();ctx.lineJoin='round';ctx.lineCap='round';
 // 在房间边缘将线收进半像素，闭环不会因画布裁切丢失。
 ctx.beginPath();ctx.rect(FLOOR_L,FLOOR_T,FLOOR_R-FLOOR_L,FLOOR_B-FLOOR_T);ctx.clip();
 for(const loop of geometry.contours){
  ctx.globalAlpha=1;
  ctx.beginPath();loop.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.closePath();
  ctx.lineWidth=1.1;ctx.strokeStyle=available?'rgba(234,181,74,.6)':'rgba(173,65,58,.45)';ctx.stroke();
  const paths=counterCueRailPaths(loop,geometry);
  if(phase<700){
   for(const path of paths){
    for(let i=18;i>=0;i--){
     const t=phase/700-i*.009;if(t<0)continue;
     const p=counterCuePathPoint(path,t),strength=1-i/20;
     ctx.globalAlpha=strength*(available?.88:.4);
     ctx.fillStyle=available?'#ffd335':'#d26960';ctx.beginPath();ctx.arc(p.x,p.y,.45+strength*.65,0,Math.PI*2);ctx.fill();
    }
    const p=counterCuePathPoint(path,phase/700);
    ctx.globalAlpha=available?1:.45;ctx.shadowColor=available?'#ffc119':'#b63731';ctx.shadowBlur=4;
    ctx.fillStyle=available?'#fffde5':'#ffaca3';ctx.beginPath();ctx.arc(p.x,p.y,1,0,Math.PI*2);ctx.fill();ctx.shadowBlur=0;
   }
  }
  // 终点两侧边缘短暂提亮，保留攻击射程的截止位置。
  if(phase>575&&phase<925){
   ctx.globalAlpha=Math.min(1,(phase-575)/110,(925-phase)/220)*(available?1:.4);
   ctx.lineWidth=1.35;ctx.strokeStyle=available?'#ffe875':'#d26960';
   ctx.beginPath();
   for(const path of paths){const p=path.at(-2),last=path.at(-1);ctx.moveTo(p.x,p.y);ctx.lineTo(last.x,last.y);}
   ctx.stroke();
  }
 }
 ctx.restore();
}
function counterDrawCues(now){
 const arrows=new Map(),frames=new Map(),geometries=[];
 function mark(c,dirs,white,geometry){
  if(isWall(c.col,c.row))return;
  const key=stepBossKey(c);
  if(white&&!isMonsterAt(c.col,c.row))frames.set(key,c);
  const directions=[...new Map(dirs.map(d=>[d.dx+','+d.dy,d])).values()];
  const signature=directions.map(d=>d.dx+','+d.dy).sort().join('/');
  if(directions.length)arrows.set(key+':'+signature+':'+geometries.length,{c,dirs:directions,geometry});
 }
 for(const b of COUNTER_STEP.bullets){
  if(now<b.showAt)continue;
  const cells=counterPath(b,b.dir),g=counterCueGeometry(b,cells,{dir:b.dir});geometries.push(g);
  for(const c of g.area)mark(c,[b.dir],cells[0]&&stepVariantCellMatches(c,cells[0])&&!b._counterDodgeClaimed,g);
 }
 for(const m of monsters){
  if(m._visualPath?.length)continue;
  const p=singleStepAttackPreview(m);
  if(!p)continue;
  // 抛射每个落点单独起流、收尾和描框，相邻落点也不合并。
  const groups=p.stage==='lob'?p.cells.map(c=>[c]):[p.cells];
  for(const cells of groups){
   const g=counterCueGeometry(m,cells,p);geometries.push(g);
   for(const c of g.area){
    const inAttack=p.cells.some(a=>stepVariantCellMatches(a,c));
    const dirs=inAttack?counterIncoming(m,p,c):(p.dir&&Number.isFinite(p.dir.dx)?[p.dir]:[]);
    mark(c,dirs,inAttack&&!p._counterDodgeClaimed&&counterLaserFirst(m,p,c),g);
   }
  }
 }
 for(const {c,dirs,geometry} of arrows.values())counterDrawParry(c,dirs,now,geometry);
 for(const g of geometries)counterDrawCueRails(g,now);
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
