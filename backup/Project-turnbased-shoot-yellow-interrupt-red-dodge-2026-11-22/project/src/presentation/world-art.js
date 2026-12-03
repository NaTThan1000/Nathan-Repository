// 新静态美术只负责绘制；怪物行动、碰撞、快照和掉落仍使用正式规则。
function staticWorldMonsterKey(m){
 if(m.cfgId.startsWith('crack_maw_'))return 'melee0';
 if(m.cfgId.startsWith('flying_eye_'))return 'ranged0';
 if(m.cfgId.startsWith('charge_golem_'))return 'static-golem';
 if(m.cfgId.startsWith('boss_jumper_'))return 'static-jumper';
 if(m.cfgId==='duke_fly')return 'static-duke';
 if(m.cfgId==='duke_floater')return 'static-floater';
 return null;
}
function drawStaticWorldMonster(m,x,y,size,scale=1,drawSprite=scrapDraw){
 const key=staticWorldMonsterKey(m);if(!key)return;
 ctx.save();ctx.translate(x,y);ctx.scale(scale,scale);
 if(key==='melee0'||key==='ranged0')drawSprite(key,-30,-38,60,68);
 else{const w=size*((m.size||1)>1?1.15:1.45);drawSprite(key,-w/2,-w*.58,w,w);}
 const tier=m.cfgId.endsWith('_iii')?3:m.cfgId.endsWith('_ii')?2:0;
 ctx.fillStyle=tier===3?'#f49067':'#74e1e7';for(let i=0;i<tier;i++)ctx.fillRect(-tier*2+i*4,size*.48,2.5,1.8);
 ctx.restore();
}
const worldBaseTiles=drawTiles;
drawTiles=function(){worldBaseTiles();if(!currentRoomGrid)return;for(let c=0;c<COLS;c++)for(let r=0;r<ROWS;r++)if(currentRoomGrid[c][r]===TILE.SPIKE){const q=cellRect(c,r);drawWorldSpike(q,c,r);}};
function drawWorldSpike(q,col,row){
 const phase=typeof singleStepSpikeAt==='function'?singleStepSpikeAt(col,row):'extended';
 if(phase==='extended'){
  scrapDraw('static-spikes',q.xL,q.yT-2,q.w,q.h+2);
  return;
 }
 // 缩回时保留可辨认的底座和尖刺孔，预警时孔缘亮起。
 ctx.fillStyle='#4d4549';
 ctx.fillRect(q.xL+3,q.yT+4,q.w-6,q.h-8);
 ctx.fillStyle='#211d22';
 ctx.fillRect(q.xL+4,q.yT+5,q.w-8,q.h-10);
 for(const dy of [-3,3])for(const dx of [-5,0,5]){
  ctx.fillStyle=phase==='warning'?'#bb7656':'#62565b';
  ctx.fillRect(q.cx+dx-1,q.cy+dy-1,3,3);
  ctx.fillStyle='#151319';
  ctx.fillRect(q.cx+dx-1,q.cy+dy-1,2,2);
 }
}
function resourceWorldArt(res){
 const cfg=RESOURCE_DB[res.cfgId];if(!cfg)return null;
 if(cfg.type==='coin')return res.cfgId.includes('silver')?'coin-silver':res.cfgId.includes('black')?'coin-black':'coin';
 if(cfg.type==='heart')return scrapNumericHealth?'medical-pack':cfg.heal<1?'halfHeart':'heart';
 if(cfg.type==='blue_heart')return scrapNumericHealth?'shield-module':cfg.amount<1?'halfBlueHeart':'blueHeart';
 if(cfg.type==='bomb')return 'bomb';if(cfg.type==='key')return 'key';return null;
}
const scrapSymbolPaint={
 'medical-pack'(p){
  p.fillStyle='#141d25';p.fillRect(5,1,6,4);p.fillRect(1,4,14,11);
  p.fillStyle='#a4b8b9';p.fillRect(6,2,4,2);
  p.fillStyle='#d5e2dc';p.fillRect(2,5,12,8);
  p.fillStyle='#68868d';p.fillRect(2,12,12,2);
  p.fillStyle='#bf4854';p.fillRect(7,6,2,6);p.fillRect(5,8,6,2);
 },
 'shield-module'(p){
  p.fillStyle='#132b39';
  p.beginPath();p.moveTo(8,1);p.lineTo(15,4);p.lineTo(14,11);p.lineTo(8,15);
  p.lineTo(2,11);p.lineTo(1,4);p.closePath();p.fill();
  p.strokeStyle='#9aeaf4';p.stroke();
  p.fillStyle='#4098b8';p.fillRect(4,5,8,5);p.fillRect(6,10,4,2);
  p.fillStyle='#c9fdff';p.fillRect(7,5,2,5);
 },
 'room-shop'(p){
  p.fillStyle='#392a1b';p.fillRect(2,6,12,8);
  p.fillStyle='#e9d5a0';p.fillRect(1,2,14,5);p.fillRect(3,8,10,4);
  p.fillStyle='#ba7341';for(const x of [2,6,10])p.fillRect(x,2,2,5);
  p.fillStyle='#69472a';p.fillRect(7,8,2,6);
 },
 'room-treasure'(p){
  p.fillStyle='#2e271e';p.fillRect(1,4,14,10);
  p.fillStyle='#d2a45b';p.fillRect(2,4,12,3);
  p.fillStyle='#9b6536';p.fillRect(2,8,12,4);
  p.fillStyle='#ffe2a0';p.fillRect(7,6,2,4);
 },
 'room-boss'(p){
  p.fillStyle='#f1d9c3';
  p.beginPath();p.moveTo(3,3);p.lineTo(13,3);p.lineTo(15,6);p.lineTo(13,11);
  p.lineTo(11,11);p.lineTo(11,14);p.lineTo(5,14);p.lineTo(5,11);p.lineTo(3,11);p.lineTo(1,6);p.closePath();p.fill();
  p.fillStyle='#652b39';p.fillRect(4,6,3,3);p.fillRect(9,6,3,3);p.fillRect(7,11,2,3);
 },
};
const scrapSymbols=new Map();
function scrapWorldIcon(key){
 if(!scrapSymbolPaint[key])return scrapImages[key]?.naturalWidth?scrapImages[key]:null;
 if(!scrapSymbols.has(key)){
  const icon=document.createElement('canvas');icon.width=icon.height=16;
  scrapSymbolPaint[key](icon.getContext('2d'));scrapSymbols.set(key,icon);
 }
 return scrapSymbols.get(key);
}
function drawPickupBeacon(x,y,quality='common',seed=0){
 const accent=quality==='legendary'?'#e6b65b':quality==='rare'?'#79c9ee':'#66c3c9';
 ctx.save();ctx.fillStyle='#142a31';ctx.fillRect(x-7,y+5,14,3);ctx.strokeStyle='#62767a';ctx.lineWidth=.65;ctx.strokeRect(x-7,y+5,14,3);
 ctx.strokeStyle=accent;ctx.lineWidth=.8;for(const side of [-1,1]){ctx.beginPath();ctx.moveTo(x+side*8,y+3);ctx.lineTo(x+side*8,y-4);ctx.lineTo(x+side*5,y-4);ctx.stroke();}
 // 短扫描光点，替代覆盖地面的单色呼吸光晕。
 const scan=(performance.now()*.002+seed*.7)%1;ctx.fillStyle=accent;ctx.globalAlpha=.5;ctx.fillRect(x-4+scan*7,y+6,2,1);
 ctx.restore();
}
drawResourcesOnGround=function(){
 for(const res of resourcesOnGround){const gp=gridToPixel(res.col,res.row),p=project(gp.x,gp.y+(res.liftY||0)),key=resourceWorldArt(res);
  if(key){
   drawPickupBeacon(p.x,p.y,'common',res.id||0);
   const icon=scrapWorldIcon(key);
   if(icon)ctx.drawImage(icon,p.x-7,p.y-9,14,14);
  }
  else if(RESOURCE_DB[res.cfgId]?.type==='chest'){scrapCrate(res.col,res.row,0);}
 }
};
drawBombs=function(){for(const bomb of bombs){if(bomb.roomId!==currentRoomId)continue;const p=gridToPixel(bomb.col,bomb.row),q=project(p.x,p.y);scrapDraw('bomb',q.x-6,q.y-8,12,14);ctx.save();ctx.font='bold 6px Microsoft YaHei UI';ctx.textAlign='center';ctx.fillStyle='#fff0b4';ctx.strokeStyle='#17242a';ctx.lineWidth=2;ctx.strokeText(String(bomb.timer),q.x,q.y+3);ctx.fillText(String(bomb.timer),q.x,q.y+3);ctx.restore();}};
function itemWorldArt(item){const cfg=ITEMS_DB[item.cfgId]||{},effects=cfg.effects||{};return effects.maxHp||effects.hp?'heart':effects.moveSpeed?'mp':effects.fireRate?'ap':effects.range?'range':'attack';}
drawItemsOnGround=function(){for(const it of itemsOnGround){const gp=gridToPixel(it.col,it.row),p=project(gp.x,gp.y+(it.liftY||0));drawPickupBeacon(p.x,p.y,it.quality,it.id||0);scrapDraw(itemWorldArt(it),p.x-6,p.y-9,12,13);
 if(it.col===player.col&&it.row===player.row){const slot=getShopSlotAt(it.col,it.row);if(slot&&playerResources.coins<slot.price){ctx.save();ctx.fillStyle='#ffb17b';ctx.font='6px Microsoft YaHei UI';ctx.textAlign='center';ctx.fillText('金币不足',p.x,p.y-12);ctx.restore();}}
}};
