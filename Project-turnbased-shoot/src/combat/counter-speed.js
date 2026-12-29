// 每类独立保存。沿用原速度换算，1 代表只有普通行动，超过 1 的部分才是可用次数。
const counterSpeed={shoot:1,move:1};
const counterShotFx={active:false,enter:null,popup:null,shown:false};
const counterMoveFx={active:false,enter:null,popup:null,shown:false};
const COUNTER_CUE_ENTER_MS=240;
function counterCueInputLocked(now=performance.now()){
 if(!COUNTER_STEP.enabled)return false;
 if(stepTimeFx.active){
  const enter=stepTimeFx.enter;
  return !!enter&&now<enter.at+(enter.durationMs||COUNTER_CUE_ENTER_MS);
 }
 return hasMonstersAlive()&&[counterMoveFx,counterShotFx].some(fx=>
  fx.active&&(!fx.shown||fx.enter&&now<fx.enter.at+COUNTER_CUE_ENTER_MS));
}
let counterShotTexture=null;
const counterSpeedTextures=new Map();
function counterTintTexture(kind){
 if(counterSpeedTextures.has(kind))return counterSpeedTextures.get(kind);
 const image=scrapImages['time-freeze-board'];if(!image?.naturalWidth)return null;
 const surface=document.createElement('canvas');
 surface.width=image.naturalWidth;surface.height=image.naturalHeight;
 const paint=surface.getContext('2d');
 paint.filter='grayscale(1)';paint.drawImage(image,0,0);paint.filter='none';
 paint.globalCompositeOperation='multiply';
 paint.fillStyle=kind==='move'?'#70baff':kind==='shoot'?'#ffd447':'#ffffff';
 paint.fillRect(0,0,surface.width,surface.height);
 paint.globalCompositeOperation='destination-in';paint.drawImage(image,0,0);
 counterSpeedTextures.set(kind,surface);return surface;
}
function counterSpeedCue(kind){
 const fx=kind==='move'?counterMoveFx:counterShotFx;
 fx.active=counterSpeed[kind]>1;
 // 新充能取代上次的入场动画，两种实际次数相互独立。
 if(fx.active){
  const previous=kind==='move'?counterShotFx:counterMoveFx;
  previous.popup=previous.enter=null;previous.shown=true;
 }
 fx.shown=false;
 fx.enter=null;
 fx.popup=fx.active?{count:counterSpeed[kind],at:null}:null;
}
function counterShotCue(){counterSpeedCue('shoot');}
function counterDrawSpeedField(kind,now=performance.now()){
 if(!gameStarted||gameOver||worldMapOpen||!hasMonstersAlive())return false;
 const fx=kind==='move'?counterMoveFx:counterShotFx;
 if(!fx.active||SINGLE_STEP.bonus)return false;
 if(fx.shown&&(!fx.enter||now>=fx.enter.at+COUNTER_CUE_ENTER_MS)){fx.enter=null;return false;}
 const image=counterTintTexture(kind);if(!image)return false;
 if(kind==='shoot')counterShotTexture=image;
 if(fx.active&&!fx.shown){
  fx.enter={at:now,origin:{col:player.col,row:player.row},durationMs:COUNTER_CUE_ENTER_MS};
  fx.shown=true;if(fx.popup)fx.popup.at=now;
 }
 rtTopTimeField(now,fx,image,kind==='move'?'move':true);
 return true;
}
function counterDrawShotField(now=performance.now()){return counterDrawSpeedField('shoot',now);}
const COUNTER_POPUP_MS=1400;
function counterDrawSpeedPopup(kind,now=performance.now()){
 const fx=kind==='move'?counterMoveFx:counterShotFx,event=fx.popup,move=kind==='move';
 if(!gameStarted||gameOver||worldMapOpen||SINGLE_STEP.bonus||!hasMonstersAlive()||!fx.active||event?.at==null)return;
 const age=now-event.at;if(age<0||age>=COUNTER_POPUP_MS)return;
 const p=project(player.px,player.py),scale=CELL/48;
 const y=p.y+(p.y-FLOOR_T<CELL*2.1?1:-1)*(CELL*1.72+Math.min(1,age/360)*3*scale);
 const x=Math.max(FLOOR_L+60*scale,Math.min(FLOOR_R-60*scale,p.x));
 const pop=age<280?1+.22*Math.sin(age/280*Math.PI):1;
 ctx.save();ctx.translate(x,y);ctx.scale(scale*pop,scale*pop);
 ctx.globalAlpha=Math.min(1,age/120,(COUNTER_POPUP_MS-age)/360);
 ctx.fillStyle=move?'rgba(3,24,45,.96)':'rgba(45,29,3,.96)';ctx.strokeStyle=move?'#a4d8ff':'#ffe68a';ctx.lineWidth=2;
 ctx.shadowColor=ctx.strokeStyle;ctx.shadowBlur=8;
 ctx.fillRect(-48,-18,96,36);ctx.strokeRect(-48,-18,96,36);ctx.shadowBlur=0;
 ctx.fillStyle=move?'#a4d8ff':'#ffe68a';
 if(move){ctx.fillRect(-39,-9,7,13);ctx.fillRect(-39,2,14,7);}
 else{ctx.fillRect(-38,-3,9,13);ctx.beginPath();ctx.moveTo(-38,-3);ctx.lineTo(-33.5,-11);ctx.lineTo(-29,-3);ctx.closePath();ctx.fill();}
 ctx.textAlign='center';ctx.textBaseline='middle';
 ctx.font='bold 12px "Microsoft YaHei UI",sans-serif';ctx.fillText(move?'额外移动':'额外射击',10,-8);
 ctx.font='bold 21px "Microsoft YaHei UI",sans-serif';ctx.fillText('+'+(event.count-1),10,8);
 ctx.restore();
}
function counterDrawShotPopup(now=performance.now()){counterDrawSpeedPopup('shoot',now);}
function counterRate(type){
 const bonus=playerInventory.reduce((sum,id)=>sum+(ITEMS_DB[id]?.counterSpeed?.[type]||0),0);
 const weapon=equippedWeaponTrial('trajectory');
 return Math.max(25,100+bonus-(type==='shoot'&&['burstCharge','heavyCharge'].includes(weapon)?75:0));
}
function counterChargeNeed(){return Math.max(0,(100-counterRate('shoot'))/25)*2;}
function counterSpeedRoll(rate){
 return Math.floor(rate/100)+Number(rate%100>0&&Math.random()<rate%100/100);
}
function counterExtraCount(kind){
 return counterSpeed[kind]-1+arenaEffects[kind==='move'?'moveCredit':'shootCredit'];
}
function counterSpeedReset(){
 for(const kind of ['shoot','move']){
  counterSpeed[kind]=1;counterSpeedCue(kind);
 }
}
function counterSpeedCommit(type,normalStep,parried,active,fired){
 // 普通射击和普通移动只抽本类。招架、免费操作和已有储备不续抽。
 if(!active||!normalStep||parried||counterSpeed[type]!==1)return;
 if(type!=='move'&&!(type==='shoot'&&fired))return;
 const rate=counterRate(type);
 if(rate<=100)return;
 counterSpeed[type]=counterSpeedRoll(rate);
 counterSpeedCue(type);
}
function counterSpeedUse(kind){
 if(counterSpeed[kind]<=1)return false;
 counterSpeed[kind]--;
 if(counterSpeed[kind]===1)counterSpeedCue(kind);
 else (kind==='move'?counterMoveFx:counterShotFx).popup=null;
 return true;
}
function counterSpeedUseShot(){return counterSpeedUse('shoot');}
function counterSpeedUseMove(){return counterSpeedUse('move');}
function counterPrepareShot(){
 const need=counterChargeNeed();
 if(SINGLE_STEP.weaponCharge<need){
  SINGLE_STEP.weaponCharge+=2;
  stepTestHooks.onCharge?.();
  SINGLE_STEP.error='蓄力 '+SINGLE_STEP.weaponCharge/2+'/'+need/2+'，再按射击继续';
  return null;
 }
 SINGLE_STEP.weaponCharge=0;
 const trajectory=equippedWeaponTrial('trajectory');
 return trajectory==='burstCharge'?{repetitions:3,scale:1,bonus:1,shotsPerFire:1}
  :{repetitions:1,scale:trajectory==='heavyCharge'?5:1,shotsPerFire:1};
}
const counterSpeedResetBase=singleStepReset;
singleStepReset=function(){
 counterSpeedResetBase();
 if(COUNTER_STEP.enabled){
  arenaEffects.moveCredit=arenaEffects.shootCredit=0;
  counterSpeedReset();
 }
};

function counterDrawActions(now){
 if(!COUNTER_STEP.enabled||!gameStarted||gameOver||worldMapOpen)return;
 const time=SINGLE_STEP.bonus;
 const entries=time?[{kind:'time',count:time}]:[];
 for(const kind of ['move','shoot']){
  const count=counterExtraCount(kind);
  const charging=kind==='shoot'&&counterChargeNeed()>SINGLE_STEP.weaponCharge;
  if(count)entries.push({kind,count});
  if(charging)entries.push({kind,charging:true});
 }
 if(!entries.length)return;
 const p=project(player.px,player.py),s=CELL/48;
 const top=p.y-CELL*.88;
 const y=top<cellRect(0,0).yT+CELL*.3?p.y+CELL*.8:top;
 ctx.save();
 ctx.font='bold 11px "Microsoft YaHei UI",sans-serif';ctx.textBaseline='middle';
 const remain=Math.max(0,(counterChargeNeed()-SINGLE_STEP.weaponCharge)/2);
 for(const entry of entries){
  entry.text=entry.charging?'蓄'+remain:'×'+entry.count;
  entry.width=10+ctx.measureText(entry.text).width;
 }
 const gap=4,width=entries.reduce((sum,entry)=>sum+entry.width,0)+gap*(entries.length-1);
 const scale=s*1.25,margin=(width/2+3)*scale;
 ctx.translate(Math.max(FLOOR_L+margin,Math.min(FLOOR_R-margin,p.x)),y);ctx.scale(scale,scale);
 ctx.fillStyle='rgba(8,25,35,.75)';ctx.fillRect(-width/2-2,-6,width+4,12);
 let left=-width/2;
 for(let i=0;i<entries.length;i++){
  const {kind,charging,text}=entries[i];
  const color=kind==='move'?'#80e6ff':kind==='time'?'#ffffff':charging?'#a3b5c2':'#ffdf87';
  ctx.globalAlpha=time&&kind!=='time'?.62:1;
  ctx.fillStyle=color;ctx.strokeStyle=color;
  if(kind==='move'){
   ctx.fillRect(left,-4,3,6);ctx.fillRect(left,-1,6,3);
  }else if(kind==='shoot'){
   ctx.fillRect(left+1,-2,3,6);ctx.beginPath();ctx.moveTo(left+1,-2);ctx.lineTo(left+2.5,-5);ctx.lineTo(left+4,-2);ctx.fill();
  }else{
   ctx.beginPath();ctx.arc(left+3,0,4,0,Math.PI*2);ctx.stroke();
  }
  ctx.fillText(text,left+8,0);
  left+=entries[i].width+gap;
 }
 ctx.restore();
}
