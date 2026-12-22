// 各动作独立保留预抽结果，只在普通行动实际使用后刷新。
const counterSpeed={shoot:null,move:null,keyShoot:null,keyMove:null};
function counterRate(type){
 const bonus=playerInventory.reduce((sum,id)=>sum+(ITEMS_DB[id]?.counterSpeed?.[type]||0),0);
 const weapon=equippedWeaponTrial('trajectory');
 return Math.max(25,100+bonus-(type==='shoot'&&['burstCharge','heavyCharge'].includes(weapon)?75:0));
}
function counterChargeNeed(){return Math.max(0,(100-counterRate('shoot'))/25)*2;}
function counterSpeedRoll(rate){
 return Math.floor(rate/100)+Number(rate%100>0&&Math.random()<rate%100/100);
}
function counterSpeedSync(reset=false){
 for(const type of ['shoot','move']){
  const rate=counterRate(type),key=type==='shoot'?'keyShoot':'keyMove';
  if(reset||counterSpeed[key]!==rate){
   counterSpeed[key]=rate;
   counterSpeed[type]=rate<100?1:counterSpeedRoll(rate);
  }
 }
}
function counterSpeedCommit(type,normalStep,parried,active){
 if(!normalStep||parried||!active||!['shoot','move'].includes(type))return;
 const credit=type==='shoot'?'shootCredit':'moveCredit';
 arenaEffects[credit]+=(counterSpeed[type]||1)-1;
 counterSpeed[type]=counterRate(type)<100?1:counterSpeedRoll(counterRate(type));
}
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
 if(COUNTER_STEP.enabled)counterSpeedSync(true);
};

function counterDrawActions(now){
 if(!COUNTER_STEP.enabled||!gameStarted||gameOver||worldMapOpen)return;
 counterSpeedSync();
 const p=project(player.px,player.py),s=CELL/32;
 const x=p.x,top=p.y-CELL*.94;
 const y=top<cellRect(0,0).yT+CELL*.3?p.y+CELL*.8:top;
 ctx.save();ctx.translate(x,y);ctx.scale(s,s);
 const time=SINGLE_STEP.bonus,extra=arenaEffects.moveCredit||arenaEffects.shootCredit;
 const entries=time?[['time',time]]:extra?[['move',arenaEffects.moveCredit],['shoot',arenaEffects.shootCredit]]
  :[['move',counterSpeed.move],['shoot',counterSpeed.shoot]];
 ctx.font='bold 8px "Microsoft YaHei UI",sans-serif';ctx.textBaseline='middle';
 const width=entries.length===1?36:76;
 ctx.fillStyle='rgba(8,25,35,.92)';ctx.fillRect(-width/2,-8,width,16);
 for(let i=0;i<entries.length;i++){
  const [kind,count]=entries[i],left=-width/2+4+i*38;
  const charging=kind==='shoot'&&!extra&&!time&&counterChargeNeed()>SINGLE_STEP.weaponCharge;
  const color=kind==='move'?'#80e6ff':kind==='time'?'#c4a5ff':charging?'#a3b5c2':'#ffdf87';
  ctx.fillStyle=color;ctx.strokeStyle=color;
  if(count>1){ctx.shadowColor=color;ctx.shadowBlur=3+2*Math.sin(now/180)**2;}
  if(kind==='move'){
   ctx.fillRect(left, -5,4,7);ctx.fillRect(left,-1,8,4);
  }else if(kind==='shoot'){
   ctx.fillRect(left+1,-3,4,7);ctx.beginPath();ctx.moveTo(left+1,-3);ctx.lineTo(left+3,-6);ctx.lineTo(left+5,-3);ctx.fill();
  }else{
   ctx.beginPath();ctx.arc(left+4,0,5,0,Math.PI*2);ctx.stroke();
  }
  ctx.shadowBlur=0;
  const remain=Math.max(0,(counterChargeNeed()-SINGLE_STEP.weaponCharge)/2);
  const text=charging?'蓄'+remain:count?'×'+count:'—';
  ctx.fillText(text,left+10,0);
 }
 ctx.restore();
}
